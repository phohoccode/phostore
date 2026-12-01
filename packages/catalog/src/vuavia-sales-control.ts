import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import {
  isVuaviaSalesApproval,
  type SupplierApproval,
  type SupplierSalesControlDto,
} from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import { SupplierReadError } from './canboso-read.js';
import { VuaviaReadService } from './vuavia-read.js';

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
      const counts = await this.counts(c);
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

  private async fresh(endpoint: 'products' | 'balance') {
    try {
      return await this.read.refresh(endpoint);
    } catch (error) {
      // The scheduler may have just refreshed: reuse only its successful, fresh snapshot.
      if (
        !(error instanceof SupplierReadError) ||
        !['VUAVIA_REFRESH_COOLDOWN', 'VUAVIA_REFRESH_IN_PROGRESS'].includes(error.code)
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
      const counts = await this.counts(c);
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
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL lock_timeout='3s'");
      await c.query('SELECT pg_advisory_xact_lock(73100061,hashtext(current_schema()))');
      await c.query("SELECT id FROM suppliers WHERE id='vuavia' FOR UPDATE");
      await c.query('SELECT singleton FROM vuavia_purchase_control WHERE singleton FOR UPDATE');
      await c.query(
        "UPDATE supplier_offers SET enabled=false,updated_at=now() WHERE supplier_id='vuavia'",
      );
      await c.query('UPDATE vuavia_purchase_control SET enabled=false WHERE singleton');
      await c.query("UPDATE suppliers SET status='DISABLED',updated_at=now() WHERE id='vuavia'");
      await c.query(
        `INSERT INTO audit_logs(action,aggregate_type,actor_subject,metadata) VALUES('VUAVIA_SALES_DISABLED','supplier',$1,'{}'::jsonb)`,
        [actor],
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

  private async counts(c: PoolClient) {
    const row = (
      await c.query(`SELECT count(*) FILTER(WHERE ${eligible})::int eligible,
      count(*) FILTER(WHERE o.enabled)::int enabled,
      count(*) FILTER(WHERE ${eligible} AND p.sellable)::int published
      FROM supplier_offers o LEFT JOIN store_products p ON p.id=o.store_product_id WHERE o.supplier_id='vuavia'`)
    ).rows[0];
    return {
      eligibleOfferCount: Number(row?.eligible ?? 0),
      enabledOfferCount: Number(row?.enabled ?? 0),
      publishedEligibleCount: Number(row?.published ?? 0),
    };
  }
}
