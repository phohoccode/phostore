import type { Pool, PoolClient } from 'pg';
import type { SupplierSalesControlDto } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import { SupplierReadError } from './canboso-read.js';
import { NghienaiReadService } from './nghienai-read.js';
import type { SupplierSalesControlAdapter } from './supplier-sales-control.js';

const eligible = `o.last_synced_at >= now()-interval '60 seconds'
  AND o.last_synced_at <= now()+interval '5 seconds'
  AND o.product_type IN ('account','slot','upgrade_account')
  AND o.price_amount > 0 AND o.price_amount = trunc(o.price_amount)
  AND o.price_amount <= 9007199254740991 AND o.price_currency = 'VND'
  AND o.stock_status = 'IN_STOCK' AND COALESCE(o.stock_count,0) > 0
  AND o.store_product_id IS NOT NULL`;

/** Operator sales switch for NghienAI (VND + Idempotency-Key verified API). */
export class NghienaiSalesControl implements SupplierSalesControlAdapter {
  readonly requiresOwnerApproval = false;
  private readonly allowZeroBalance: boolean;

  constructor(
    private readonly pool: Pool,
    private readonly read: NghienaiReadService,
    private readonly runtimePurchaseEnabled: boolean,
    options: { allowZeroBalance?: boolean } = {},
  ) {
    this.allowZeroBalance = options.allowZeroBalance === true;
  }

  async status(): Promise<SupplierSalesControlDto> {
    const c = await this.pool.connect();
    try {
      const supplier = (
        await c.query("SELECT status FROM suppliers WHERE id='nghienai'")
      ).rows[0];
      const control = (
        await c.query('SELECT enabled FROM nghienai_purchase_control WHERE singleton')
      ).rows[0];
      const counts = await this.counts(c);
      return {
        supplierId: 'nghienai',
        enabled: supplier?.status === 'ENABLED' && control?.enabled === true,
        runtimePurchaseEnabled: this.runtimePurchaseEnabled,
        supplierStatus: supplier ? supplier.status : 'MISSING',
        purchaseControlEnabled: control?.enabled === true,
        ...counts,
        checkedAt: new Date().toISOString(),
        approvalRequired: false,
        blockers: [
          ...(!this.runtimePurchaseEnabled ? ['NGHIENAI_PURCHASE_RUNTIME_DISABLED'] : []),
          ...(!this.read.isConfigured ? ['NGHIENAI_NOT_CONFIGURED'] : []),
        ],
      };
    } finally {
      c.release();
    }
  }

  private async fresh(endpoint: 'products' | 'balance', actor: string) {
    try {
      return await this.read.refresh(endpoint, actor);
    } catch (error) {
      // The scheduler may have just refreshed: reuse only its successful, fresh snapshot.
      if (
        !(error instanceof SupplierReadError) ||
        !['NGHIENAI_REFRESH_COOLDOWN', 'NGHIENAI_REFRESH_IN_PROGRESS'].includes(error.code)
      )
        throw error;
      const snapshot = await this.read.snapshot(endpoint);
      if (
        snapshot.is_stale ||
        !snapshot.fetched_at ||
        new Date(snapshot.fetched_at).getTime() > Date.now() + 5000
      )
        throw error;
      return snapshot;
    }
  }

  async enable(actor: string): Promise<SupplierSalesControlDto> {
    if (!this.runtimePurchaseEnabled)
      throw new CatalogError('NGHIENAI_PURCHASE_RUNTIME_DISABLED', 409);
    if (!this.read.isConfigured) throw new CatalogError('NGHIENAI_NOT_CONFIGURED', 503);

    const [balance] = await Promise.all([
      this.fresh('balance', actor),
      this.fresh('products', actor),
    ]);
    const wallet = balance.data;
    if (
      !wallet ||
      !('money' in wallet) ||
      wallet.money.currency !== 'VND' ||
      !/^\d+$/.test(wallet.money.amount) ||
      (!this.allowZeroBalance && BigInt(wallet.money.amount) <= 0n)
    )
      throw new CatalogError('NGHIENAI_BALANCE_NOT_READY', 409);

    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL lock_timeout='3s'");
      await c.query("SET LOCAL statement_timeout='10s'");
      await c.query('SELECT pg_advisory_xact_lock(73100063, hashtext(current_schema()))');
      const supplier = (
        await c.query("SELECT status FROM suppliers WHERE id='nghienai' FOR UPDATE")
      ).rows[0];
      const control = (
        await c.query('SELECT enabled FROM nghienai_purchase_control WHERE singleton FOR UPDATE')
      ).rows[0];
      if (!supplier || !control) throw new CatalogError('NGHIENAI_SCHEMA_NOT_READY', 503);
      const counts = await this.counts(c);
      if (!counts.eligibleOfferCount) throw new CatalogError('NGHIENAI_NO_ELIGIBLE_OFFERS', 409);

      await c.query("UPDATE suppliers SET status='ENABLED', updated_at=now() WHERE id='nghienai'");
      await c.query('UPDATE nghienai_purchase_control SET enabled=true WHERE singleton');
      const activated = await c.query(
        `UPDATE supplier_offers o
         SET enabled=true, updated_at=now()
         WHERE o.supplier_id='nghienai' AND ${eligible}
         RETURNING id`,
      );
      await c.query(
        `INSERT INTO audit_logs(action, aggregate_type, actor_subject, metadata)
         VALUES ('NGHIENAI_SALES_ENABLED', 'supplier', $1, $2::jsonb)`,
        [
          actor,
          JSON.stringify({
            eligibleOfferCount: counts.eligibleOfferCount,
            activatedOfferCount: activated.rowCount ?? 0,
          }),
        ],
      );
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      c.release();
    }
    return this.status();
  }

  async disable(actor: string): Promise<SupplierSalesControlDto> {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL lock_timeout='3s'");
      await c.query('SELECT pg_advisory_xact_lock(73100063, hashtext(current_schema()))');
      await c.query("SELECT id FROM suppliers WHERE id='nghienai' FOR UPDATE");
      await c.query('SELECT singleton FROM nghienai_purchase_control WHERE singleton FOR UPDATE');
      await c.query(
        "UPDATE supplier_offers SET enabled=false, updated_at=now() WHERE supplier_id='nghienai'",
      );
      await c.query('UPDATE nghienai_purchase_control SET enabled=false WHERE singleton');
      await c.query("UPDATE suppliers SET status='DISABLED', updated_at=now() WHERE id='nghienai'");
      await c.query(
        `INSERT INTO audit_logs(action, aggregate_type, actor_subject, metadata)
         VALUES ('NGHIENAI_SALES_DISABLED', 'supplier', $1, '{}'::jsonb)`,
        [actor],
      );
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      c.release();
    }
    return this.status();
  }

  private async counts(c: PoolClient) {
    const row = (
      await c.query(
        `SELECT count(*) FILTER(WHERE ${eligible})::int eligible,
                count(*) FILTER(WHERE o.enabled)::int enabled,
                count(*) FILTER(WHERE ${eligible} AND p.sellable)::int published
         FROM supplier_offers o
         LEFT JOIN store_products p ON p.id = o.store_product_id
         WHERE o.supplier_id = 'nghienai'`,
      )
    ).rows[0];
    return {
      eligibleOfferCount: Number(row?.eligible ?? 0),
      enabledOfferCount: Number(row?.enabled ?? 0),
      publishedEligibleCount: Number(row?.published ?? 0),
    };
  }
}
