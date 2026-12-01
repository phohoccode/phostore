import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  isVuaviaSalesApproval,
  type SupplierApproval,
  type SupplierSalesControlDto,
} from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import { VuaviaReadService } from './vuavia-read.js';
import {
  disableSupplierSalesInTx,
  querySupplierOfferCounts,
  refreshFreshSnapshotOrFallback,
} from './supplier-sales-control-shared.js';

const eligible = `o.last_synced_at >= now()-interval '60 seconds'
  AND o.last_synced_at <= now()+interval '5 seconds'
  AND o.price_amount>0 AND o.price_amount=trunc(o.price_amount)
  AND o.price_amount<=9007199254740991 AND o.price_currency IN ('VND','UNVERIFIED')
  AND o.stock_status='IN_STOCK' AND COALESCE(o.stock_count,0)>0
  AND o.store_product_id IS NOT NULL AND o.metadata->>'deliveryType' IN ('AUTO','MANUAL')`;
const positiveWalletSchema = z.object({
  money: z.object({ currency: z.literal('VND'), amount: z.string().regex(/^[1-9][0-9]*$/) }),
});
const nonNegativeWalletSchema = z.object({
  money: z.object({ currency: z.literal('VND'), amount: z.string().regex(/^(?:0|[1-9][0-9]*)$/) }),
});

/** Same operator switch as existing sources; never performs POST /orders. */
export class VuaviaSalesControl {
  readonly requiresOwnerApproval = true;
  private readonly allowZeroBalance: boolean;

  constructor(
    private readonly pool: Pool,
    private readonly read: VuaviaReadService,
    private readonly runtimePurchaseEnabled: boolean,
    options: { allowZeroBalance?: boolean } = {},
  ) {
    this.allowZeroBalance = options.allowZeroBalance === true;
  }

  private get walletValidator() {
    return this.allowZeroBalance ? nonNegativeWalletSchema : positiveWalletSchema;
  }

  async status(): Promise<SupplierSalesControlDto> {
    const c = await this.pool.connect();
    try {
      const supplier = (await c.query("SELECT status FROM suppliers WHERE id='vuavia'")).rows[0];
      const control = (await c.query('SELECT * FROM vuavia_purchase_control WHERE singleton'))
        .rows[0];
      const approvalRequired = !this.approved(control);
      const counts = await querySupplierOfferCounts(c, 'vuavia', eligible);
      return {
        supplierId: 'vuavia',
        enabled: supplier?.status === 'ENABLED' && control?.enabled === true,
        runtimePurchaseEnabled: this.runtimePurchaseEnabled,
        supplierStatus: supplier ? supplier.status : 'MISSING',
        purchaseControlEnabled: control?.enabled === true,
        ...counts,
        checkedAt: new Date().toISOString(),
        approvalRequired,
        blockers: [
          ...(!this.runtimePurchaseEnabled ? ['VUAVIA_PURCHASE_RUNTIME_DISABLED'] : []),
          ...(!this.read.isConfigured ? ['VUAVIA_NOT_CONFIGURED'] : []),
          ...(approvalRequired ? ['VUAVIA_APPROVAL_REQUIRED'] : []),
        ],
      };
    } finally {
      c.release();
    }
  }

  private approved(control: Record<string, unknown> | undefined) {
    return (
      control?.currency_verified === true &&
      Boolean(control.approved_by && control.approved_at && control.verification_reference)
    );
  }

  private fresh(endpoint: 'products' | 'balance') {
    return refreshFreshSnapshotOrFallback({
      refresh: () => this.read.refresh(endpoint),
      snapshot: () => this.read.snapshot(endpoint),
      cooldownCodes: ['VUAVIA_REFRESH_COOLDOWN', 'VUAVIA_REFRESH_IN_PROGRESS'],
    });
  }

