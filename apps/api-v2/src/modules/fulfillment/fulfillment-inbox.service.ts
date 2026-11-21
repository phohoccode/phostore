import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { parse } from '../checkout/checkout.model.js';
import {
  FulfillmentEvidenceVerifier,
  digest,
  type VerifiedEvidence,
} from './fulfillment-verifier.js';
import { audit, outbox, empty, gate, type PurchaseRow } from './fulfillment.model.js';
import { requirePaid } from './fulfillment-eligibility.js';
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
  ) {
    const e = this.verifier.verify(raw, signature, timestamp);
    this.capabilities.require(e.supplierId);
    await this.persist(e);
    await this.writer.transaction(async (db) => {
      await gate(db, e.supplierId);
      await this.process(db, e.eventHash);
    });
    return { accepted: true };
  }
  private persist(e: VerifiedEvidence) {
    return this.writer.transaction(async (db) => {
      await gate(db, e.supplierId);
      const p = (
        await db.query<PurchaseRow>(
          'SELECT * FROM api_v2_supplier_purchases WHERE operation_key=$1',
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
      const delivery = e.deliveryItems ? this.verifier.seal(e.deliveryItems, p) : null;
      const inserted = await db.query(
        `INSERT INTO api_v2_fulfillment_inbox(event_key,payload_hash,raw_body_hash,purchase_id,supplier_id,dispatch_token,
        result,quantity,unit_cost_vnd,currency,provider_reference_hash,delivery_hash,delivery_count,ciphertext,nonce,auth_tag,key_version)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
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
    } catch (error) {
      if (error instanceof FulfillmentV2Error && error.safeCode === 'PURCHASE_REVIEW_REQUIRED')
        reason = 'PAYMENT_REVIEW';
      else throw error;
    }
    if (p.supplier_id !== e.supplier_id || p.dispatch_token !== e.dispatch_token)
      throw new FulfillmentV2Error('EVIDENCE_OWNERSHIP_UNPROVEN');
    if (e.result === 'UNKNOWN') reason ??= 'UNKNOWN_OUTCOME';
    if (e.result === 'CONFIRMED') {
      if (
        e.quantity !== p.quantity ||
        Number(e.unit_cost_vnd) !== Number(p.unit_cost_vnd) ||
        e.currency !== 'VND' ||
        !e.provider_reference_hash
      )
        reason ??= 'TERMS_MISMATCH';
      if (
        !e.ciphertext ||
        !e.nonce ||
        !e.auth_tag ||
        !e.key_version ||
        !e.delivery_hash ||
        e.delivery_count !== p.quantity
      )
        reason ??= 'INVALID_DELIVERY';
      if (e.provider_reference_hash) {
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
    let outcome: string = e.result;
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
    if (reason) {
      outcome = 'REVIEW';
      await db.query(
        `UPDATE api_v2_supplier_purchases SET state=CASE WHEN state='CONFIRMED' THEN state ELSE 'REVIEW' END,
        needs_review=true,updated_at=now() WHERE id=$1`,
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
        provider_reference_hash=CASE WHEN $2='CONFIRMED' THEN $4 ELSE provider_reference_hash END,updated_at=now() WHERE id=$1`,
        [p.id, outcome, eventKey, e.provider_reference_hash],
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
        if (this.config.API_V2_FUNDING_GATE_ENABLED) await settleFunding(db, p.id);
      } else if (outcome === 'FAILED') await outbox(db, p.id, 'RECONCILE_REQUIRED', eventKey);
    }
    await audit(db, p.id, 'API_V2_PURCHASE_' + outcome);
    await db.query(
      'UPDATE api_v2_fulfillment_inbox SET processed_at=now(),outcome=$2 WHERE event_key=$1',
      [eventKey, outcome],
    );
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
}
