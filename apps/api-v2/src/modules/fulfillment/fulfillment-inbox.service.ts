import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { EncryptedValue } from '@sumistore/security';
import { planArtifactDelivery, type DeliverySnapshot } from '@sumistore/fulfillment';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { parse } from '../checkout/checkout.model.js';
import {
  FulfillmentEvidenceVerifier,
  entitlementFingerprints,
  lockEntitlements,
  digest,
  openDelivery,
  type VerifiedEvidence,
} from './fulfillment-verifier.js';
import { audit, outbox, empty, gate, type PurchaseRow } from './fulfillment.model.js';
import { refundBlocksFulfillment, requirePaid } from './fulfillment-eligibility.js';
import { FulfillmentCapabilities } from './fulfillment-registry.js';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { settleFunding } from './supplier-funding.js';
type InboxRow = {
  event_key: string;
  purchase_id: string;
  supplier_id: string;
  dispatch_token: string;
  result: string;
  quantity: number | null;
  unit_cost_vnd: string | null;
  currency: string | null;
  provider_reference_hash: string | null;
  provider_reference_sealed: EncryptedValue | null;
  delivery_hash: string | null;
  delivery_count: number | null;
  ciphertext: Buffer | null;
  nonce: Buffer | null;
  auth_tag: Buffer | null;
  key_version: string | null;
  processed_at: Date | null;
};

