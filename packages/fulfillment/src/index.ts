import { randomUUID } from 'node:crypto';
import { plannedDeliveryChannel, validatePurchaseInputs, type PurchaseInputs } from '@sumistore/contracts';
import { createHmac } from 'node:crypto';
import type { ClaimedJob } from '@sumistore/database';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { CustomerRepository, type CustomerRepositoryOptions } from '@sumistore/customer';
import { encryptUtf8, decryptUtf8 } from '@sumistore/security';
import {
  FakePartnerPurchaseProvider,
  normalizeCanonicalPurchase,
  type PartnerPurchaseProvider,
  type PurchaseInput,
  SupplierRegistry,
  LEGACY_SUPPLIER_ID,
  SupplierError,
  supplierErrorCode,
  canbosoPurchaseInputFingerprint,
} from '@sumistore/sumistore';
import {
  InterceptedTelegramTransport,
  formatDelivery,
  planDeliveryParts,
  orderCopyPresentation,
  type PrivateDeliveryTransport,
  type DeliveryPart,
} from './delivery.js';
import { planArtifactDelivery, type DeliverySnapshot } from './zip-delivery.js';
export * from './zip-delivery.js';
import { digest, FulfillmentError } from './read.js';
import { assertIsolatedTestPool } from './boundary.js';
export * from './delivery.js';
export * from './read.js';
export * from './channel-projection.js';
export * from './recovery-notifications.js';

