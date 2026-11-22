import { randomUUID } from 'node:crypto';
import {
  plannedDeliveryChannel,
  validatePurchaseInputs,
  type PurchaseInputs,
} from '@sumistore/contracts';
import { createHmac } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { decryptUtf8 } from '@sumistore/security';
import {
  FakePartnerPurchaseProvider,
  type PartnerPurchaseProvider,
  SupplierRegistry,
  LEGACY_SUPPLIER_ID,
  supplierPurchasePolicy,
  type SupplierPurchasePolicy,
} from '@sumistore/sumistore';
import {
  InterceptedTelegramTransport,
  planDeliveryParts,
  type PrivateDeliveryTransport,
} from './delivery.js';
import { planArtifactDelivery, type DeliverySnapshot } from './zip-delivery.js';
import { digest, FulfillmentError } from './read.js';
import { assertIsolatedTestPool } from './boundary.js';

import { createDefaultPurchaseAdapters } from './purchase-adapter-defaults.js';
import type { SupplierPurchaseAdapters } from './purchase-adapters.js';
import type { Claim, Row, FulfillmentOptions } from './fulfillment-types.js';

/** Shared runtime guards, transaction boundaries and lease fencing. */
export class FulfillmentRepository {
  readonly purchaseAdapters: SupplierPurchaseAdapters;
  constructor(
    readonly pool: Pool,
    readonly provider: PartnerPurchaseProvider | SupplierRegistry,
    readonly telegram: PrivateDeliveryTransport,
    readonly options: FulfillmentOptions,
  ) {
    this.purchaseAdapters = options.purchaseAdapters ?? createDefaultPurchaseAdapters();
    this.runtimeGate();
    if (
      options.mode === 'TEST' &&
      (!(provider instanceof FakePartnerPurchaseProvider) ||
        !(telegram instanceof InterceptedTelegramTransport))
    )
      throw new FulfillmentError('P05_INTERCEPTED_PROVIDERS_REQUIRED');
    if (
      options.mode === 'TEST' &&
      (!options.testOwnerIds?.length || options.testOwnerIds.some((id) => !/^\d{1,16}$/.test(id)))
    )
      throw new FulfillmentError('P05_TEST_OWNER_REQUIRED');
    if (
      !/^[A-Za-z0-9_-]{1,64}$/.test(options.currentKeyVersion) ||
      !options.keyring[options.currentKeyVersion] ||
      Object.values(options.keyring).some(
        (k) =>
          Buffer.from(k, 'base64').length !== 32 ||
          Buffer.from(k, 'base64').toString('base64') !== k,
      )
    )
      throw new FulfillmentError('INVALID_ENCRYPTION_KEYRING');
    if (
      !Number.isInteger(options.leaseSeconds ?? 60) ||
      (options.leaseSeconds ?? 60) < 1 ||
      (options.leaseSeconds ?? 60) > 300 ||
      !Number.isInteger(options.maxDeliveryAttempts ?? 3) ||
      (options.maxDeliveryAttempts ?? 3) < 1 ||
      (options.maxDeliveryAttempts ?? 3) > 5
    )
      throw new FulfillmentError('INVALID_WORKER_LIMITS');
  }

  runtimeGate() {
    if (
      !this.options.enabled ||
      (this.options.mode === 'TEST' &&
        (this.options.fixtureTag !== 'P05_SYNTHETIC_V1' ||
          process.env.NODE_ENV === 'production' ||
          process.env.PURCHASE_RUNTIME_MODE === 'live')) ||
      (this.options.mode === 'LIVE' &&
        (this.options.fixtureTag !== 'P08_LIVE' || process.env.PURCHASE_RUNTIME_MODE !== 'live')) ||
      (!(this.provider instanceof SupplierRegistry) && this.provider.mode !== this.options.mode) ||
      (this.options.mode === 'TEST'
        ? this.telegram.mode !== 'INTERCEPTED_TEST'
        : this.telegram.mode !== 'LIVE')
    )
      throw new FulfillmentError('P05_LIVE_NO_GO_PLATFORM_COMPLIANCE_BLOCKED', 503);
  }

