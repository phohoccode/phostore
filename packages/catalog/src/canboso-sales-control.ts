import type { Pool, PoolClient } from 'pg';
import type { CanbosoSalesControlDto } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import { CanbosoReadService, SupplierReadError } from './canboso-read.js';

type OfferCounts = {
  eligible: number;
  enabled: number;
  published: number;
};

/**
 * One operator action for CanBoSo sales. Runtime flags remain deployment
 * safety gates; this service owns the database activation transaction.
 */
export class CanbosoSalesControl {
  private readonly allowZeroBalance: boolean;

  constructor(
    private readonly pool: Pool,
    private readonly read: CanbosoReadService,
    private readonly runtimePurchaseEnabled: boolean,
    options: { allowZeroBalance?: boolean } = {},
  ) {
    this.allowZeroBalance = options.allowZeroBalance === true;
  }

  async status(): Promise<CanbosoSalesControlDto> {
    const client = await this.pool.connect();
    try {
      const supplier = (await client.query("SELECT status FROM suppliers WHERE id='canboso'"))
        .rows[0];
      const control = (
        await client.query('SELECT enabled FROM canboso_purchase_control WHERE singleton')
      ).rows[0];
      const counts = await this.countOffers(client);
      const enabled = supplier?.status === 'ENABLED' && control?.enabled === true;
      return this.dto(
        supplier?.status === 'ENABLED' ? 'ENABLED' : supplier ? 'DISABLED' : 'MISSING',
        control?.enabled === true,
        counts,
        enabled,
        [],
      );
    } finally {
      client.release();
    }
  }

  async enable(actor: string): Promise<CanbosoSalesControlDto> {
    if (!this.runtimePurchaseEnabled)
      throw new CatalogError('CANBOSO_PURCHASE_RUNTIME_DISABLED', 409);
    if (!this.read.isConfigured) throw new SupplierReadError('CANBOSO_NOT_CONFIGURED', 503);

    // Refresh both contracts before opening the DB gate. The refresh service
    // applies its own single-flight, quota and one-minute cooldown rules.
    const [balance] = await Promise.all([
      this.read.refresh('balance'),
      this.read.refresh('products'),
    ]);
    const wallet = balance.data;
    if (
      !wallet ||
      !('money' in wallet) ||
      wallet.money.currency !== 'VND' ||
      !/^\d+$/.test(wallet.money.amount) ||
      (!this.allowZeroBalance && BigInt(wallet.money.amount) <= 0n)
    )
      throw new CatalogError('CANBOSO_BALANCE_NOT_READY', 409);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query("SET LOCAL statement_timeout='10s'");
      await client.query('SELECT pg_advisory_xact_lock(73100061,hashtext(current_schema()))');
      const supplier = (
        await client.query("SELECT status FROM suppliers WHERE id='canboso' FOR UPDATE")
      ).rows[0];
      if (!supplier) throw new CatalogError('CANBOSO_SCHEMA_NOT_READY', 503);
      const control = (
        await client.query(
          'SELECT enabled FROM canboso_purchase_control WHERE singleton FOR UPDATE',
        )
      ).rows[0];
      if (!control) throw new CatalogError('CANBOSO_SCHEMA_NOT_READY', 503);
      const counts = await this.countOffers(client);
      if (!counts.eligible) throw new CatalogError('CANBOSO_NO_ELIGIBLE_OFFERS', 409);

      await client.query(
        "UPDATE suppliers SET status='ENABLED',updated_at=now() WHERE id='canboso'",
      );
      await client.query('UPDATE canboso_purchase_control SET enabled=true WHERE singleton');
      const activated = await client.query(
        `UPDATE supplier_offers
         SET enabled=true,updated_at=now()
         WHERE supplier_id='canboso'
           AND last_synced_at >= now()-interval '60 seconds'
           AND product_type='account'
           AND price_currency='VND'
           AND price_amount IS NOT NULL
           AND price_amount=trunc(price_amount)
           AND price_amount>0
           AND stock_status='IN_STOCK'
           AND COALESCE(stock_count,0)>0
           AND store_product_id IS NOT NULL
           AND NOT COALESCE((metadata->'purchaseRequirements'->>'customerEmail')::boolean,false)
           AND NOT COALESCE((metadata->'purchaseRequirements'->>'customerAccounts')::boolean,false)
           AND NOT COALESCE((metadata->'purchaseRequirements'->>'slotMonths')::boolean,false)
         RETURNING id`,
      );
      await client.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('CANBOSO_SALES_ENABLED','supplier',NULL,$1,$2::jsonb)`,
        [
          actor,
          JSON.stringify({
            eligibleOfferCount: counts.eligible,
            activatedOfferCount: activated.rowCount ?? 0,
            publishedEligibleCount: counts.published,
          }),
        ],
      );
      await client.query('COMMIT');
      return this.dto('ENABLED', true, await this.countOffers(client), true, []);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async disable(actor: string): Promise<CanbosoSalesControlDto> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query('SELECT pg_advisory_xact_lock(73100061,hashtext(current_schema()))');
      await client.query(
        "UPDATE supplier_offers SET enabled=false,updated_at=now() WHERE supplier_id='canboso'",
      );
      await client.query('UPDATE canboso_purchase_control SET enabled=false WHERE singleton');
      await client.query(
        "UPDATE suppliers SET status='DISABLED',updated_at=now() WHERE id='canboso'",
      );
      await client.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('CANBOSO_SALES_DISABLED','supplier',NULL,$1,'{}'::jsonb)`,
        [actor],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.status();
  }

