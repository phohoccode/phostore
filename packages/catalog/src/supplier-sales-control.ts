import type { Pool, PoolClient } from 'pg';
import type { SupplierSalesControlDto, VuaviaSalesApproval } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import { CanbosoSalesControl } from './canboso-sales-control.js';
import { VuaviaSalesControl } from './vuavia-sales-control.js';

export type ManagedSupplierId = 'sumistore' | 'canboso' | 'vuavia';

/** Shared operator switch for every supplier source. */
export class SupplierSalesControl {
  constructor(
    private readonly pool: Pool,
    private readonly canboso: CanbosoSalesControl,
    private readonly runtimePurchaseEnabled: boolean,
    private readonly refreshSumistoreBalance?: () => Promise<number>,
    private readonly vuavia?: VuaviaSalesControl,
  ) {}

  async status(supplierId: ManagedSupplierId): Promise<SupplierSalesControlDto> {
    if (supplierId === 'vuavia') return this.vuaviaControl().status();
    if (supplierId === 'canboso') return this.canboso.status();
    const client = await this.pool.connect();
    try {
      const supplier = (await client.query("SELECT status FROM suppliers WHERE id='sumistore'"))
        .rows[0];
      const counts = await this.countSumistoreOffers(client);
      const enabled = supplier?.status === 'ENABLED';
      return {
        supplierId,
        enabled,
        runtimePurchaseEnabled: this.runtimePurchaseEnabled,
        supplierStatus:
          supplier?.status === 'ENABLED' ? 'ENABLED' : supplier ? 'DISABLED' : 'MISSING',
        purchaseControlEnabled: true,
        ...counts,
        checkedAt: new Date().toISOString(),
        blockers: [],
      };
    } finally {
      client.release();
    }
  }

  async enable(
    supplierId: ManagedSupplierId,
    actor: string,
    approval?: VuaviaSalesApproval,
  ): Promise<SupplierSalesControlDto> {
    if (supplierId === 'vuavia') return this.vuaviaControl().enable(actor, approval);
    if (supplierId === 'canboso') return this.canboso.enable(actor);
    if (!this.runtimePurchaseEnabled)
      throw new CatalogError('SUMISTORE_PURCHASE_RUNTIME_DISABLED', 409);
    if (!this.refreshSumistoreBalance)
      throw new CatalogError('SUMISTORE_SALES_CONTROL_UNAVAILABLE', 503);
    const balance = await this.refreshSumistoreBalance();
    if (!Number.isSafeInteger(balance) || balance <= 0)
      throw new CatalogError('SUMISTORE_BALANCE_NOT_READY', 409);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query("SET LOCAL statement_timeout='10s'");
      await client.query('SELECT pg_advisory_xact_lock(73100061,hashtext(current_schema()))');
      const supplier = (
        await client.query("SELECT status FROM suppliers WHERE id='sumistore' FOR UPDATE")
      ).rows[0];
      if (!supplier) throw new CatalogError('SUMISTORE_SCHEMA_NOT_READY', 503);
      const counts = await this.countSumistoreOffers(client);
      if (!counts.eligibleOfferCount) throw new CatalogError('SUMISTORE_NO_ELIGIBLE_OFFERS', 409);
      await client.query(
        "UPDATE suppliers SET status='ENABLED',updated_at=now() WHERE id='sumistore'",
      );
      await client.query(
        `UPDATE supplier_offers o SET enabled=p.supplier_active,updated_at=now()
         FROM supplier_products p
         WHERE o.supplier_id='sumistore' AND o.legacy_supplier_product_id=p.id`,
      );
      await client.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('SUMISTORE_SALES_ENABLED','supplier',NULL,$1,$2::jsonb)`,
        [actor, JSON.stringify({ eligibleOfferCount: counts.eligibleOfferCount })],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.status('sumistore');
  }

  async disable(supplierId: ManagedSupplierId, actor: string): Promise<SupplierSalesControlDto> {
    if (supplierId === 'vuavia') return this.vuaviaControl().disable(actor);
    if (supplierId === 'canboso') return this.canboso.disable(actor);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query('SELECT pg_advisory_xact_lock(73100061,hashtext(current_schema()))');
      await client.query(
        "UPDATE supplier_offers SET enabled=false,updated_at=now() WHERE supplier_id='sumistore'",
      );
      await client.query(
        "UPDATE suppliers SET status='DISABLED',updated_at=now() WHERE id='sumistore'",
      );
      await client.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
         VALUES('SUMISTORE_SALES_DISABLED','supplier',NULL,$1,'{}'::jsonb)`,
        [actor],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.status('sumistore');
  }

  private vuaviaControl() {
    if (!this.vuavia) throw new CatalogError('SUPPLIER_SALES_CONTROL_UNAVAILABLE', 503);
    return this.vuavia;
  }
  private async countSumistoreOffers(client: PoolClient) {
    const row = (
      await client.query(
        `SELECT count(*) FILTER (WHERE p.supplier_active AND p.stock_status='IN_STOCK'
            AND p.stock_qty IS NOT NULL AND p.stock_qty>0 AND p.cost_price_vnd IS NOT NULL AND p.cost_price_vnd>0
            AND sp.id IS NOT NULL)::int AS eligible,
          count(*) FILTER (WHERE p.supplier_active AND sp.status='ENABLED')::int AS enabled,
          count(*) FILTER (WHERE p.supplier_active AND sp.status='ENABLED' AND st.sellable)::int AS published
         FROM supplier_products p
         LEFT JOIN store_products st ON st.supplier_product_id=p.id
         LEFT JOIN suppliers sp ON sp.id='sumistore'
         WHERE p.supplier='SUMISTORE'`,
      )
    ).rows[0];
    return {
      eligibleOfferCount: Number(row?.eligible ?? 0),
      enabledOfferCount: Number(row?.enabled ?? 0),
      publishedEligibleCount: Number(row?.published ?? 0),
    };
  }
}