type Row = QueryResultRow;
export type FulfillmentOptions = {
  enabled: true;
  mode: 'TEST' | 'LIVE';
  fixtureTag: 'P05_SYNTHETIC_V1' | 'P08_LIVE';
  testOwnerIds: string[];
  keyring: Readonly<Record<string, string>>;
  currentKeyVersion: string;
  customer: CustomerRepositoryOptions;
  leaseSeconds?: number;
  maxDeliveryAttempts?: number;
};
export type TestFulfillmentOptions = FulfillmentOptions & {
  mode: 'TEST';
  fixtureTag: 'P05_SYNTHETIC_V1';
};
type Claim = {
  supplierId: string;
  jobId: string;
  token: string;
  orderId: string;
  purchaseId: string;
  attemptId: string;
  input: PurchaseInput;
  ownerId: string;
  publicCode: string;
  title: string;
  channel: 'WEBSITE' | 'TELEGRAM';
  fulfillmentId?: string;
  partNo?: number;
};
export class FulfillmentEngine {
  constructor(
    private readonly pool: Pool,
    private readonly provider: PartnerPurchaseProvider | SupplierRegistry,
    private readonly telegram: PrivateDeliveryTransport,
    private readonly options: FulfillmentOptions,
  ) {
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
  private runtimeGate() {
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
  private providerFor(supplierId: string): PartnerPurchaseProvider {
    if (this.provider instanceof SupplierRegistry) {
      const provider = this.provider.purchaseProvider(supplierId);
      if (provider.mode !== this.options.mode) throw new FulfillmentError('SUPPLIER_MODE_MISMATCH');
      return provider;
    }
    // Compatibility for existing test/direct callers is explicitly SumiStore-only.
    if (supplierId !== LEGACY_SUPPLIER_ID) throw new FulfillmentError('SUPPLIER_NOT_REGISTERED');
    return this.provider;
  }
  private snapshotInputs(order: Row): PurchaseInputs {
    const terms = order.supplier_purchase_snapshot;
    if (terms?.version !== 2) return {};
    try {
      const envelope = terms.inputs;
      const key = this.options.keyring[envelope.keyVersion];
      if (!key) throw new Error();
      const value = JSON.parse(decryptUtf8(envelope, key, `checkout-inputs:${order.id}:${order.owner_telegram_snapshot}`));
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
          Object.keys(value).some((field) => !['customerEmail','slotMonths','customerAccounts'].includes(field)) ||
          (value.customerEmail !== undefined && typeof value.customerEmail !== 'string') ||
          (value.customerAccounts !== undefined && (!Array.isArray(value.customerAccounts) || value.customerAccounts.some((x: unknown) => typeof x !== 'string'))))
        throw new Error();
      const validated = validatePurchaseInputs({
        supplierId: order.supplier_id, externalProductId: order.supplier_product_snapshot,
        productType: terms.productType, purchaseRequirements: terms.purchaseRequirements, quantity: order.quantity,
      }, value);
      if (!validated.ok) throw new Error();
      return validated.inputs || {};
    } catch {
      throw new FulfillmentError('PURCHASE_INPUT_SNAPSHOT_INVALID');
    }
  }
  private inputFingerprint(input: PurchaseInput, terms: Row | undefined) {
    const key = terms?.version === 2 ? this.options.keyring[terms.inputs?.keyVersion] : undefined;
    if (terms?.version === 2 && !key) throw new FulfillmentError('ENCRYPTION_KEY_UNAVAILABLE');
    return canbosoPurchaseInputFingerprint(input, key);
  }
  private async context(c: Pick<Pool, 'query'> = this.pool) {
    this.runtimeGate();
    if (this.options.mode === 'TEST') await assertIsolatedTestPool(this.pool, c);
  }
  private get phase() {
    return this.options.mode === 'TEST' ? 'P05_TEST' : 'P08_LIVE';
  }
  private entitlementFingerprints(items: string[]): string[] {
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
  private async tx<T>(fn: (c: PoolClient) => Promise<T>) {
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
  private async audit(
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
  private async review(c: PoolClient, orderId: string, purchaseId: string | null, reason: string) {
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
  /** Audited eligibility. A PAID string or environment toggle is never sufficient. */
  private async canStartPurchase(c: PoolClient, orderId: string): Promise<Row> {
    const authJoin =
      this.options.mode === 'TEST'
        ? `JOIN synthetic_purchase_authorizations a ON a.order_id=o.id AND a.fixture_tag='P05_SYNTHETIC_V1'`
        : '';
    const r = (
      await c.query(
        `SELECT o.*,so.product_type AS supplier_product_type,so.metadata AS supplier_product_metadata,i.product_token,i.status intent_status,i.order_code,i.mode intent_mode,p.id payment_id,p.amount_vnd,p.status provider_status,p.currency,p.provider_transaction_id,p.provider_event_id,p.payos_payment_link_id,c.telegram_user_id FROM orders o LEFT JOIN supplier_offers so ON so.id=o.supplier_offer_id JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id AND p.order_id=o.id JOIN customers c ON c.id=o.customer_id ${authJoin} WHERE o.id=$1 FOR UPDATE OF o,i,p`,
        [orderId],
      )
    ).rows[0];
    if (
      !r ||
      r.payment_mode !== this.options.mode ||
      (this.options.mode === 'TEST'
        ? r.sales_channel !== 'TELEGRAM_QR'
        : !['TELEGRAM_QR', 'WEBSITE'].includes(r.sales_channel)) ||
      r.payment_currency !== 'VND' ||
      r.payment_state !== 'PAID' ||
      r.intent_status !== 'PAID' ||
      r.provider_status !== 'PAID' ||
      r.currency !== 'VND' ||
      r.refund_state !== 'NONE' ||
      r.purchase_state !== 'NOT_QUEUED' ||
      (r.sales_channel === 'WEBSITE'
        ? r.owner_telegram_snapshot !== `web:${digest(String(r.customer_id)).slice(0, 48)}`
        : r.owner_telegram_snapshot !== r.telegram_user_id) ||
      (this.options.mode === 'TEST' &&
        !this.options.testOwnerIds!.includes(r.owner_telegram_snapshot)) ||
      String(r.amount_vnd) !== String(r.total_snapshot_vnd) ||
      r.quantity < 1 ||
      r.quantity > 100 ||
      r.intent_mode !== this.options.mode
    )
      throw new FulfillmentError('PURCHASE_INELIGIBLE');
    if (
      (r.sales_channel === 'WEBSITE'
        ? !/^web:[a-f0-9]{48}$/.test(r.owner_telegram_snapshot)
        : !/^[1-9][0-9]{0,15}$/.test(r.owner_telegram_snapshot)) ||
      !/^[A-Za-z0-9_-]{1,200}$/.test(r.supplier_product_snapshot ?? '') ||
      !Number.isSafeInteger(Number(r.cost_price_snapshot_vnd)) ||
      Number(r.cost_price_snapshot_vnd) <= 0 ||
      !Number.isSafeInteger(Number(r.cost_price_snapshot_vnd) * r.quantity)
    )
      throw new FulfillmentError('INVALID_PURCHASE_SNAPSHOT');
    if (
      this.options.mode === 'LIVE' &&
      !(
        await c.query(
          `SELECT 1 FROM fulfillment_runtime_control WHERE singleton AND ($2::timestamptz>=cutover_at OR EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations WHERE order_id=$1)) AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations WHERE order_id=$1)`,
          [orderId, r.created_at],
        )
      ).rowCount
    )
      throw new FulfillmentError('BACKLOG_NOT_AUTHORIZED');
    const receipt = (
      await c.query(
        `SELECT e.id FROM payment_event_inbox e JOIN payment_events a ON a.event_key=e.event_key AND a.kind='WEBHOOK_PAID' AND a.reference_hash=$5 WHERE e.event_key=$1 AND e.source='WEBHOOK' AND e.signature_verified=true AND e.remote_status='PAID' AND e.result='PAID' AND e.processed_at IS NOT NULL AND e.order_code=$2 AND e.link_id=$3 AND e.reference=$4 AND e.amount=$6 AND e.currency='VND' AND e.mode=$7`,
        [
          r.provider_event_id,
          r.order_code,
          r.payos_payment_link_id,
          r.provider_transaction_id,
          digest(String(r.provider_transaction_id)),
          r.total_snapshot_vnd,
          this.options.mode,
        ],
      )
    ).rows[0];
    if (!receipt) throw new FulfillmentError('VERIFIED_PAYMENT_RECEIPT_REQUIRED');
    if (
      (
        await c.query(
          "SELECT 1 FROM payment_notifications n JOIN payment_intents i ON i.id=n.intent_id WHERE i.order_id=$1 AND n.status='PAYMENT_REVIEW' UNION ALL SELECT 1 FROM supplier_purchases WHERE order_id=$1",
          [orderId],
        )
      ).rowCount
    )
      throw new FulfillmentError('PRIOR_OR_UNRESOLVED_PURCHASE');
    const snapshot =
      this.options.mode === 'TEST'
        ? await new CustomerRepository(c, this.options.customer).checkoutSnapshot(r.product_token)
        : null;
    if (
      this.options.mode === 'TEST' &&
      (!snapshot ||
        snapshot.supplierProductId !== r.supplier_product_snapshot ||
        snapshot.title !== r.product_title_snapshot ||
        snapshot.version !== r.product_version_snapshot ||
        String(snapshot.unitPriceVnd) !== String(r.sale_price_snapshot_vnd) ||
        String(snapshot.costVnd) !== String(r.cost_price_snapshot_vnd) ||
        snapshot.costVnd <= 0)
    )
      throw new FulfillmentError('PRODUCT_GUARD_CHANGED');
    this.providerFor(r.supplier_id);
    const supplier = (await c.query('SELECT status FROM suppliers WHERE id=$1', [r.supplier_id])).rows[0];
    if (supplier?.status !== 'ENABLED') throw new FulfillmentError('SUPPLIER_DISABLED');
    if (r.supplier_id === 'canboso') {
      const control = (await c.query('SELECT enabled FROM canboso_purchase_control WHERE singleton')).rows[0];
      const terms = r.supplier_purchase_snapshot;
      if (!control?.enabled || terms?.approved !== true || terms?.currency !== 'VND' ||
          (terms?.version !== 2 && (terms?.productType !== 'account' ||
            Object.entries(terms?.purchaseRequirements ?? {}).some(([name, value]) =>
              ['customerEmail', 'customerAccounts', 'slotMonths'].includes(name) && value === true))))
        throw new FulfillmentError('CANBOSO_INPUT_UI_NOT_READY');
      if (terms?.version === 2) {
        if (r.supplier_product_snapshot === 'slot_chatgpt_business' || terms.purchaseRequirements?.slotMonths)
          throw new FulfillmentError('CANBOSO_VARIANT_PRICE_UNVERIFIED');
        this.snapshotInputs(r);
      }
      const offer = (await c.query(
        "SELECT enabled FROM supplier_offers WHERE id=$1 AND supplier_id='canboso' AND external_product_id=$2",
        [r.supplier_offer_id, r.supplier_product_snapshot],
      )).rows[0];
      if (!offer?.enabled) throw new FulfillmentError('SUPPLIER_OFFER_DISABLED');
    }
    return r;
  }
  async claimPurchase(job?: ClaimedJob): Promise<Claim | null> {
    await this.context();
    return this.tx(async (c) => {
      // A runner already owns this exact lease. Wait for transient row locks;
      // skipping it would let the runner mistake a no-op handler for success.
      // Standalone queue scans still skip jobs owned by other claimants.
      const j = (
        await c.query(
          `SELECT j.* FROM worker_jobs j ${this.options.mode === 'TEST' ? "JOIN synthetic_purchase_authorizations a ON a.order_id=j.aggregate_id AND a.fixture_tag='P05_SYNTHETIC_V1'" : "JOIN orders eligible ON eligible.id=j.aggregate_id AND eligible.payment_mode='LIVE' AND (eligible.created_at>=(SELECT cutover_at FROM fulfillment_runtime_control WHERE singleton) OR EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations WHERE order_id=eligible.id))"} WHERE j.kind='PURCHASE' AND ${job ? "j.id=$1 AND j.state='RUNNING' AND j.lease_token=$2 AND j.lease_expires_at>now()" : "j.state='QUEUED' AND j.next_run_at<=now()"} ORDER BY j.created_at,j.id FOR UPDATE OF j ${job ? '' : 'SKIP LOCKED'} LIMIT 1`,
          job ? [job.id, job.leaseToken] : [],
        )
      ).rows[0];
      if (!j) return null;
      let o: Row;
      try {
        o = await this.canStartPurchase(c, j.aggregate_id);
      } catch (e) {
        const reason = e instanceof FulfillmentError ? e.code : e instanceof SupplierError
          ? `SUPPLIER_${e.code.toUpperCase()}` : 'ELIGIBILITY_ERROR';
        await c.query(
          "UPDATE worker_jobs SET state='FAILED',last_error_code=$2,locked_by=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1",
          [j.id, reason],
        );
        await this.review(c, j.aggregate_id, null, reason);
        await this.audit(c, j.aggregate_id, null, 'ELIGIBILITY_REJECTED', null, null, reason);
        return null;
      }
      const ref = `${this.options.mode === 'LIVE' ? 'SS' : 'P05'}_${String(o.id).replaceAll('-', '')}`,
        token = job?.leaseToken ?? randomUUID(),
        // CanBoSo idempotency is generated once before the first POST and is
        // persisted with the supplier intent. It is never regenerated on an
        // ambiguous outcome; legacy SumiStore keeps its existing identity.
        idempotencyKey = o.supplier_id === 'canboso' ? `cb_${randomUUID().replaceAll('-', '')}` : null;
      const requirements = o.supplier_id === 'canboso'
        ? o.supplier_purchase_snapshot?.purchaseRequirements
        : undefined;
      const input: PurchaseInput = {
        productId: o.supplier_product_snapshot,
        quantity: o.quantity,
        partnerRef: ref,
        unitCostVnd: Number(o.cost_price_snapshot_vnd),
        ...(o.supplier_id === 'canboso' && o.supplier_purchase_snapshot?.productType
          ? { productType: String(o.supplier_purchase_snapshot.productType) }
          : {}),
        ...(requirements && typeof requirements === 'object' ? { purchaseRequirements: requirements } : {}),
        ...(idempotencyKey ? { idempotencyKey } : {}),
        ...(o.supplier_id === 'canboso' ? this.snapshotInputs(o) : {}),
      };
      const requestFingerprint =
        o.supplier_id === 'canboso'
          ? this.inputFingerprint(input, o.supplier_purchase_snapshot)
          : digest(JSON.stringify({
              supplierId: o.supplier_id,
              productId: o.supplier_product_snapshot,
              quantity: o.quantity,
              partnerRef: ref,
              unitCostVnd: Number(o.cost_price_snapshot_vnd),
            }));
      const p = (
        await c.query(
          `INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,state,quantity,mode,product_title_snapshot,unit_price_snapshot_vnd,total_estimate_vnd,customer_owner_snapshot,attempt_count,lease_generation,lease_token,lease_expires_at,started_at,supplier_id,operation_key,idempotency_key,request_fingerprint) VALUES($1,$2,$3,'QUEUED',$4,$5,$6,$7,$8,$9,1,1,$10,now()+make_interval(secs=>$11),now(),$12,$13,$14,$15) RETURNING id`,
          [
            o.id,
            o.supplier_product_snapshot,
            ref,
            o.quantity,
            this.options.mode,
            o.product_title_snapshot,
            o.cost_price_snapshot_vnd,
            Number(o.cost_price_snapshot_vnd) * o.quantity,
            o.owner_telegram_snapshot,
            token,
            this.options.leaseSeconds ?? 60,
            o.supplier_id,
            `purchase:${o.id}`,
            idempotencyKey,
            requestFingerprint,
          ],
        )
      ).rows[0]!;
      if (o.supplier_id === 'canboso') {
        const sealed = encryptUtf8(
          JSON.stringify({
            productId: input.productId,
            quantity: input.quantity,
            ...(input.productType ? { productType: input.productType } : {}),
            ...(input.customerEmail ? { customerEmail: input.customerEmail } : {}),
            ...(input.customerAccounts ? { customerAccounts: input.customerAccounts } : {}),
            ...(input.slotMonths ? { slotMonths: input.slotMonths } : {}),
          }),
          this.options.keyring[this.options.currentKeyVersion]!,
          this.options.currentKeyVersion,
          `${o.id}:${o.owner_telegram_snapshot}`,
        );
        await c.query(
          'UPDATE supplier_purchases SET input_ciphertext=$2,input_nonce=$3,input_auth_tag=$4,input_key_version=$5 WHERE id=$1',
          [
            p.id,
            Buffer.from(sealed.ciphertext, 'base64'),
            Buffer.from(sealed.nonce, 'base64'),
            Buffer.from(sealed.authTag, 'base64'),
            sealed.keyVersion,
          ],
        );
      }
      await c.query("UPDATE orders SET purchase_state='QUEUED' WHERE id=$1", [o.id]);
      await c.query("UPDATE orders SET purchase_state='PURCHASING' WHERE id=$1", [o.id]);
      await c.query("UPDATE supplier_purchases SET state='PURCHASING' WHERE id=$1", [p.id]);
      const attempt = (
        await c.query(
          "INSERT INTO purchase_attempts(supplier_purchase_id,attempt_no,outcome,request_fingerprint) VALUES($1,1,'STARTED',$2) RETURNING id",
          [p.id, requestFingerprint],
        )
      ).rows[0]!;
      if (!job)
        await c.query(
          "UPDATE worker_jobs SET state='RUNNING',locked_by=$4,lease_token=$2,lease_expires_at=now()+make_interval(secs=>$3),attempts=attempts+1,payload=jsonb_build_object('phase',$5::text) WHERE id=$1",
          [j.id, token, this.options.leaseSeconds ?? 60, 'P05_TEST_WORKER', this.phase],
        );
      else
        await c.query(
          "UPDATE worker_jobs SET payload=jsonb_build_object('phase',$2::text) WHERE id=$1",
          [j.id, this.phase],
        );
      await this.audit(c, o.id, p.id, 'PURCHASE_STARTED', 'QUEUED', 'PURCHASING');
      return {
        supplierId: o.supplier_id,
        jobId: j.id,
        token,
        orderId: o.id,
        purchaseId: p.id,
        attemptId: attempt.id,
        input,
        ownerId: o.owner_telegram_snapshot,
        publicCode: o.public_code,
        title: o.product_title_snapshot,
        channel: this.deliveryChannel(o.sales_channel),
      };
    });
  }
  private async locked(c: PoolClient, claim: Claim) {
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
      if (claim.supplierId === 'canboso' && (
        identity.idempotency_key !== claim.input.idempotencyKey ||
        identity.request_fingerprint !== this.inputFingerprint(claim.input, identity.supplier_purchase_snapshot)
      )) throw new FulfillmentError('SUPPLIER_PAYLOAD_CONFLICT');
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
  private async finishJob(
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
  async processPurchase(claim: Claim) {
    await this.context();
    // Check lease before the external boundary; durable STARTED means any crash is ambiguous.
    await this.tx(async (c) => {
      await this.locked(c, claim);
      this.providerFor(claim.supplierId);
      const supplier = (await c.query('SELECT status FROM suppliers WHERE id=$1', [claim.supplierId])).rows[0];
      if (supplier?.status !== 'ENABLED') throw new FulfillmentError('SUPPLIER_DISABLED');
      if (
        (
          await c.query(
            "UPDATE purchase_attempts SET dispatch_started_at=now() WHERE id=$1 AND outcome='STARTED' AND dispatch_started_at IS NULL",
            [claim.attemptId],
          )
        ).rowCount !== 1
      )
        throw new FulfillmentError('PURCHASE_ALREADY_DISPATCHED');
    });
    let response;
    try {
      response = await this.providerFor(claim.supplierId).purchase(claim.input);
    } catch {
      response = { kind: 'AMBIGUOUS' as const, httpStatus: null, reason: 'TRANSPORT_UNKNOWN' };
    }
    // A supplier payment/pending order is never a customer delivery confirmation.
    let result = response.kind === 'PENDING'
      ? { ...response, kind: 'AMBIGUOUS' as const, reason: 'SUPPLIER_PENDING' }
      : response;
    console.info(JSON.stringify({service: 'fulfillment', event: 'supplier.purchase.result',
      supplier_id: claim.supplierId, order_id: claim.orderId, purchase_intent_id: claim.purchaseId,
      correlation_id: claim.attemptId, outcome: response.kind}));
    // Persist evidence before presentation/dedupe can fail. This is not PURCHASED.
    // A database outage at this point remains uncertain and is never re-POSTed.
    if (this.options.mode === 'LIVE') {
      const evidence = result.kind === 'CONFIRMED' ? result : result.evidence;
      if (evidence !== undefined)
        await this.tx(async (c) => {
          await this.locked(c, claim);
          const sealed = encryptUtf8(
            JSON.stringify(evidence),
            this.options.keyring[this.options.currentKeyVersion]!,
            this.options.currentKeyVersion,
            `${claim.orderId}:${claim.ownerId}`,
          );
          await c.query(
            `UPDATE purchase_attempts SET evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4,evidence_key_version=$5,
              http_status=$6,response_metadata=response_metadata || jsonb_build_object('evidenceFormat',$7::text) WHERE id=$1`,
            [
              claim.attemptId,
              Buffer.from(sealed.ciphertext, 'base64'),
              Buffer.from(sealed.nonce, 'base64'),
              Buffer.from(sealed.authTag, 'base64'),
              sealed.keyVersion,
              result.httpStatus,
              result.kind === 'CONFIRMED' ? 'CANONICAL_V1' : 'PROVIDER_RESPONSE',
            ],
          );
        });
    }
    // No SQL transaction is open during purchase(). A failed commit is recovered as ambiguous.
    if (this.options.mode === 'LIVE' && result.kind === 'CONFIRMED') {
      const order = (await this.pool.query('SELECT * FROM orders WHERE id=$1', [claim.orderId]))
        .rows[0]!;
      try {
        this.liveParts(order, result.items, false);
      } catch {
        result = {
          kind: 'AMBIGUOUS',
          httpStatus: result.httpStatus,
          reason: 'DELIVERY_PACKAGING_INVALID',
        };
      }
    }
    const outcome = result;
    await this.tx(async (c) => {
      const result = outcome;
      await this.locked(c, claim);
      const s = (
        await c.query(
          'SELECT * FROM supplier_purchases WHERE id=$1 AND lease_token=$2 FOR UPDATE',
          [claim.purchaseId, claim.token],
        )
      ).rows[0];
      if (!s || s.state !== 'PURCHASING') throw new FulfillmentError('STALE_LEASE');
      const confirmed = result.kind === 'CONFIRMED';
      const next = confirmed
        ? 'PURCHASED'
        : result.kind === 'DEFINITIVE_FAILURE'
          ? 'FAILED'
          : 'RECONCILING';
      const reason = confirmed ? null : result.reason;
      if (confirmed) {
        const o = (await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [claim.orderId]))
          .rows[0]!;
        if (o.payment_state !== 'PAID' || o.refund_state !== 'NONE')
          throw new FulfillmentError('PAYMENT_CHANGED_AFTER_PURCHASE');
        // Validate the final presentation before persisting or dispatching a secret.
        if (this.options.mode === 'LIVE') {
          // Keyed fingerprints, not plaintext or dictionary-attackable hashes.
          for (const fingerprint of this.entitlementFingerprints(result.items)) {
            const inserted = await c.query(
              'INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING order_id',
              [fingerprint, claim.orderId],
            );
            if (!inserted.rowCount) throw new FulfillmentError('DUPLICATE_ENTITLEMENT');
          }
        }
        const parts: DeliveryPart[] =
          this.options.mode === 'LIVE'
            ? this.liveParts(o, result.items, false)
            : [{ text: formatDelivery(claim.publicCode, claim.title, result.items) }];
        const sealed = encryptUtf8(
          JSON.stringify(result.items),
          this.options.keyring[this.options.currentKeyVersion]!,
          this.options.currentKeyVersion,
          `${claim.orderId}:${claim.ownerId}`,
        );
        const fulfillment = (
          await c.query(
            'INSERT INTO fulfillments(order_id,ciphertext,nonce,auth_tag,key_version,owner_telegram_snapshot,supplier_order_code_private) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
            [
              claim.orderId,
              Buffer.from(sealed.ciphertext, 'base64'),
              Buffer.from(sealed.nonce, 'base64'),
              Buffer.from(sealed.authTag, 'base64'),
              sealed.keyVersion,
              claim.ownerId,
              result.supplierOrderCode,
            ],
          )
        ).rows[0]!;
        if (this.options.mode === 'LIVE') {
          for (let index = 0; index < parts.length; index++)
            await c.query(
              'INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,part_kind) VALUES($1,$2,$3)',
              [fulfillment.id, index + 1, parts[index]!.kind ?? 'LEGACY'],
            );
        }
        await c.query(
          "INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES('DELIVERY',$1,$2,jsonb_build_object('phase',$3::text)) ON CONFLICT DO NOTHING",
          [claim.orderId, `delivery:${claim.orderId}`, this.phase],
        );
      }
      await c.query(
        'UPDATE supplier_purchases SET state=$2,supplier_order_code=$3,last_error_code=$4,finished_at=now(),lease_token=NULL,lease_expires_at=NULL WHERE id=$1',
        [claim.purchaseId, next, confirmed ? result.supplierOrderCode : response.kind === 'PENDING' ? response.supplierOrderCode ?? null : null, reason],
      );
      await c.query('UPDATE orders SET purchase_state=$2 WHERE id=$1', [
        claim.orderId,
        next === 'FAILED' ? 'PURCHASE_FAILED' : next,
      ]);
      await c.query(
        'UPDATE purchase_attempts SET outcome=$2,normalized_outcome=$3,http_status=$4,supplier_order_code=$5,finished_at=now(),response_metadata=response_metadata || $6::jsonb WHERE id=$1',
        [
          claim.attemptId,
          confirmed ? 'COMPLETED' : next === 'FAILED' ? 'FAILED' : 'UNKNOWN',
          response.kind === 'PENDING' ? 'PENDING' : result.kind,
          result.httpStatus,
          confirmed ? result.supplierOrderCode : null,
      JSON.stringify({ kind: response.kind, reason, ...(!confirmed ? {errorCode: supplierErrorCode(result.httpStatus ?? 0, reason!)} : {}), ...(response.kind === 'PENDING' ? {supplierPayment: response.supplierPayment} : {}) }),
        ],
      );
      if (!confirmed) await this.review(c, claim.orderId, claim.purchaseId, reason!);
      await this.audit(
        c,
        claim.orderId,
        claim.purchaseId,
        'PURCHASE_RESULT',
        'PURCHASING',
        next,
        reason,
        confirmed ? result.supplierOrderCode : undefined,
      );
      await this.finishJob(
        c,
        claim,
        next === 'RECONCILING' ? 'RECONCILING' : next === 'FAILED' ? 'FAILED' : 'SUCCEEDED',
        reason,
      );
    });
  }
  async purchaseTick() {
    await this.recover();
    const c = await this.claimPurchase();
    if (!c) return false;
    await this.withHeartbeat(c, () => this.processPurchase(c));
    return true;
  }

  private deliveryChannel(salesChannel: unknown): 'WEBSITE' | 'TELEGRAM' {
    const channel = plannedDeliveryChannel(salesChannel);
    if (channel === 'UNKNOWN') throw new FulfillmentError('DELIVERY_CHANNEL_UNKNOWN');
    return channel;
  }
  async claimDelivery(job?: ClaimedJob): Promise<Claim | null> {
    await this.context();
    return this.tx(async (c) => {
      // As with purchase, an already leased job must not be skipped on contention.
      const j = (
        await c.query(
          `SELECT j.* FROM worker_jobs j ${this.options.mode === 'TEST' ? 'JOIN synthetic_purchase_authorizations a ON a.order_id=j.aggregate_id' : ''} WHERE j.kind='DELIVERY' AND j.payload->>'phase'=$1 AND ${job ? "j.id=$2 AND j.state='RUNNING' AND j.lease_token=$3 AND j.lease_expires_at>now()" : "(j.state='QUEUED' OR (j.state='FAILED' AND j.last_error_code='USER_UNAVAILABLE' AND EXISTS(SELECT 1 FROM orders web_order WHERE web_order.id=j.aggregate_id AND web_order.sales_channel='WEBSITE'))) AND j.next_run_at<=now()"} ORDER BY j.created_at,j.id FOR UPDATE OF j ${job ? '' : 'SKIP LOCKED'} LIMIT 1`,
          job ? [this.phase, job.id, job.leaseToken] : [this.phase],
        )
      ).rows[0];
      if (!j) return null;
      const r = (
        await c.query(
          "SELECT o.*,f.id fulfillment_id,f.owner_telegram_snapshot fulfillment_owner,s.id purchase_id,s.partner_ref,s.supplier_product_id,s.unit_price_snapshot_vnd FROM orders o JOIN fulfillments f ON f.order_id=o.id JOIN supplier_purchases s ON s.order_id=o.id WHERE o.id=$1 AND s.state='PURCHASED' AND s.mode=$2 FOR UPDATE OF o,f,s",
          [j.aggregate_id, this.options.mode],
        )
      ).rows[0];
      if (
        !r ||
        r.payment_state !== 'PAID' ||
        r.refund_state !== 'NONE' ||
        plannedDeliveryChannel(r.sales_channel) === 'UNKNOWN' ||
        !(
          this.options.mode === 'LIVE'
            ? ['NOT_READY', 'DELIVERY_FAILED', 'DELIVERING']
            : ['NOT_READY', 'DELIVERY_FAILED']
        ).includes(r.fulfillment_state) ||
        r.owner_telegram_snapshot !== r.fulfillment_owner ||
        (this.options.mode === 'TEST' && !this.options.testOwnerIds.includes(r.fulfillment_owner))
      ) {
        await c.query(
          "UPDATE worker_jobs SET state='FAILED',last_error_code='DELIVERY_INELIGIBLE',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1",
          [j.id],
        );
        await this.review(c, j.aggregate_id, r?.purchase_id ?? null, 'DELIVERY_INELIGIBLE');
        return null;
      }
      const part =
        this.options.mode === 'LIVE'
          ? (
              await c.query(
                "SELECT * FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND state='PENDING' ORDER BY part_no FOR UPDATE LIMIT 1",
                [r.fulfillment_id],
              )
            ).rows[0]
          : null;
      if (this.options.mode === 'LIVE' && !part)
        throw new FulfillmentError('NO_DELIVERY_PART_PENDING');
      const token = job?.leaseToken ?? randomUUID();
      const attempt = (
        await c.query(
          "INSERT INTO delivery_attempts(fulfillment_id,channel,attempt_no,outcome,delivery_part) VALUES($1,$2,$3,'STARTED',$4) RETURNING id",
          [
            r.fulfillment_id,
            this.deliveryChannel(r.sales_channel),
            j.attempts + (job ? 0 : 1),
            part?.part_no ?? null,
          ],
        )
      ).rows[0]!;
      if (!job)
        await c.query(
          "UPDATE worker_jobs SET state='RUNNING',locked_by=$4,lease_token=$2,lease_expires_at=now()+make_interval(secs=>$3),attempts=attempts+1 WHERE id=$1",
          [j.id, token, this.options.leaseSeconds ?? 60, 'P05_TEST_WORKER'],
        );
      await c.query("UPDATE orders SET fulfillment_state='DELIVERING' WHERE id=$1", [r.id]);
      await c.query("UPDATE fulfillments SET state='DELIVERING' WHERE id=$1", [r.fulfillment_id]);
      await this.audit(
        c,
        r.id,
        r.purchase_id,
        'DELIVERY_STARTED',
        r.fulfillment_state,
        'DELIVERING',
        null,
        undefined,
        attempt.id,
      );
      return {
        supplierId: r.supplier_id,
        jobId: j.id,
        token,
        orderId: r.id,
        purchaseId: r.purchase_id,
        attemptId: attempt.id,
        fulfillmentId: r.fulfillment_id,
        ...(part ? { partNo: Number(part.part_no) } : {}),
        ownerId: r.fulfillment_owner,
        publicCode: r.public_code,
        title: r.product_title_snapshot,
        channel: this.deliveryChannel(r.sales_channel),
        input: {
          productId: r.supplier_product_id,
          quantity: r.quantity,
          partnerRef: r.partner_ref,
          unitCostVnd: Number(r.unit_price_snapshot_vnd),
        },
      };
    });
  }
  private liveParts(order: Row, items: unknown, buildZip = true) {
    return order.delivery_format === 'ZIP_V1'
      ? planArtifactDelivery(order as DeliverySnapshot, items, buildZip)
      : planDeliveryParts(order.public_code, order.product_title_snapshot, items);
  }
  async processDelivery(claim: Claim) {
    await this.context();
    const delivery = await this.tx(async (c) => {
      await this.locked(c, claim);
      const r = (
        await c.query(
          'SELECT * FROM fulfillments WHERE id=$1 AND order_id=$2 AND owner_telegram_snapshot=$3',
          [claim.fulfillmentId, claim.orderId, claim.ownerId],
        )
      ).rows[0];
      if (!r) throw new FulfillmentError('ENTITLEMENT_NOT_FOUND');
      const key = this.options.keyring[r.key_version];
      if (!key) throw new FulfillmentError('ENCRYPTION_KEY_UNAVAILABLE');
      const items = JSON.parse(
        decryptUtf8(
          {
            ciphertext: r.ciphertext.toString('base64'),
            nonce: r.nonce.toString('base64'),
            authTag: r.auth_tag.toString('base64'),
            keyVersion: r.key_version,
          },
          key,
          `${claim.orderId}:${claim.ownerId}`,
        ),
      ) as unknown;
      const storedPart =
        this.options.mode === 'LIVE'
          ? (
              await c.query(
                'SELECT part_kind FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND part_no=$2',
                [claim.fulfillmentId, claim.partNo],
              )
            ).rows[0]
          : null;
      const part: DeliveryPart | undefined =
        this.options.mode === 'LIVE'
          ? this.liveParts(
              (await c.query('SELECT * FROM orders WHERE id=$1', [claim.orderId])).rows[0]!,
              items,
              storedPart?.part_kind === 'CREDENTIAL_ZIP_DOCUMENT',
            )[claim.partNo! - 1]
          : { text: formatDelivery(claim.publicCode, claim.title, items) };
      if (!part) throw new FulfillmentError('DELIVERY_PART_MISMATCH');
      if (this.options.mode === 'LIVE' && storedPart?.part_kind !== (part.kind ?? 'LEGACY'))
        throw new FulfillmentError('DELIVERY_PART_MISMATCH');
      if (
        this.options.mode === 'LIVE' &&
        (
          await c.query(
            "UPDATE fulfillment_delivery_parts SET state='SENDING',dispatch_started_at=now(),attempts=attempts+1 WHERE fulfillment_id=$1 AND part_no=$2 AND state='PENDING' RETURNING part_no",
            [claim.fulfillmentId, claim.partNo],
          )
        ).rowCount !== 1
      )
        throw new FulfillmentError('DELIVERY_ALREADY_DISPATCHED');
      if (
        (
          await c.query(
            "UPDATE delivery_attempts SET dispatch_started_at=now() WHERE id=$1 AND outcome='STARTED' AND dispatch_started_at IS NULL",
            [claim.attemptId],
          )
        ).rowCount !== 1
      )
        throw new FulfillmentError('DELIVERY_ALREADY_DISPATCHED');
      return part;
    });
    let response;
    if (claim.channel === 'WEBSITE') {
      // Website customers receive the encrypted artifact through the
      // authenticated download endpoint. There is no Telegram recipient or
      // external transport acknowledgement to wait for in this channel.
      response = {
        kind: 'SENT' as const,
        messageId: `WEB:${claim.fulfillmentId}:${claim.partNo ?? 1}`,
      };
    } else {
      try {
        response = await this.telegram.sendPrivate({
          ownerId: claim.ownerId,
          ...delivery,
          ...orderCopyPresentation(delivery.text, claim.publicCode, delivery.entities),
          dedupeMarker: `delivery:${claim.orderId}`,
          disableLinkPreviews: true,
        });
      } catch {
        response = { kind: 'UNCERTAIN' as const, reason: 'TRANSPORT_UNKNOWN' as const };
      }
    }
    const result = response;
    await this.tx(async (c) => {
      const j = await this.locked(c, claim);
      if (this.options.mode === 'LIVE')
        await c.query(
          "UPDATE fulfillment_delivery_parts SET state=$3,message_id=$4,last_error_code=$5 WHERE fulfillment_id=$1 AND part_no=$2 AND state='SENDING'",
          [
            claim.fulfillmentId,
            claim.partNo,
            result.kind === 'SENT'
              ? 'SENT'
              : result.kind === 'UNCERTAIN'
                ? 'SEND_UNKNOWN'
                : 'PENDING',
            result.kind === 'SENT' ? result.messageId : null,
            result.kind === 'SENT' ? null : result.reason,
          ],
        );
      const remaining =
        this.options.mode === 'LIVE' && result.kind === 'SENT'
          ? Number(
              (
                await c.query(
                  "SELECT count(*)::int n FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND state<>'SENT'",
                  [claim.fulfillmentId],
                )
              ).rows[0]!.n,
            )
          : 0;
      const next =
        result.kind === 'SENT'
          ? remaining
            ? 'DELIVERING'
            : 'DELIVERED'
          : result.kind === 'UNCERTAIN'
            ? 'DELIVERY_UNCERTAIN'
            : 'DELIVERY_FAILED';
      const reason = result.kind === 'SENT' ? null : result.reason;
      const retry =
        result.kind === 'NOT_SENT' &&
        result.reason === 'RATE_LIMITED' &&
        (this.options.mode === 'LIVE'
          ? Number(
              (
                await c.query(
                  'SELECT attempts FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND part_no=$2',
                  [claim.fulfillmentId, claim.partNo],
                )
              ).rows[0]!.attempts,
            )
          : j.attempts) < (this.options.maxDeliveryAttempts ?? 3) &&
        Number.isInteger(result.retryAfterSeconds) &&
        result.retryAfterSeconds! >= 1 &&
        result.retryAfterSeconds! <= 300;
      await c.query('UPDATE orders SET fulfillment_state=$2 WHERE id=$1', [claim.orderId, next]);
      await c.query('UPDATE fulfillments SET state=$2 WHERE id=$1', [
        claim.fulfillmentId,
        next === 'DELIVERY_UNCERTAIN' ? 'DELIVERY_FAILED' : next,
      ]);
      await c.query(
        'UPDATE delivery_attempts SET outcome=$2,error_code=$3,telegram_message_id=$4,delivery_part=$5 WHERE id=$1',
        [
          claim.attemptId,
          result.kind === 'SENT' ? 'SENT' : result.kind === 'UNCERTAIN' ? 'UNCERTAIN' : 'FAILED',
          reason,
          result.kind === 'SENT' ? result.messageId : null,
          claim.partNo ?? 1,
        ],
      );
      if (!retry && reason) await this.review(c, claim.orderId, claim.purchaseId, reason);
      await this.audit(
        c,
        claim.orderId,
        claim.purchaseId,
        'DELIVERY_RESULT',
        'DELIVERING',
        next,
        reason,
        result.kind === 'SENT' ? result.messageId : undefined,
        claim.attemptId,
      );
      await this.finishJob(
        c,
        claim,
        result.kind === 'SENT'
          ? remaining
            ? 'QUEUED'
            : 'SUCCEEDED'
          : retry
            ? 'QUEUED'
            : result.kind === 'UNCERTAIN'
              ? 'RECONCILING'
              : 'FAILED',
        reason,
        retry && result.kind === 'NOT_SENT'
          ? result.retryAfterSeconds! + Math.floor(Math.random() * 3)
          : undefined,
      );
    });
  }
  async deliveryTick() {
    await this.recover();
    const c = await this.claimDelivery();
    if (!c) return false;
    await this.withHeartbeat(c, () => this.processDelivery(c));
    return true;
  }

  /**
   * Read-only supplier-history reconciliation for an ambiguous POST. The
   * provider is queried with GET only; a confirmed matching record is escrowed
   * and then passed through the existing encrypted-evidence recovery path.
   */
  async reconcilePurchaseHistory(orderId: string, actor: string, dryRun = true) {
    await this.context();
    if (
      this.options.mode !== 'LIVE' ||
      !/^[a-f0-9-]{36}$/i.test(orderId) ||
      !actor ||
      actor.length > 200
    )
      throw new FulfillmentError('HISTORY_RECOVERY_INVALID');
    const row = (
      await this.pool.query(
        `SELECT j.id AS job_id,j.payload,s.id AS purchase_id,s.order_id,s.supplier_id,s.supplier_product_id,s.partner_ref,s.quantity,s.unit_price_snapshot_vnd,s.customer_owner_snapshot,s.state AS purchase_state,a.id AS attempt_id,a.dispatch_started_at,o.public_code,o.product_title_snapshot,o.owner_telegram_snapshot,o.payment_state,o.refund_state,c.telegram_user_id
         FROM worker_jobs j
         JOIN supplier_purchases s ON s.order_id=j.aggregate_id
         JOIN purchase_attempts a ON a.supplier_purchase_id=s.id AND a.outcome='UNKNOWN'
         JOIN orders o ON o.id=s.order_id
         JOIN customers c ON c.id=o.customer_id
         WHERE j.kind='PURCHASE' AND j.state='RECONCILING' AND j.payload->>'phase'=$1
           AND s.state='RECONCILING' AND s.mode='LIVE' AND o.payment_mode='LIVE'
           AND o.id=$2 AND j.attempts=1 AND s.attempt_count=1 AND a.attempt_no=1
           AND a.dispatch_started_at IS NOT NULL
           AND NOT EXISTS(SELECT 1 FROM purchase_attempts other WHERE other.supplier_purchase_id=s.id AND other.id<>a.id)
           AND NOT EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)
           AND NOT EXISTS(SELECT 1 FROM worker_jobs d WHERE d.aggregate_id=o.id AND d.kind='DELIVERY')
           AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations x WHERE x.order_id=o.id)
           AND o.purchase_state='RECONCILING' AND o.fulfillment_state='NOT_READY'
           AND o.payment_currency='VND' AND o.owner_telegram_snapshot=s.customer_owner_snapshot
           AND s.supplier_id=o.supplier_id AND s.supplier_product_id=o.supplier_product_snapshot
           AND s.quantity=o.quantity AND s.unit_price_snapshot_vnd=o.cost_price_snapshot_vnd
           AND s.product_title_snapshot=o.product_title_snapshot
           AND EXISTS(
             SELECT 1 FROM payment_intents i JOIN payments p ON p.id=i.payment_id AND p.order_id=i.order_id
             JOIN payment_event_inbox e ON e.event_key=p.provider_event_id
             JOIN payment_events audit ON audit.intent_id=i.id AND audit.event_key=e.event_key AND audit.kind='WEBHOOK_PAID'
               AND audit.reference_hash=encode(sha256(convert_to(p.provider_transaction_id,'UTF8')),'hex')
             WHERE i.order_id=o.id AND i.mode='LIVE' AND i.status='PAID' AND p.status='PAID'
               AND p.currency='VND' AND p.amount_vnd=o.total_snapshot_vnd
               AND e.source='WEBHOOK' AND e.signature_verified AND e.remote_status='PAID'
               AND e.result='PAID' AND e.processed_at IS NOT NULL AND e.mode='LIVE'
               AND e.currency='VND' AND e.amount=o.total_snapshot_vnd AND e.order_code=i.order_code
               AND e.link_id=p.payos_payment_link_id AND e.reference=p.provider_transaction_id
           )
         LIMIT 1`,
        [this.phase, orderId],
      )
    ).rows[0];
    if (!row) throw new FulfillmentError('HISTORY_RECOVERY_UNAVAILABLE');
    if (
      row.payment_state !== 'PAID' ||
      row.refund_state !== 'NONE' ||
      row.owner_telegram_snapshot !== row.customer_owner_snapshot ||
      row.owner_telegram_snapshot !== row.telegram_user_id
    )
      throw new FulfillmentError('HISTORY_RECOVERY_INELIGIBLE');
    const input: PurchaseInput = {
      productId: row.supplier_product_id,
      quantity: Number(row.quantity),
      partnerRef: row.partner_ref,
      unitCostVnd: Number(row.unit_price_snapshot_vnd),
    };
    const historical = await this.providerFor(row.supplier_id).findHistoricalPurchase(input);
    if (historical.kind === 'NOT_SUPPORTED')
      throw new FulfillmentError('HISTORY_LOOKUP_UNSUPPORTED', 409);
    if (historical.kind === 'NOT_FOUND') throw new FulfillmentError('HISTORY_NOT_FOUND', 409);
    if (historical.kind !== 'CONFIRMED')
      throw new FulfillmentError('HISTORY_NOT_CONFIRMED', 409);
    const parts = this.liveParts(row, historical.items, false);
    const summary = {
      ready: true,
      publicCode: row.public_code as string,
      quantity: historical.items.length,
      parts: parts.length,
      attachments: parts.filter((p) => p.document).length,
      supplierPosts: 0,
      reconciled: false,
      source: 'SUPPLIER_HISTORY' as const,
    };
    if (dryRun) return summary;
    await this.tx(async (c) => {
      const locked = (
        await c.query(
          `SELECT s.id purchase_id,a.id attempt_id,o.owner_telegram_snapshot
           FROM supplier_purchases s JOIN purchase_attempts a ON a.supplier_purchase_id=s.id AND a.outcome='UNKNOWN'
           JOIN orders o ON o.id=s.order_id
           WHERE s.order_id=$1 AND s.state='RECONCILING' AND o.purchase_state='RECONCILING'
           FOR UPDATE OF s,a,o`,
          [orderId],
        )
      ).rows[0];
      if (!locked || locked.owner_telegram_snapshot !== row.owner_telegram_snapshot)
        throw new FulfillmentError('HISTORY_RECOVERY_UNAVAILABLE');
      const sealed = encryptUtf8(
        JSON.stringify({
          kind: 'CONFIRMED',
          httpStatus: historical.httpStatus,
          supplierOrderCode: historical.supplierOrderCode,
          items: historical.items,
        }),
        this.options.keyring[this.options.currentKeyVersion]!,
        this.options.currentKeyVersion,
        `${orderId}:${row.owner_telegram_snapshot}`,
      );
      await c.query(
        `UPDATE purchase_attempts SET evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4,evidence_key_version=$5,http_status=$6,response_metadata=jsonb_build_object('evidenceFormat','CANONICAL_V1','source','SUPPLIER_HISTORY') WHERE id=$1 AND evidence_ciphertext IS NULL`,
        [
          locked.attempt_id,
          Buffer.from(sealed.ciphertext, 'base64'),
          Buffer.from(sealed.nonce, 'base64'),
          Buffer.from(sealed.authTag, 'base64'),
          sealed.keyVersion,
          historical.httpStatus,
        ],
      );
    });
    const recovered = await this.reconcilePurchaseEvidence(orderId, actor, false);
    return { ...recovered, source: 'SUPPLIER_HISTORY' as const };
  }

  /** Reconcile a bounded, encrypted supplier response without issuing another POST. */
  async reconcilePurchaseEvidence(orderId: string, actor: string, dryRun = true) {
    await this.context();
    if (
      this.options.mode !== 'LIVE' ||
      !/^[a-f0-9-]{36}$/i.test(orderId) ||
      !actor ||
      actor.length > 200
    )
      throw new FulfillmentError('EVIDENCE_RECOVERY_INVALID');
    return this.tx(async (c) => {
      const rows = (
        await c.query(
          `SELECT j.id AS job_id,j.payload,s.id AS purchase_id,s.order_id,s.supplier_id,s.supplier_product_id,s.partner_ref,s.quantity,s.unit_price_snapshot_vnd,s.customer_owner_snapshot,s.state AS purchase_state,s.mode,a.id AS attempt_id,a.http_status,a.response_metadata,a.evidence_ciphertext,a.evidence_nonce,a.evidence_auth_tag,a.evidence_key_version,o.public_code,o.product_title_snapshot,o.owner_telegram_snapshot,o.payment_state,o.refund_state,c.telegram_user_id
           FROM worker_jobs j
           JOIN supplier_purchases s ON s.order_id=j.aggregate_id
           JOIN purchase_attempts a ON a.supplier_purchase_id=s.id AND a.outcome='UNKNOWN'
           JOIN orders o ON o.id=s.order_id
           JOIN customers c ON c.id=o.customer_id
           WHERE j.kind='PURCHASE' AND j.state='RECONCILING' AND j.payload->>'phase'=$1
             AND s.state='RECONCILING' AND s.mode='LIVE' AND o.payment_mode='LIVE' AND a.evidence_ciphertext IS NOT NULL
             AND o.id=$2 AND j.attempts=1 AND s.attempt_count=1 AND a.attempt_no=1
             AND a.dispatch_started_at IS NOT NULL
             AND NOT EXISTS(SELECT 1 FROM purchase_attempts other WHERE other.supplier_purchase_id=s.id AND other.id<>a.id)
             AND NOT EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id)
             AND NOT EXISTS(SELECT 1 FROM worker_jobs d WHERE d.aggregate_id=o.id AND d.kind='DELIVERY')
             AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations x WHERE x.order_id=o.id)
             AND o.purchase_state='RECONCILING'
             AND o.fulfillment_state='NOT_READY' AND o.payment_currency='VND'
             AND s.supplier_id=o.supplier_id AND s.supplier_product_id=o.supplier_product_snapshot AND s.quantity=o.quantity
             AND s.unit_price_snapshot_vnd=o.cost_price_snapshot_vnd
             AND s.product_title_snapshot=o.product_title_snapshot
             AND EXISTS(
               SELECT 1 FROM payment_intents i JOIN payments p ON p.id=i.payment_id AND p.order_id=i.order_id
               JOIN payment_event_inbox e ON e.event_key=p.provider_event_id
               JOIN payment_events audit ON audit.intent_id=i.id AND audit.event_key=e.event_key AND audit.kind='WEBHOOK_PAID'
                 AND audit.reference_hash=encode(sha256(convert_to(p.provider_transaction_id,'UTF8')),'hex')
               WHERE i.order_id=o.id AND i.mode='LIVE' AND i.status='PAID' AND p.status='PAID'
                 AND p.currency='VND' AND p.amount_vnd=o.total_snapshot_vnd
                 AND e.source='WEBHOOK' AND e.signature_verified AND e.remote_status='PAID'
                 AND e.result='PAID' AND e.processed_at IS NOT NULL AND e.mode='LIVE'
                 AND e.currency='VND' AND e.amount=o.total_snapshot_vnd AND e.order_code=i.order_code
                 AND e.link_id=p.payos_payment_link_id AND e.reference=p.provider_transaction_id
             )
           FOR UPDATE OF j,s,a,o NOWAIT`,
          [this.phase, orderId],
        )
      ).rows;
      if (rows.length !== 1) throw new FulfillmentError('EVIDENCE_RECOVERY_UNAVAILABLE');
      for (const row of rows) {
        if (
          row.payment_state !== 'PAID' ||
          row.refund_state !== 'NONE' ||
          row.owner_telegram_snapshot !== row.customer_owner_snapshot ||
          row.owner_telegram_snapshot !== row.telegram_user_id ||
          !row.evidence_key_version ||
          !this.options.keyring[row.evidence_key_version]
        )
          throw new FulfillmentError('EVIDENCE_RECOVERY_INELIGIBLE');
        let body: unknown;
        try {
          const key = this.options.keyring[row.evidence_key_version];
          if (!key) throw new FulfillmentError('ENCRYPTION_KEY_UNAVAILABLE');
          body = JSON.parse(
            decryptUtf8(
              {
                ciphertext: row.evidence_ciphertext.toString('base64'),
                nonce: row.evidence_nonce.toString('base64'),
                authTag: row.evidence_auth_tag.toString('base64'),
                keyVersion: row.evidence_key_version,
              },
              key,
              `${row.order_id}:${row.owner_telegram_snapshot}`,
            ),
          );
        } catch {
          throw new FulfillmentError('EVIDENCE_RECOVERY_INVALID');
        }
        const input: PurchaseInput = {
          productId: row.supplier_product_id,
          quantity: Number(row.quantity),
          partnerRef: row.partner_ref,
          unitCostVnd: Number(row.unit_price_snapshot_vnd),
        };
        const result =
          // This marker is written by our escrow transaction, never supplied by
          // the provider body. Legacy canonical escrow has an internal packaging
          // rejection reason. Untrusted bodies cannot impersonate normalized evidence.
          row.response_metadata?.evidenceFormat === 'CANONICAL_V1' ||
          (row.response_metadata?.reason === 'DELIVERY_PACKAGING_INVALID' &&
            typeof body === 'object' &&
            body !== null &&
            (body as { kind?: unknown }).kind === 'CONFIRMED')
            ? normalizeCanonicalPurchase(input, body)
            : this.providerFor(row.supplier_id).normalizeEvidence?.(input, Number(row.http_status), body)
              ?? {kind: 'AMBIGUOUS' as const, httpStatus: null, reason: 'EVIDENCE_PARSER_UNSUPPORTED'};
        if (result.kind !== 'CONFIRMED' || result.httpStatus !== Number(row.http_status))
          throw new FulfillmentError('EVIDENCE_NOT_CONFIRMED');
        const parts = this.liveParts(
          (await c.query('SELECT * FROM orders WHERE id=$1', [row.order_id])).rows[0]!,
          result.items,
          false,
        );
        const fingerprints = this.entitlementFingerprints(result.items);
        if (
          (
            await c.query(
              'SELECT 1 FROM fulfillment_entitlement_claims WHERE fingerprint=ANY($1::text[]) LIMIT 1',
              [fingerprints],
            )
          ).rowCount
        )
          throw new FulfillmentError('DUPLICATE_ENTITLEMENT');
        const summary = {
          ready: true,
          publicCode: row.public_code as string,
          quantity: result.items.length,
          parts: parts.length,
          attachments: parts.filter((p) => p.document).length,
          supplierPosts: 0,
          reconciled: !dryRun,
        };
        if (dryRun) return summary;
        for (const fingerprint of fingerprints) {
          if (
            !(
              await c.query(
                'INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING order_id',
                [fingerprint, row.order_id],
              )
            ).rowCount
          )
            throw new FulfillmentError('DUPLICATE_ENTITLEMENT');
        }
        const sealed = encryptUtf8(
          JSON.stringify(result.items),
          this.options.keyring[this.options.currentKeyVersion]!,
          this.options.currentKeyVersion,
          `${row.order_id}:${row.owner_telegram_snapshot}`,
        );
        const fulfillment = (
          await c.query(
            'INSERT INTO fulfillments(order_id,ciphertext,nonce,auth_tag,key_version,owner_telegram_snapshot,supplier_order_code_private) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
            [
              row.order_id,
              Buffer.from(sealed.ciphertext, 'base64'),
              Buffer.from(sealed.nonce, 'base64'),
              Buffer.from(sealed.authTag, 'base64'),
              sealed.keyVersion,
              row.owner_telegram_snapshot,
              result.supplierOrderCode,
            ],
          )
        ).rows[0]!;
        for (let index = 0; index < parts.length; index++)
          await c.query(
            'INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,part_kind) VALUES($1,$2,$3)',
            [fulfillment.id, index + 1, parts[index]!.kind ?? 'LEGACY'],
          );
        await c.query(
          "INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES('DELIVERY',$1,$2,jsonb_build_object('phase',$3::text)) ON CONFLICT DO NOTHING",
          [row.order_id, `delivery:${row.order_id}`, this.phase],
        );
        await c.query(
          "UPDATE supplier_purchases SET state='PURCHASED',supplier_order_code=$2,last_error_code=NULL,finished_at=now(),lease_token=NULL,lease_expires_at=NULL WHERE id=$1",
          [row.purchase_id, result.supplierOrderCode],
        );
        await c.query("UPDATE orders SET purchase_state='PURCHASED' WHERE id=$1", [row.order_id]);
        await c.query(
          "UPDATE purchase_attempts SET outcome='COMPLETED',normalized_outcome='CONFIRMED',supplier_order_code=$2,finished_at=now(),response_metadata='{}'::jsonb WHERE id=$1",
          [row.attempt_id, result.supplierOrderCode],
        );
        await c.query(
          "UPDATE worker_jobs SET state='SUCCEEDED',last_error_code=NULL,locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,next_run_at=now() WHERE id=$1",
          [row.job_id],
        );
        await c.query(
          "UPDATE reconciliation_cases SET status='RESOLVED',updated_at=now(),action_audit=jsonb_build_object('action','RECONCILED_ENCRYPTED_EVIDENCE','actor',$2::text) WHERE order_id=$1",
          [row.order_id, actor],
        );
        await c.query(
          "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('FULFILLMENT_RECONCILE_EVIDENCE','order',$1,jsonb_build_object('actor',$2::text))",
          [row.order_id, actor],
        );
        await this.audit(
          c,
          row.order_id,
          row.purchase_id,
          'PURCHASE_RECONCILED',
          'RECONCILING',
          'PURCHASED',
        );
        return summary;
      }
      throw new FulfillmentError('EVIDENCE_RECOVERY_UNAVAILABLE');
    });
  }
  private async withHeartbeat<T>(claim: Claim, work: () => Promise<T>) {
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
  async recover() {
    await this.context();
    return this.tx(async (c) => {
      const rows = (
        await c.query(
          "SELECT * FROM worker_jobs WHERE payload->>'phase'=$1 AND state='RUNNING' AND lease_expires_at<=now() FOR UPDATE SKIP LOCKED LIMIT 100",
          [this.phase],
        )
      ).rows;
      for (const j of rows) {
        const p = (
          await c.query('SELECT * FROM supplier_purchases WHERE order_id=$1 FOR UPDATE', [
            j.aggregate_id,
          ])
        ).rows[0];
        if (!p) {
          if (this.options.mode === 'LIVE') {
            await c.query(
              "UPDATE worker_jobs SET state='RECONCILING',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code='PURCHASE_CLAIM_LOST' WHERE id=$1",
              [j.id],
            );
            await this.review(c, j.aggregate_id, null, 'PURCHASE_CLAIM_LOST');
            await this.audit(
              c,
              j.aggregate_id,
              null,
              'LEASE_RECOVERY',
              null,
              'RECONCILING',
              'PURCHASE_CLAIM_LOST',
            );
          }
          continue;
        }
        const purchase = j.kind === 'PURCHASE',
          reason = purchase ? 'PURCHASE_LEASE_LOST' : 'DELIVERY_SEND_UNCERTAIN';
        if (purchase) {
          await c.query(
            "UPDATE supplier_purchases SET state='RECONCILING',last_error_code=$2,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND state='PURCHASING'",
            [p.id, reason],
          );
          await c.query(
            "UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1 AND purchase_state='PURCHASING'",
            [j.aggregate_id],
          );
          await c.query(
            "UPDATE purchase_attempts SET outcome='UNKNOWN',normalized_outcome='AMBIGUOUS',finished_at=now() WHERE supplier_purchase_id=$1 AND outcome='STARTED'",
            [p.id],
          );
        } else {
          if (this.options.mode === 'LIVE')
            await c.query(
              "UPDATE fulfillment_delivery_parts SET state='SEND_UNKNOWN',last_error_code=$2 WHERE fulfillment_id IN (SELECT id FROM fulfillments WHERE order_id=$1) AND state='SENDING'",
              [j.aggregate_id, reason],
            );
          await c.query(
            "UPDATE orders SET fulfillment_state='DELIVERY_UNCERTAIN' WHERE id=$1 AND fulfillment_state='DELIVERING'",
            [j.aggregate_id],
          );
          await c.query(
            "UPDATE fulfillments SET state='DELIVERY_FAILED' WHERE order_id=$1 AND state='DELIVERING'",
            [j.aggregate_id],
          );
          await c.query(
            "UPDATE delivery_attempts SET outcome='UNCERTAIN',error_code=$2 WHERE fulfillment_id IN (SELECT id FROM fulfillments WHERE order_id=$1) AND outcome='STARTED'",
            [j.aggregate_id, reason],
          );
        }
        await c.query(
          "UPDATE worker_jobs SET state='RECONCILING',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,last_error_code=$2 WHERE id=$1",
          [j.id, reason],
        );
        await this.review(c, j.aggregate_id, p.id, reason);
        await this.audit(
          c,
          j.aggregate_id,
          p.id,
          'LEASE_RECOVERY',
          purchase ? 'PURCHASING' : 'DELIVERING',
          purchase ? 'RECONCILING' : 'DELIVERY_UNCERTAIN',
          reason,
        );
      }
      return rows.length;
    });
  }
}

/** Legacy TEST facade cannot be used to activate the production orchestrator. */
export class TestFulfillmentEngine extends FulfillmentEngine {
  constructor(
    pool: Pool,
    provider: PartnerPurchaseProvider,
    telegram: PrivateDeliveryTransport,
    options: TestFulfillmentOptions,
  ) {
    if (options.mode !== 'TEST') throw new FulfillmentError('P05_TEST_REQUIRED');
    super(pool, provider, telegram, options);
  }
}
