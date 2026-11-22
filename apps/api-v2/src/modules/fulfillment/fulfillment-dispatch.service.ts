import { createHmac, randomUUID } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import type { EncryptedValue } from '@sumistore/security';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { FulfillmentV2Error, PaymentV2Error } from '../../common/filters/http-errors.js';
import { FulfillmentInboxService } from './fulfillment-inbox.service.js';
import { digest, FulfillmentEvidenceVerifier } from './fulfillment-verifier.js';
import {
  NativeSupplierProviderRegistry,
  type NativePurchaseRequest,
  type NativePurchaseResult,
} from './supplier-providers.js';
import { audit, bindingSchema, gate, outbox } from './fulfillment.model.js';
import { refundBlocksFulfillment, requirePaid } from './fulfillment-eligibility.js';
import { assertFunding, releaseUndispatchedFunding } from './supplier-funding.js';
import { requireLiveSupplier } from './live-supplier-approval.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { readPurchaseInputs, validateCheckoutPurchaseInputs } from '../checkout/checkout-purchase-inputs.js';

type ClaimedPurchase = {
  id: string;
  payment_id: string;
  customer_id: string;
  checkout_intent_id: string;
  supplier_id: string;
  operation_key: string;
  quantity: number;
  unit_cost_vnd: string;
  source_snapshot: Record<string, unknown>;
  dispatch_token: string;
};
type PurchaseCandidate = ClaimedPurchase & { payment_created_at: Date };
type PreparedPurchase = ClaimedPurchase & { request: NativePurchaseRequest };
type ClaimedPoll = Omit<ClaimedPurchase, 'payment_id'> & {
  poll_attempts: number;
  provider_reference_hash: string | null;
  provider_reference_sealed: EncryptedValue | null;
};