@Injectable()
export class FulfillmentInboxService {
  constructor(
    @Inject(FulfillmentWriteDatabaseService)
    private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(FulfillmentEvidenceVerifier) private readonly verifier: FulfillmentEvidenceVerifier,
    @Inject(FulfillmentCapabilities) private readonly capabilities: FulfillmentCapabilities,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  async ingest(
    raw: Buffer | undefined,
    signature: string | undefined,
    timestamp: string | undefined,
    pollAttempt?: number,
  ) {
    const e = this.verifier.verify(raw, signature, timestamp);
    this.capabilities.require(e.supplierId);
    if (!(await this.persist(e, pollAttempt))) return { accepted: true };
    await this.writer.transaction(async (db) => {
      await gate(db, e.supplierId);
      await this.process(db, e.eventHash);
    });
    return { accepted: true };
  }
  private persist(e: VerifiedEvidence, pollAttempt?: number) {
    return this.writer.transaction(async (db) => {
      await gate(db, e.supplierId);
      const p = (
        await db.query<PurchaseRow>(
          'SELECT * FROM api_v2_supplier_purchases WHERE operation_key=$1 FOR SHARE',
          [e.operationKey],
        )
      ).rows[0];
      if (
        !p ||
        p.supplier_id !== e.supplierId ||
        !p.dispatch_token ||
        p.dispatch_token !== e.dispatchToken ||
        !(
          await db.query(
            'SELECT 1 FROM api_v2_purchase_dispatch_fences WHERE purchase_id=$1 AND dispatch_token=$2',
            [p.id, e.dispatchToken],
          )
        ).rows.length
      )
        throw new FulfillmentV2Error('EVIDENCE_OWNERSHIP_UNPROVEN');
      if (pollAttempt !== undefined && (p.state !== 'PENDING' || !p.poll_enabled || p.poll_attempts !== pollAttempt))
        return false;
      const delivery = e.deliveryItems ? this.verifier.seal(e.deliveryItems, p) : null;
      const reference = e.result === 'PENDING' && e.supplierId === 'vuavia' && e.providerReference
        ? this.verifier.sealReference(e.providerReference, p)
        : null;
      const inserted = await db.query(
        `INSERT INTO api_v2_fulfillment_inbox(event_key,payload_hash,raw_body_hash,purchase_id,supplier_id,dispatch_token,
        result,quantity,unit_cost_vnd,currency,provider_reference_hash,provider_reference_sealed,delivery_hash,delivery_count,ciphertext,nonce,auth_tag,key_version)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT(event_key) DO NOTHING RETURNING event_key`,
        [
          e.eventHash,
          e.payloadHash,
          e.rawHash,
          p.id,
          e.supplierId,
          e.dispatchToken,
          e.result,
          e.quantity ?? null,
          e.unitCostVnd ?? null,
          e.currency ?? null,
          e.providerReference ? digest(JSON.stringify([e.supplierId, e.providerReference])) : null,
          reference,
          delivery?.hash ?? null,
          delivery?.count ?? null,
          delivery?.ciphertext ?? null,
          delivery?.nonce ?? null,
          delivery?.authTag ?? null,
          delivery?.keyVersion ?? null,
        ],
      );
      if (!inserted.rows.length) {
        const existing = (
          await db.query<{ payload_hash: string }>(
            'SELECT payload_hash FROM api_v2_fulfillment_inbox WHERE event_key=$1',
            [e.eventHash],
          )
        ).rows[0];
        if (existing?.payload_hash !== e.payloadHash)
          throw new FulfillmentV2Error('EVIDENCE_CONFLICT');
      }
      return true;
    });
  }

  drain() {
    return this.writer.transaction(async (db) => {
      await gate(db);
      const events = (await db.query<{ event_key: string }>(
        `SELECT e.event_key FROM api_v2_fulfillment_inbox e
         JOIN api_v2_fulfillment_supplier_control s ON s.supplier_id=e.supplier_id
         WHERE e.processed_at IS NULL AND s.enabled AND s.approval_reference IS NOT NULL
         ORDER BY e.received_at,e.event_key LIMIT 20 FOR UPDATE OF e SKIP LOCKED`,
      )).rows;
      for (const event of events) await this.process(db, event.event_key);
    });
  }
  private async process(db: ReadExecutor, eventKey: string) {
    const e = (
      await db.query<InboxRow>(
        'SELECT * FROM api_v2_fulfillment_inbox WHERE event_key=$1 FOR UPDATE',
        [eventKey],
      )
    ).rows[0];
    if (!e || e.processed_at) return;
    const p = (
      await db.query<PurchaseRow>(
        'SELECT * FROM api_v2_supplier_purchases WHERE id=$1 FOR UPDATE',
        [e.purchase_id],
      )
    ).rows[0]!;
    let reason: string | null = null;
    // A later payment review fences confirmations while retaining signed supplier evidence.
    try {
      await requirePaid(db, p.payment_id, p.customer_id);
      if (await refundBlocksFulfillment(db, p.payment_id)) reason = 'PAYMENT_REVIEW';
    } catch (error) {
      if (error instanceof FulfillmentV2Error && error.safeCode === 'PURCHASE_REVIEW_REQUIRED')
        reason = 'PAYMENT_REVIEW';
      else throw error;
    }
    if (p.supplier_id !== e.supplier_id || p.dispatch_token !== e.dispatch_token)
      throw new FulfillmentV2Error('EVIDENCE_OWNERSHIP_UNPROVEN');
    const historyRecovery = e.result === 'UNKNOWN' && p.supplier_id === 'sumistore' && p.state === 'DISPATCHING';
    if (e.result === 'UNKNOWN' && !historyRecovery) reason ??= 'UNKNOWN_OUTCOME';
    if (e.result === 'CONFIRMED' || e.result === 'PENDING') {
      if (
        (e.quantity !== null && e.quantity !== p.quantity) ||
        (e.unit_cost_vnd !== null && Number(e.unit_cost_vnd) !== Number(p.unit_cost_vnd)) ||
        (e.currency !== null && e.currency !== 'VND') ||
        (e.result === 'CONFIRMED' && (
          e.quantity === null || e.unit_cost_vnd === null || e.currency === null || !e.provider_reference_hash
        ))
      )
        reason ??= 'TERMS_MISMATCH';
      if (
        e.result === 'CONFIRMED' && (!e.ciphertext ||
        !e.nonce ||
        !e.auth_tag ||
        !e.key_version ||
        !e.delivery_hash ||
        e.delivery_count !== p.quantity)
      )
        reason ??= 'INVALID_DELIVERY';
      if (e.provider_reference_hash) {
        if (p.provider_reference_hash && p.provider_reference_hash !== e.provider_reference_hash)
          reason ??= 'CONFLICTING_RESULT';
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
          'v2-supplier-receipt:' + e.provider_reference_hash,
        ]);
        const other = (
          await db.query(
            'SELECT 1 FROM api_v2_supplier_purchases WHERE supplier_id=$1 AND provider_reference_hash=$2 AND id<>$3',
            [p.supplier_id, e.provider_reference_hash, p.id],
          )
        ).rows[0];
        if (other) reason ??= 'REFERENCE_REUSED';
      }
    }
    let outcome: string = historyRecovery ? 'PENDING' : e.result;
    const pollSupported = p.supplier_id === 'sumistore' ||
      (p.supplier_id === 'vuavia' && !!e.provider_reference_sealed);
    if (outcome === 'PENDING' && !pollSupported) {
      reason ??= 'UNKNOWN_OUTCOME';
      outcome = 'REVIEW';
    }
    if (p.state === 'CONFIRMED') {
      const delivered = (
        await db.query<{ delivery_hash: string }>(
          'SELECT delivery_hash FROM api_v2_delivery_records WHERE purchase_id=$1',
          [p.id],
        )
      ).rows[0];
      if (
        e.result === 'CONFIRMED' &&
        e.provider_reference_hash === p.provider_reference_hash &&
        e.delivery_hash === delivered?.delivery_hash &&
        !reason
      )
        outcome = 'DUPLICATE';
      else reason ??= 'CONFLICTING_RESULT';
    } else if (['FAILED', 'REVIEW', 'READY'].includes(p.state)) reason ??= 'CONFLICTING_RESULT';
    if (!reason && outcome === 'CONFIRMED')
      reason = await this.claimEntitlements(db, p, e);
    if (reason) {
      outcome = 'REVIEW';
      await db.query(
        `UPDATE api_v2_supplier_purchases SET state=CASE WHEN state='CONFIRMED' THEN state ELSE 'REVIEW' END,
        needs_review=true,poll_enabled=false,updated_at=now() WHERE id=$1`,
        [p.id],
      );
      await db.query(
        'INSERT INTO api_v2_fulfillment_reviews(event_key,purchase_id,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [eventKey, p.id, reason],
      );
      await outbox(db, p.id, 'RECONCILE_REQUIRED', eventKey);
    } else if (outcome !== 'DUPLICATE') {
      await db.query(
        `UPDATE api_v2_supplier_purchases SET state=$2,confirmed_event_key=CASE WHEN $2='CONFIRMED' THEN $3 ELSE confirmed_event_key END,
        provider_reference_hash=CASE WHEN $2 IN ('CONFIRMED','PENDING') THEN COALESCE(provider_reference_hash,$4) ELSE provider_reference_hash END,
        poll_enabled=($2='PENDING' AND (poll_enabled OR $5::boolean)),
        poll_after=CASE WHEN $2='PENDING' AND $5::boolean AND NOT poll_enabled
          THEN GREATEST(poll_after,clock_timestamp()+interval '30 seconds') ELSE poll_after END,
        updated_at=now() WHERE id=$1`,
        [p.id, outcome, eventKey, e.provider_reference_hash, pollSupported],
      );
      if (outcome === 'CONFIRMED') {
        await db.query(
          `INSERT INTO api_v2_delivery_records(id,purchase_id,event_key,delivery_hash,delivery_count,ciphertext,nonce,auth_tag,key_version)
          VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            p.id,
            eventKey,
            e.delivery_hash,
            e.delivery_count,
            e.ciphertext,
            e.nonce,
            e.auth_tag,
            e.key_version,
          ],
        );
        await outbox(db, p.id, 'FULFILLMENT_CONFIRMED');
        await settleFunding(db, p.id);
      } else if (outcome === 'FAILED' || historyRecovery ||
        (outcome === 'PENDING' && !p.poll_enabled && (!pollSupported || !this.config.API_V2_SUPPLIER_LOOKUP_ENABLED)))
        await outbox(db, p.id, 'RECONCILE_REQUIRED', eventKey);
    }
    await audit(db, p.id, 'API_V2_PURCHASE_' + outcome);
    await db.query(
      'UPDATE api_v2_fulfillment_inbox SET processed_at=now(),outcome=$2 WHERE event_key=$1',
      [eventKey, outcome],
    );
  }

  private async claimEntitlements(db: ReadExecutor, p: PurchaseRow, e: InboxRow) {
    const snapshot = (await db.query<DeliverySnapshot & { mode: string }>(
      `SELECT v.mode,'V2-'||v.order_code AS public_code,q.product_title_snapshot,q.quantity,
              q.total_vnd AS total_snapshot_vnd,q.created_at,q.delivery_metadata_snapshot
       FROM api_v2_checkout_intents q JOIN api_v2_payments v ON v.checkout_intent_id=q.id
       WHERE q.id=$1 AND v.id=$2`,
      [p.checkout_intent_id, p.payment_id],
    )).rows[0];
    if (!snapshot) return 'TERMS_MISMATCH';
    if (snapshot.mode !== 'LIVE') return null;
    let fingerprints: string[];
    try {
      const items = openDelivery(this.config, {
        ...p, ciphertext: e.ciphertext!, nonce: e.nonce!, auth_tag: e.auth_tag!,
        key_version: e.key_version!, delivery_hash: e.delivery_hash!, delivery_count: e.delivery_count!,
      });
      if (new Set(items).size !== items.length) return 'DUPLICATE_ENTITLEMENT';
      planArtifactDelivery(snapshot, items, false);
      fingerprints = entitlementFingerprints(this.config, items);
    } catch {
      return 'INVALID_DELIVERY';
    }
    await lockEntitlements(db, fingerprints);
    const duplicate = await db.query(
      `SELECT 1 FROM api_v2_entitlement_claims WHERE fingerprint=ANY($1::text[])
       UNION ALL SELECT 1 FROM fulfillment_entitlement_claims WHERE fingerprint=ANY($1::text[])
       LIMIT 1`,
      [fingerprints],
    );
    if (duplicate.rows.length) return 'DUPLICATE_ENTITLEMENT';
    await db.query(
      `INSERT INTO api_v2_entitlement_claims(fingerprint,purchase_id)
       SELECT fingerprint,$2 FROM unnest($1::text[]) AS items(fingerprint)`,
      [fingerprints, p.id],
    );
    return null;
  }
  reconcile(id: string, body: unknown, subject: string) {
    parse(empty, body);
    return this.writer.transaction(async (db) => {
      await requireOwner(db, subject);
      await gate(db);
      const p = (
        await db.query<PurchaseRow>('SELECT * FROM api_v2_supplier_purchases WHERE id=$1', [id])
      ).rows[0];
      if (!p) throw new NotFoundException();
      await gate(db, p.supplier_id);
      const events = await db.query<{ event_key: string }>(
        `SELECT event_key FROM api_v2_fulfillment_inbox WHERE purchase_id=$1 AND processed_at IS NULL
        ORDER BY received_at,event_key LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [id],
      );
      for (const e of events.rows) await this.process(db, e.event_key);
      await audit(db, id, 'API_V2_PURCHASE_RECONCILED', subject);
      return { processed: events.rows.length, supplierPost: false, providerLookup: false };
    });
  }

  reconcileSystem(id: string) {
    return this.writer.transaction(async (db) => {
      await gate(db);
      const purchase = (
        await db.query<PurchaseRow>('SELECT * FROM api_v2_supplier_purchases WHERE id=$1', [id])
      ).rows[0];
      if (!purchase) return { resolved: false, reason: 'AGGREGATE_NOT_FOUND' as const };
      await gate(db, purchase.supplier_id);
      const events = await db.query<{ event_key: string }>(
        `SELECT event_key FROM api_v2_fulfillment_inbox WHERE purchase_id=$1 AND processed_at IS NULL
         ORDER BY received_at,event_key LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [id],
      );
      for (const event of events.rows) await this.process(db, event.event_key);
      await audit(db, id, 'API_V2_PURCHASE_RECONCILED_SYSTEM');
      const result = await db.query(
        `SELECT 1 FROM api_v2_supplier_purchases p WHERE p.id=$1 AND p.state='CONFIRMED' AND NOT p.needs_review
         AND EXISTS(SELECT 1 FROM api_v2_delivery_records d WHERE d.purchase_id=p.id AND d.state='SEALED')
         AND NOT EXISTS(SELECT 1 FROM api_v2_fulfillment_inbox e WHERE e.purchase_id=p.id AND e.processed_at IS NULL)`,
        [id],
      );
      return { resolved: result.rows.length > 0, reason: 'PROVIDER_LOOKUP_UNVERIFIED' as const };
    });
  }
}
