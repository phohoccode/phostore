import type { Pool } from 'pg';
import type { SupplierSalesControlDto } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import { LehaiReadService } from './lehai-read.js';
import type { SupplierSalesControlAdapter } from './supplier-sales-control.js';
import {
  disableSupplierSalesInTx,
  querySupplierOfferCounts,
  refreshFreshSnapshotOrFallback,
} from './supplier-sales-control-shared.js';

const eligible = `o.last_synced_at >= now()-interval '60 seconds'
  AND o.last_synced_at <= now()+interval '5 seconds'
  AND o.product_type IN ('account','slot','upgrade_account')
  AND COALESCE(o.metadata->>'unsupportedReason','') = ''
  AND o.price_amount > 0 AND o.price_amount = trunc(o.price_amount)
  AND o.price_amount <= 9007199254740991 AND o.price_currency = 'VND'
  AND o.stock_status = 'IN_STOCK' AND COALESCE(o.stock_count,0) > 0
  AND o.store_product_id IS NOT NULL`;

/** Operator sales switch for LeHai Premium (VND + idempotency_key verified API). */
export class LehaiSalesControl implements SupplierSalesControlAdapter {
  readonly requiresOwnerApproval = false;
  private readonly allowZeroBalance: boolean;

  constructor(
    private readonly pool: Pool,
    private readonly read: LehaiReadService,
    private readonly runtimePurchaseEnabled: boolean,
    options: { allowZeroBalance?: boolean } = {},
  ) {
    this.allowZeroBalance = options.allowZeroBalance === true;
  }

  async status(): Promise<SupplierSalesControlDto> {
    const c = await this.pool.connect();
    try {
      const supplier = (
        await c.query("SELECT status FROM suppliers WHERE id='lehai'")
      ).rows[0];
      const control = (
        await c.query('SELECT enabled FROM lehai_purchase_control WHERE singleton')
      ).rows[0];
      const counts = await querySupplierOfferCounts(c, 'lehai', eligible);
      return {
        supplierId: 'lehai',
        enabled: supplier?.status === 'ENABLED' && control?.enabled === true,
        runtimePurchaseEnabled: this.runtimePurchaseEnabled,
        supplierStatus: supplier ? supplier.status : 'MISSING',
        purchaseControlEnabled: control?.enabled === true,
        ...counts,
        checkedAt: new Date().toISOString(),
        approvalRequired: false,
        blockers: [
          ...(!this.runtimePurchaseEnabled ? ['LEHAI_PURCHASE_RUNTIME_DISABLED'] : []),
          ...(!this.read.isConfigured ? ['LEHAI_NOT_CONFIGURED'] : []),
        ],
      };
    } finally {
      c.release();
    }
  }

  private fresh(endpoint: 'products' | 'balance', actor: string) {
    return refreshFreshSnapshotOrFallback({
      refresh: () => this.read.refresh(endpoint, actor),
      snapshot: () => this.read.snapshot(endpoint),
      cooldownCodes: ['LEHAI_REFRESH_COOLDOWN', 'LEHAI_REFRESH_IN_PROGRESS'],
    });
  }

  async enable(actor: string): Promise<SupplierSalesControlDto> {
    if (!this.runtimePurchaseEnabled)
      throw new CatalogError('LEHAI_PURCHASE_RUNTIME_DISABLED', 409);
    if (!this.read.isConfigured) throw new CatalogError('LEHAI_NOT_CONFIGURED', 503);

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
      throw new CatalogError('LEHAI_BALANCE_NOT_READY', 409);

    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL lock_timeout='3s'");
      await c.query("SET LOCAL statement_timeout='10s'");
      await c.query('SELECT pg_advisory_xact_lock(73100064, hashtext(current_schema()))');
      const supplier = (
        await c.query("SELECT status FROM suppliers WHERE id='lehai' FOR UPDATE")
      ).rows[0];
      const control = (
        await c.query('SELECT enabled FROM lehai_purchase_control WHERE singleton FOR UPDATE')
      ).rows[0];
      if (!supplier || !control) throw new CatalogError('LEHAI_SCHEMA_NOT_READY', 503);
      const counts = await querySupplierOfferCounts(c, 'lehai', eligible);
      if (!counts.eligibleOfferCount) throw new CatalogError('LEHAI_NO_ELIGIBLE_OFFERS', 409);

      await c.query("UPDATE suppliers SET status='ENABLED', updated_at=now() WHERE id='lehai'");
      await c.query('UPDATE lehai_purchase_control SET enabled=true WHERE singleton');
      const activated = await c.query(
        `UPDATE supplier_offers o
         SET enabled=true, updated_at=now()
         WHERE o.supplier_id='lehai' AND ${eligible}
         RETURNING id`,
      );
      await c.query(
        `INSERT INTO audit_logs(action, aggregate_type, actor_subject, metadata)
         VALUES ('LEHAI_SALES_ENABLED', 'supplier', $1, $2::jsonb)`,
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
    await disableSupplierSalesInTx({
      pool: this.pool,
      supplierId: 'lehai',
      lockKey: 73100064,
      controlTable: 'lehai_purchase_control',
      auditAction: 'LEHAI_SALES_DISABLED',
      actor,
    });
    return this.status();
  }
}