@Injectable()
export class FulfillmentDispatchService {
  constructor(
    @Inject(FulfillmentWriteDatabaseService)
    private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(FulfillmentInboxService) private readonly inbox: FulfillmentInboxService,
    @Inject(FulfillmentEvidenceVerifier) private readonly verifier: FulfillmentEvidenceVerifier,
    @Inject(NativeSupplierProviderRegistry)
    private readonly providers: NativeSupplierProviderRegistry,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  async dispatch(assertLease: (db: ReadExecutor) => Promise<void>, limit = 10) {
    if (!this.config.API_V2_FULFILLMENT_ENABLED)
      return { claimed: 0, processed: 0, polled: 0, blocked: true };
    await this.inbox.drain();
    const enabled = this.config.API_V2_FULFILLMENT_SANDBOX_ENABLED || this.config.API_V2_FULFILLMENT_LIVE_ENABLED;
    if (enabled || this.config.API_V2_SUPPLIER_LOOKUP_ENABLED)
      await this.recoverInterrupted();
    const polled = await this.pollPending();
    if (!enabled)
      return { claimed: 0, processed: 0, polled, blocked: true };
    let claimed = 0;
    let processed = 0;
    for (let index = 0; index < Math.min(limit, 20); index++) {
      const purchase = await this.claim(assertLease);
      if (!purchase) break;
      if (purchase === 'REVIEW') continue;
      claimed++;
      await this.dispatchClaim(purchase);
      processed++;
    }
    return { claimed, processed, polled, blocked: false };
  }

  private claim(assertLease: (db: ReadExecutor) => Promise<void>): Promise<PreparedPurchase | 'REVIEW' | null> {
    const mode = this.config.API_V2_FULFILLMENT_LIVE_ENABLED ? 'LIVE' : 'TEST';
    return this.writer.transaction(async (db) => {
      if (mode === 'LIVE') await assertLease(db);
      await gate(db);
      const row = (
        await db.query<PurchaseCandidate>(
          `SELECT p.id,p.payment_id,p.customer_id,p.checkout_intent_id,p.supplier_id,p.operation_key,p.quantity,p.unit_cost_vnd,p.source_snapshot,
                gen_random_uuid() AS dispatch_token,v.created_at AS payment_created_at
         FROM api_v2_supplier_purchases p JOIN api_v2_payments v ON v.id=p.payment_id
         WHERE p.state='READY'
           AND NOT p.needs_review AND p.dispatch_token IS NULL AND v.mode=$2
           AND p.supplier_id=ANY($1::text[])
           AND NOT EXISTS(SELECT 1 FROM api_v2_refund_requests r WHERE r.payment_id=p.payment_id
             AND r.status IN ('PENDING_CONFIRMATION','REFUNDED'))
           AND EXISTS(SELECT 1 FROM api_v2_fulfillment_supplier_control sc
             WHERE sc.supplier_id=p.supplier_id AND sc.enabled AND sc.approval_reference IS NOT NULL)
           AND EXISTS (SELECT 1 FROM api_v2_fulfillment_outbox o WHERE o.purchase_id=p.id AND o.kind='DISPATCH')
         ORDER BY p.created_at,p.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED`,
          [this.providers.ids(), mode],
        )
      ).rows[0];
      if (!row) return null;
      await gate(db, row.supplier_id);
      let fingerprint: string | null = null;
      let request: NativePurchaseRequest;
      try {
        await requirePaid(db, row.payment_id, row.customer_id);
        if (mode === 'LIVE') {
          fingerprint = await requireLiveSupplier(db, this.config, row.supplier_id, row.payment_created_at);
          await assertFunding(db, row.supplier_id, Number(row.unit_cost_vnd) * row.quantity, {
            maxAgeSeconds: this.config.API_V2_STOCK_MAX_AGE_SECONDS,
            bufferVnd: this.config.API_V2_FUNDING_BUFFER_VND,
            credentialFingerprint: fingerprint,
          }, row.id);
        }
        if (await refundBlocksFulfillment(db, row.payment_id)) return null;
        request = await this.purchaseRequest(db, row);
      } catch (error) {
        // The balance job refreshes temporary wallet failures. Keep the reservation and POST fence untouched.
        if (error instanceof FulfillmentV2Error && error.safeCode === 'SUPPLIER_FUNDING_UNAVAILABLE')
          return null;
        const inputInvalid = error instanceof HttpException && error.getStatus() === 422;
        if (!inputInvalid && !(error instanceof FulfillmentV2Error || error instanceof PaymentV2Error)) throw error;
        await db.query(
          `UPDATE api_v2_supplier_purchases SET state='REVIEW',needs_review=true,updated_at=now() WHERE id=$1`,
          [row.id],
        );
        await releaseUndispatchedFunding(db, row.id);
        const supplierUnavailable = error instanceof FulfillmentV2Error &&
          error.safeCode === 'SUPPLIER_CAPABILITY_UNAVAILABLE';
        const review = inputInvalid ? 'INPUT' : supplierUnavailable ? 'SUPPLIER' : 'PAYMENT';
        await audit(db, row.id, `API_V2_DISPATCH_${review}_REVIEW`);
        await outbox(db, row.id, 'RECONCILE_REQUIRED', `dispatch-${review.toLowerCase()}-review`);
        return 'REVIEW';
      }
      const updated = (
        await db.query<ClaimedPurchase>(
          `UPDATE api_v2_supplier_purchases
         SET state='DISPATCHING',dispatch_token=$2,dispatched_at=now(),updated_at=now()
         WHERE id=$1 AND state='READY'
         RETURNING id,payment_id,customer_id,checkout_intent_id,supplier_id,operation_key,quantity,unit_cost_vnd,source_snapshot,dispatch_token`,
          [row.id, row.dispatch_token],
        )
      ).rows[0];
      if (!updated) throw new FulfillmentV2Error('PURCHASE_RETRY_REQUIRED');
      const fence = await db.query(
        `INSERT INTO api_v2_purchase_dispatch_fences(purchase_id,dispatch_token,mode,credential_fingerprint)
         VALUES($1,$2,$3,$4) ON CONFLICT(purchase_id) DO NOTHING RETURNING dispatch_token`,
        [updated.id, updated.dispatch_token, mode, fingerprint],
      );
      if (!fence.rows.length) throw new FulfillmentV2Error('PURCHASE_RETRY_REQUIRED');
      await audit(db, updated.id, 'API_V2_PURCHASE_DISPATCHED', null, mode === 'LIVE');
      return { ...updated, request };
    });
  }

  private async dispatchClaim(purchase: PreparedPurchase) {
    let result: NativePurchaseResult;
    try {
      result = await this.providers.require(purchase.supplier_id).purchase(purchase.request);
    } catch (error) {
      result = {
        result: 'UNKNOWN',
        reason: error instanceof Error ? error.name : 'PROVIDER_UNAVAILABLE',
      };
    }
    await this.submitEvidence(purchase, result);
  }

  private async purchaseRequest(db: ReadExecutor, purchase: Omit<ClaimedPurchase, 'payment_id'>): Promise<NativePurchaseRequest> {
    const snapshot = bindingSchema.parse(purchase.source_snapshot);
    if (snapshot.supplierId !== purchase.supplier_id || snapshot.costPriceVnd !== Number(purchase.unit_cost_vnd))
      throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    return {
      supplierId: purchase.supplier_id,
      externalProductId: snapshot.externalProductId,
      quantity: purchase.quantity,
      unitCostVnd: Number(purchase.unit_cost_vnd),
      operationKey: purchase.operation_key,
      productType: snapshot.productType,
      purchaseInputs: validateCheckoutPurchaseInputs(this.config, snapshot, purchase.quantity,
        await readPurchaseInputs(db, this.config, purchase.checkout_intent_id, purchase.customer_id)),
      purchaseRequirements: snapshot.purchaseRequirements,
    };
  }

  private async submitEvidence(
    purchase: Omit<ClaimedPurchase, 'payment_id' | 'customer_id'>,
    value: NativePurchaseResult,
    pollAttempt?: number,
  ) {
    const event = {
      eventId: randomUUID(),
      operationKey: purchase.operation_key,
      supplierId: purchase.supplier_id,
      dispatchToken: purchase.dispatch_token,
      result: value.result,
      ...('providerReference' in value && value.providerReference ? { providerReference: value.providerReference } : {}),
      quantity: purchase.quantity,
      unitCostVnd: Number(purchase.unit_cost_vnd),
      currency: 'VND' as const,
      ...(value.result === 'CONFIRMED' ? { deliveryItems: value.deliveryItems } : {}),
    };
    const raw = Buffer.from(JSON.stringify(event));
    const timestamp = String(Math.floor(Date.now() / 1000));
    if (!this.config.API_V2_FULFILLMENT_EVIDENCE_SECRET)
      throw new FulfillmentV2Error('FULFILLMENT_DISABLED');
    const signature = createHmac('sha256', this.config.API_V2_FULFILLMENT_EVIDENCE_SECRET)
      .update('phostore:v2:fulfillment-evidence:v1\n' + timestamp + '\n')
      .update(raw)
      .digest('hex');
    await this.inbox.ingest(raw, signature, timestamp, pollAttempt);
  }

  private async pollPending() {
    if (!this.config.API_V2_SUPPLIER_LOOKUP_ENABLED) return 0;
    await this.expirePolls();
    let polled = 0;
    for (; polled < 5; polled++) {
      const row = await this.writer.transaction(async (db) => {
        await gate(db);
        return (await db.query<ClaimedPoll>(
          `WITH picked AS (
             SELECT p.id FROM api_v2_supplier_purchases p
             WHERE p.state='PENDING' AND p.poll_enabled AND NOT p.needs_review
               AND p.poll_attempts<20 AND p.poll_after<=clock_timestamp()
               AND p.supplier_id=ANY($1::text[])
               AND EXISTS (SELECT 1 FROM api_v2_fulfillment_supplier_control s
                 WHERE s.supplier_id=p.supplier_id AND s.enabled AND s.approval_reference IS NOT NULL)
               AND NOT EXISTS (SELECT 1 FROM api_v2_fulfillment_inbox e
                 WHERE e.purchase_id=p.id AND e.processed_at IS NULL)
             ORDER BY p.poll_after,p.id LIMIT 1 FOR UPDATE SKIP LOCKED
           )
           UPDATE api_v2_supplier_purchases p SET poll_attempts=p.poll_attempts+1,
             poll_after=clock_timestamp()+make_interval(secs=>LEAST(300,30*power(2,LEAST(p.poll_attempts,4)))::integer),
             updated_at=now()
           FROM picked WHERE p.id=picked.id
           RETURNING p.id,p.customer_id,p.checkout_intent_id,p.supplier_id,p.operation_key,p.quantity,p.unit_cost_vnd,p.source_snapshot,
             p.dispatch_token,p.poll_attempts,p.provider_reference_hash,
             (SELECT e.provider_reference_sealed FROM api_v2_fulfillment_inbox e
               WHERE e.purchase_id=p.id AND e.result='PENDING' AND e.outcome='PENDING'
                 AND e.provider_reference_hash=p.provider_reference_hash AND e.provider_reference_sealed IS NOT NULL
               ORDER BY e.received_at,e.event_key LIMIT 1) AS provider_reference_sealed`,
          [this.providers.lookupIds()],
        )).rows[0];
      });
      if (!row) break;
      await this.pollClaim(row);
    }
    return polled;
  }

  private async pollClaim(row: ClaimedPoll) {
    let request: NativePurchaseRequest;
    let reference: string | null;
    try {
      request = await this.writer.transaction((db) => this.purchaseRequest(db, row));
      reference = row.provider_reference_sealed
        ? this.verifier.openReference(row.provider_reference_sealed, row)
        : null;
    } catch {
      return this.submitEvidence(row, { result: 'UNKNOWN', reason: 'SNAPSHOT_UNREADABLE' }, row.poll_attempts);
    }
    if (row.supplier_id === 'vuavia' &&
        (!reference || digest(JSON.stringify([row.supplier_id, reference])) !== row.provider_reference_hash))
      return this.submitEvidence(row, { result: 'UNKNOWN', reason: 'EVIDENCE_OWNERSHIP_UNPROVEN' }, row.poll_attempts);
    const result = await this.providers.lookup(request, reference).catch(() => null);
    if (!result || result.result === 'PENDING' || result.result === 'NOT_FOUND') return;
    // A terminal or ambiguous GET is already provider evidence. Retrying it
    // only delays review and diverges from the V1 poller's stop branch.
    await this.submitEvidence(row, result, row.poll_attempts);
  }

  private expirePolls() {
    return this.writer.transaction(async (db) => {
      await gate(db);
      const rows = (await db.query<{ id: string }>(
        `WITH picked AS (
           SELECT p.id FROM api_v2_supplier_purchases p
           WHERE p.state='PENDING' AND p.poll_enabled AND p.poll_attempts=20
             AND p.poll_after<=clock_timestamp()
             AND NOT EXISTS (SELECT 1 FROM api_v2_fulfillment_inbox e
               WHERE e.purchase_id=p.id AND e.processed_at IS NULL)
           ORDER BY p.poll_after,p.id LIMIT 20 FOR UPDATE SKIP LOCKED
         )
         UPDATE api_v2_supplier_purchases p SET state='REVIEW',needs_review=true,poll_enabled=false,updated_at=now()
         FROM picked WHERE p.id=picked.id RETURNING p.id`,
      )).rows;
      for (const row of rows) {
        await audit(db, row.id, 'API_V2_SUPPLIER_POLL_EXHAUSTED');
        await outbox(db, row.id, 'RECONCILE_REQUIRED', 'supplier-poll-exhausted');
      }
    });
  }

  private recoverInterrupted() {
    return this.writer.transaction(async (db) => {
      await gate(db);
      const interrupted = (await db.query<{ id: string; state: string }>(
        `WITH overdue AS (
           SELECT p.id FROM api_v2_supplier_purchases p
           WHERE p.state='DISPATCHING' AND p.dispatched_at<=clock_timestamp()-interval '2 minutes'
             AND NOT EXISTS(SELECT 1 FROM api_v2_fulfillment_inbox e WHERE e.purchase_id=p.id)
             AND EXISTS(SELECT 1 FROM api_v2_fulfillment_supplier_control s
               WHERE s.supplier_id=p.supplier_id AND s.enabled AND s.approval_reference IS NOT NULL)
             AND EXISTS(SELECT 1 FROM api_v2_purchase_dispatch_fences f
               WHERE f.purchase_id=p.id AND f.dispatch_token=p.dispatch_token)
           ORDER BY p.dispatched_at,p.id LIMIT 20 FOR UPDATE OF p SKIP LOCKED
         )
         UPDATE api_v2_supplier_purchases p
         SET state=CASE WHEN p.supplier_id='sumistore' AND $1::boolean THEN 'PENDING' ELSE 'REVIEW' END,
             needs_review=NOT (p.supplier_id='sumistore' AND $1::boolean),
             poll_enabled=(p.supplier_id='sumistore' AND $1::boolean),updated_at=now()
         FROM overdue WHERE p.id=overdue.id RETURNING p.id,p.state`,
        [this.providers.lookupIds().includes('sumistore')],
      )).rows;
      for (const row of interrupted) {
        if (row.state === 'REVIEW') await outbox(db, row.id, 'RECONCILE_REQUIRED', 'dispatch-interrupted');
        await audit(db, row.id, 'API_V2_DISPATCH_INTERRUPTED');
      }
    });
  }
}