  providerFor(supplierId: string): PartnerPurchaseProvider {
    if (this.provider instanceof SupplierRegistry) {
      const provider = this.provider.purchaseProvider(supplierId);
      if (provider.mode !== this.options.mode) throw new FulfillmentError('SUPPLIER_MODE_MISMATCH');
      return provider;
    }
    // Compatibility for existing test/direct callers is explicitly SumiStore-only.
    if (supplierId !== LEGACY_SUPPLIER_ID) throw new FulfillmentError('SUPPLIER_NOT_REGISTERED');
    return this.provider;
  }

  /** Normalized supplier purchase policy. Unknown/legacy adapters remain conservative. */
  purchasePolicyFor(supplierId: string): SupplierPurchasePolicy {
    if (this.provider instanceof SupplierRegistry) {
      return supplierPurchasePolicy(this.provider.capabilities(supplierId));
    }
    if (supplierId !== LEGACY_SUPPLIER_ID) throw new FulfillmentError('SUPPLIER_NOT_REGISTERED');
    return {
      purchaseEnabled: true,
      purchaseRetry: 'NEVER',
      requiresReconciliation: true,
      requiresApproval: false,
      supportsDurableIdempotencyKey: false,
      vendorIdempotency: 'UNVERIFIED',
    };
  }