  async enable(actor: string, approval?: SupplierApproval): Promise<SupplierSalesControlDto> {
    if (!this.runtimePurchaseEnabled)
      throw new CatalogError('VUAVIA_PURCHASE_RUNTIME_DISABLED', 409);
    if (!this.read.isConfigured) throw new CatalogError('VUAVIA_NOT_CONFIGURED', 503);
    const parsed =
      approval === undefined
        ? undefined
        : isVuaviaSalesApproval(approval)
          ? {
              success: true as const,
              data: { ...approval, verificationReference: approval.verificationReference.trim() },
            }
          : { success: false as const };
    if (parsed && !parsed.success) throw new CatalogError('VUAVIA_INVALID_APPROVAL', 400);
    const before = (await this.pool.query('SELECT * FROM vuavia_purchase_control WHERE singleton'))
      .rows[0];
    if (!parsed?.success && !this.approved(before))
      throw new CatalogError('VUAVIA_APPROVAL_REQUIRED', 409);
    await this.fresh('products');
    const balance = await this.fresh('balance');
    const wallet = this.walletValidator.safeParse(balance.data);
    if (!wallet.success || BigInt(wallet.data.money.amount) > BigInt(Number.MAX_SAFE_INTEGER))
      throw new CatalogError('VUAVIA_BALANCE_NOT_READY', 409);
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL lock_timeout='3s'");
      await c.query("SET LOCAL statement_timeout='10s'");
      await c.query('SELECT pg_advisory_xact_lock(73100061,hashtext(current_schema()))');
      const supplier = (await c.query("SELECT status FROM suppliers WHERE id='vuavia' FOR UPDATE"))
        .rows[0];
      const control = (
        await c.query('SELECT * FROM vuavia_purchase_control WHERE singleton FOR UPDATE')
      ).rows[0];
      if (!supplier || !control) throw new CatalogError('VUAVIA_SCHEMA_NOT_READY', 503);
      if (!parsed?.success && !this.approved(control))
        throw new CatalogError('VUAVIA_APPROVAL_REQUIRED', 409);
      const ready = (
        await c.query(
          'SELECT 1 FROM fulfillment_runtime_control WHERE singleton AND worker_ready_until>clock_timestamp()',
        )
      ).rowCount;
      if (!ready) throw new CatalogError('VUAVIA_WORKER_NOT_READY', 409);
      const snapshots = (
        await c.query(`SELECT endpoint,data FROM supplier_read_state WHERE supplier_id='vuavia'
        AND endpoint IN ('products','balance') AND error_code IS NULL
        AND fetched_at>=clock_timestamp()-interval '60 seconds' AND fetched_at<=clock_timestamp()+interval '5 seconds'
        FOR SHARE`)
      ).rows;
      if (snapshots.length !== 2) throw new CatalogError('VUAVIA_SNAPSHOT_NOT_READY', 409);
      const balanceData = snapshots.find((row) => row.endpoint === 'balance')?.data;
      // Legacy snapshots predate the owner's VND confirmation.
      const lockedWallet = this.walletValidator.safeParse(
        balanceData?.money?.currency === 'UNVERIFIED'
          ? { ...balanceData, money: { ...balanceData.money, currency: 'VND' } }
          : balanceData,
      );
      if (
        !lockedWallet.success ||
        BigInt(lockedWallet.data.money.amount) > BigInt(Number.MAX_SAFE_INTEGER)
      )
        throw new CatalogError('VUAVIA_BALANCE_NOT_READY', 409);
      await c.query(
        "SELECT o.id FROM supplier_offers o WHERE o.supplier_id='vuavia' ORDER BY o.id FOR UPDATE",
      );
      const counts = await querySupplierOfferCounts(c, 'vuavia', eligible);
      if (!counts.eligibleOfferCount) throw new CatalogError('VUAVIA_NO_ELIGIBLE_OFFERS', 409);
      if (parsed?.success) {
        await c.query(
          `UPDATE vuavia_purchase_control SET currency_verified=true,approved_by=$1,approved_at=now(),verification_reference=$2 WHERE singleton`,
          [actor, createHash('sha256').update(parsed.data.verificationReference).digest('hex')],
        );
      }
      await c.query("UPDATE suppliers SET status='ENABLED',updated_at=now() WHERE id='vuavia'");
      await c.query('UPDATE vuavia_purchase_control SET enabled=true WHERE singleton');
      // Convert raw integer prices only after explicit VND verification. Keep Admin prices/publication intact.
      await c.query(
        `UPDATE supplier_offers o SET enabled=false,updated_at=now() WHERE o.supplier_id='vuavia'`,
      );
      const activated =
        await c.query(`UPDATE supplier_offers o SET enabled=true,price_currency='VND',updated_at=now()
        WHERE o.supplier_id='vuavia' AND ${eligible}`);
      await c.query(
        `INSERT INTO audit_logs(action,aggregate_type,actor_subject,metadata)
        VALUES('VUAVIA_SALES_ENABLED','supplier',$1,$2::jsonb)`,
        [
          actor,
          JSON.stringify({
            activatedOfferCount: activated.rowCount,
            approvalRecorded: parsed?.success === true,
            ...(parsed?.success
              ? {
                  currency: 'VND',
                  confirmedNonIdempotentPurchase: true,
                  verificationHash: createHash('sha256')
                    .update(parsed.data.verificationReference)
                    .digest('hex'),
                }
              : {}),
          }),
        ],
      );
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      c.release();
    }
    return this.status();
  }

  async disable(actor: string): Promise<SupplierSalesControlDto> {
    await disableSupplierSalesInTx({
      pool: this.pool,
      supplierId: 'vuavia',
      lockKey: 73100061,
      controlTable: 'vuavia_purchase_control',
      auditAction: 'VUAVIA_SALES_DISABLED',
      actor,
    });
    return this.status();
  }
}