  private async countOffers(client: PoolClient): Promise<OfferCounts> {
    const row = (
      await client.query(
        `SELECT
          count(*) FILTER (WHERE o.last_synced_at >= now()-interval '60 seconds'
            AND o.product_type='account' AND o.price_currency='VND'
            AND o.price_amount IS NOT NULL AND o.price_amount=trunc(o.price_amount)
            AND o.price_amount>0 AND o.stock_status='IN_STOCK' AND COALESCE(o.stock_count,0)>0
            AND o.store_product_id IS NOT NULL
            AND NOT COALESCE((o.metadata->'purchaseRequirements'->>'customerEmail')::boolean,false)
            AND NOT COALESCE((o.metadata->'purchaseRequirements'->>'customerAccounts')::boolean,false)
            AND NOT COALESCE((o.metadata->'purchaseRequirements'->>'slotMonths')::boolean,false))::int AS eligible,
          count(*) FILTER (WHERE o.enabled)::int AS enabled,
          count(*) FILTER (WHERE o.last_synced_at >= now()-interval '60 seconds'
            AND o.product_type='account' AND o.price_currency='VND'
            AND o.price_amount IS NOT NULL AND o.price_amount=trunc(o.price_amount)
            AND o.price_amount>0 AND o.stock_status='IN_STOCK' AND COALESCE(o.stock_count,0)>0
            AND o.store_product_id IS NOT NULL AND p.sellable)::int AS published
         FROM supplier_offers o
         LEFT JOIN store_products p ON p.id=o.store_product_id
         WHERE o.supplier_id='canboso'`,
      )
    ).rows[0];
    return {
      eligible: Number(row?.eligible ?? 0),
      enabled: Number(row?.enabled ?? 0),
      published: Number(row?.published ?? 0),
    };
  }

  private dto(
    supplierStatus: CanbosoSalesControlDto['supplierStatus'],
    purchaseControlEnabled: boolean,
    counts: OfferCounts,
    enabled: boolean,
    blockers: string[],
  ): CanbosoSalesControlDto {
    return {
      supplierId: 'canboso',
      enabled,
      runtimePurchaseEnabled: this.runtimePurchaseEnabled,
      supplierStatus,
      purchaseControlEnabled,
      eligibleOfferCount: counts.eligible,
      enabledOfferCount: counts.enabled,
      publishedEligibleCount: counts.published,
      checkedAt: new Date().toISOString(),
      blockers,
    };
  }
}