  snapshotInputs(order: Row): PurchaseInputs {
    const terms = order.supplier_purchase_snapshot;
    if (terms?.version !== 2) return {};
    try {
      const envelope = terms.inputs;
      const key = this.options.keyring[envelope.keyVersion];
      if (!key) throw new Error();
      const value = JSON.parse(
        decryptUtf8(envelope, key, `checkout-inputs:${order.id}:${order.owner_telegram_snapshot}`),
      );
      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.keys(value).some(
          (field) => !['customerEmail', 'slotMonths', 'customerAccounts'].includes(field),
        ) ||
        (value.customerEmail !== undefined && typeof value.customerEmail !== 'string') ||
        (value.customerAccounts !== undefined &&
          (!Array.isArray(value.customerAccounts) ||
            value.customerAccounts.some((x: unknown) => typeof x !== 'string')))
      )
        throw new Error();
      const validated = validatePurchaseInputs(
        {
          supplierId: order.supplier_id,
          externalProductId: order.supplier_product_snapshot,
          productType: terms.productType,
          purchaseRequirements: terms.purchaseRequirements,
          quantity: order.quantity,
        },
        value,
      );
      if (!validated.ok) throw new Error();
      return validated.inputs || {};
    } catch {
      throw new FulfillmentError('PURCHASE_INPUT_SNAPSHOT_INVALID');
    }
  }

  purchaseAdapterFor(supplierId: string) {
    return this.purchaseAdapters.require(supplierId);
  }

  async context(c: Pick<Pool, 'query'> = this.pool) {
    this.runtimeGate();
    if (this.options.mode === 'TEST') await assertIsolatedTestPool(this.pool, c);
  }

  get phase() {
    return this.options.mode === 'TEST' ? 'P05_TEST' : 'P08_LIVE';
  }

  entitlementFingerprints(items: string[]): string[] {
    // Both normal purchase and recovery share the same retained-key fences and
    // global lock order. Rotation must not reset duplicate detection.
    return [
      ...new Set(
        Object.values(this.options.keyring).flatMap((key) =>
          items.map((item) =>
            createHmac('sha256', Buffer.from(key, 'base64')).update(item).digest('hex'),
          ),
        ),
      ),
    ].sort();
  }

  async tx<T>(fn: (c: PoolClient) => Promise<T>) {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("SET LOCAL statement_timeout='5000ms'");
      const result = await fn(c);
      await c.query('COMMIT');
      return result;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    } finally {
      c.release();
    }
  }

  async audit(
    c: PoolClient,
    orderId: string,
    purchaseId: string | null,
    kind: string,
    previous: string | null,
    next: string | null,
    reason: string | null = null,
    reference?: string,
    deliveryAttemptId?: string,
  ) {
    await c.query(
      'INSERT INTO purchase_events(order_id,supplier_purchase_id,event_key,kind,previous_state,next_state,reason_code,reference_hash,delivery_attempt_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        orderId,
        purchaseId,
        randomUUID(),
        kind,
        previous,
        next,
        reason,
        reference ? digest(reference) : null,
        deliveryAttemptId ?? null,
      ],
    );
  }

  async review(c: PoolClient, orderId: string, purchaseId: string | null, reason: string) {
    await c.query(
      "INSERT INTO reconciliation_cases(order_id,supplier_purchase_id,reason_code,evidence_hash) VALUES($1,$2,$3,$4) ON CONFLICT(order_id) DO UPDATE SET reason_code=EXCLUDED.reason_code,status='OPEN',updated_at=now()",
      [orderId, purchaseId, reason, digest(`${orderId}:${reason}`)],
    );
    await c.query(
      `INSERT INTO recovery_notifications(order_id,reason_code)
      SELECT id,$2 FROM orders WHERE id=$1 AND payment_state='PAID' AND fulfillment_state<>'DELIVERED'
      ON CONFLICT(order_id,event) DO NOTHING`,
      [orderId, reason],
    );
  }

  async reviewBatch(
    c: PoolClient,
    rows: readonly { orderId: string; purchaseId: string | null; reason: string }[],
  ) {
    if (!rows.length) return;
    const payload = JSON.stringify(
      rows.map((row) => ({
        order_id: row.orderId,
        purchase_id: row.purchaseId,
        reason: row.reason,
      })),
    );
    await c.query(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb)
           AS x(order_id uuid,purchase_id uuid,reason text)
       )
       INSERT INTO reconciliation_cases(order_id,supplier_purchase_id,reason_code,evidence_hash)
       SELECT order_id,purchase_id,reason,encode(digest(order_id::text||':'||reason,'sha256'),'hex')
       FROM input
       ON CONFLICT(order_id) DO UPDATE SET supplier_purchase_id=EXCLUDED.supplier_purchase_id,
         reason_code=EXCLUDED.reason_code,status='OPEN',updated_at=now()`,
      [payload],
    );
    await c.query(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(order_id uuid,reason text)
       )
       INSERT INTO recovery_notifications(order_id,reason_code)
       SELECT input.order_id,input.reason FROM input
       JOIN orders ON orders.id=input.order_id
       WHERE orders.payment_state='PAID' AND orders.fulfillment_state<>'DELIVERED'
       ON CONFLICT(order_id,event) DO NOTHING`,
      [payload],
    );
  }

  async auditBatch(
    c: PoolClient,
    rows: readonly {
      orderId: string;
      purchaseId: string | null;
      kind: string;
      previous: string | null;
      next: string | null;
      reason?: string | null;
    }[],
  ) {
    if (!rows.length) return;
    await c.query(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb)
           AS x(order_id uuid,purchase_id uuid,kind text,previous_state text,next_state text,reason text)
       )
       INSERT INTO purchase_events(order_id,supplier_purchase_id,event_key,kind,previous_state,next_state,reason_code)
       SELECT order_id,purchase_id,gen_random_uuid(),kind,previous_state,next_state,reason FROM input`,
      [
        JSON.stringify(
          rows.map((row) => ({
            order_id: row.orderId,
            purchase_id: row.purchaseId,
            kind: row.kind,
            previous_state: row.previous,
            next_state: row.next,
            reason: row.reason ?? null,
          })),
        ),
      ],
    );
  }

  async locked(c: PoolClient, claim: Claim) {
    const j = (
      await c.query(
        "SELECT * FROM worker_jobs WHERE id=$1 AND state='RUNNING' AND lease_token=$2 AND lease_expires_at>now() FOR UPDATE",
        [claim.jobId, claim.token],
      )
    ).rows[0];
    if (!j) throw new FulfillmentError('STALE_LEASE');
    if (j.aggregate_id !== claim.orderId) throw new FulfillmentError('CLAIM_BINDING_MISMATCH');
    const identity = (
      await c.query(
        `SELECT s.*,o.supplier_id AS order_supplier_id,o.public_code,o.product_title_snapshot,o.owner_telegram_snapshot,o.sales_channel,o.supplier_purchase_snapshot FROM supplier_purchases s JOIN orders o ON o.id=s.order_id WHERE s.id=$1 AND s.order_id=$2`,
        [claim.purchaseId, claim.orderId],
      )
    ).rows[0];
    if (
      !identity ||
      identity.supplier_id !== claim.supplierId ||
      identity.order_supplier_id !== claim.supplierId ||
      plannedDeliveryChannel(identity.sales_channel) !== claim.channel ||
      identity.customer_owner_snapshot !== claim.ownerId ||
      identity.owner_telegram_snapshot !== claim.ownerId ||
      identity.public_code !== claim.publicCode ||
      identity.product_title_snapshot !== claim.title ||
      identity.supplier_product_id !== claim.input.productId ||
      identity.partner_ref !== claim.input.partnerRef ||
      identity.quantity !== claim.input.quantity ||
      Number(identity.unit_price_snapshot_vnd) !== claim.input.unitCostVnd
    )
      throw new FulfillmentError('CLAIM_BINDING_MISMATCH');
    if (j.kind === 'PURCHASE') {
      if (
        this.purchasePolicyFor(claim.supplierId).supportsDurableIdempotencyKey &&
        (identity.idempotency_key !== claim.input.idempotencyKey ||
          identity.request_fingerprint !==
            this.purchaseAdapterFor(claim.supplierId).fingerprint(
              claim.input,
              { ...identity, supplier_id: claim.supplierId },
              this,
            ))
      )
        throw new FulfillmentError('SUPPLIER_PAYLOAD_CONFLICT');
      if (
        !(
          await c.query('SELECT 1 FROM purchase_attempts WHERE id=$1 AND supplier_purchase_id=$2', [
            claim.attemptId,
            claim.purchaseId,
          ])
        ).rowCount
      )
        throw new FulfillmentError('CLAIM_BINDING_MISMATCH');
    } else if (j.kind === 'DELIVERY') {
      if (
        !(
          await c.query(
            'SELECT 1 FROM delivery_attempts d JOIN fulfillments f ON f.id=d.fulfillment_id WHERE d.id=$1 AND f.id=$2 AND f.order_id=$3 AND f.owner_telegram_snapshot=$4 AND ($5::int IS NULL OR d.delivery_part=$5)',
            [
              claim.attemptId,
              claim.fulfillmentId,
              claim.orderId,
              claim.ownerId,
              claim.partNo ?? null,
            ],
          )
        ).rowCount
      )
        throw new FulfillmentError('CLAIM_BINDING_MISMATCH');
    } else throw new FulfillmentError('CLAIM_BINDING_MISMATCH');
    return j;
  }

  async heartbeat(claim: Claim) {
    await this.context();
    return this.tx(async (c) => {
      await this.locked(c, claim);
      await c.query(
        'UPDATE worker_jobs SET lease_expires_at=now()+make_interval(secs=>$2) WHERE id=$1',
        [claim.jobId, this.options.leaseSeconds ?? 60],
      );
      await c.query(
        'UPDATE supplier_purchases SET lease_expires_at=now()+make_interval(secs=>$2) WHERE id=$1 AND lease_token=$3',
        [claim.purchaseId, this.options.leaseSeconds ?? 60, claim.token],
      );
      return true;
    });
  }

  async finishJob(
    c: PoolClient,
    claim: Claim,
    state: string,
    reason: string | null = null,
    retrySeconds?: number,
  ) {
    await c.query(
      'UPDATE worker_jobs SET state=$2,last_error_code=$3,locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,next_run_at=now()+make_interval(secs=>$4) WHERE id=$1',
      [claim.jobId, state, reason, retrySeconds ?? 0],
    );
  }

  deliveryChannel(salesChannel: unknown): 'WEBSITE' | 'TELEGRAM' {
    const channel = plannedDeliveryChannel(salesChannel);
    if (channel === 'UNKNOWN') throw new FulfillmentError('DELIVERY_CHANNEL_UNKNOWN');
    return channel;
  }

  liveParts(order: Row, items: unknown, buildZip = true) {
    return order.delivery_format === 'ZIP_V1'
      ? planArtifactDelivery(order as DeliverySnapshot, items, buildZip)
      : planDeliveryParts(order.public_code, order.product_title_snapshot, items);
  }

  async withHeartbeat<T>(claim: Claim, work: () => Promise<T>) {
    const timer = setInterval(
      () => {
        void this.heartbeat(claim).catch(() => {});
      },
      Math.max(200, ((this.options.leaseSeconds ?? 60) * 1000) / 3),
    );
    try {
      return await work();
    } finally {
      clearInterval(timer);
    }
  }
}
