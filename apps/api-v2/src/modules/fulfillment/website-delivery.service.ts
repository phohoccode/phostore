import { Inject, Injectable } from '@nestjs/common';
import { planArtifactDelivery, type DeliverySnapshot } from '@sumistore/fulfillment';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { FulfillmentV2Error, PaymentV2Error } from '../../common/filters/http-errors.js';
import { refundBlocksFulfillment, requirePaid } from './fulfillment-eligibility.js';
import { audit, gate, type PurchaseRow } from './fulfillment.model.js';
import { openDelivery, type SealedDelivery } from './fulfillment-verifier.js';

const candidate = `SELECT p.*,d.id AS delivery_id,d.delivery_hash,d.delivery_count,d.ciphertext,d.nonce,d.auth_tag,d.key_version,
  'V2-'||v.order_code AS public_code,q.product_title_snapshot,q.total_vnd AS total_snapshot_vnd,
  q.created_at,q.delivery_metadata_snapshot
  FROM api_v2_supplier_purchases p
  JOIN api_v2_delivery_records d ON d.purchase_id=p.id AND d.event_key=p.confirmed_event_key
    AND d.state='SEALED' AND d.delivery_count=p.quantity
  JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id AND q.customer_id=p.customer_id
  JOIN api_v2_payments v ON v.id=p.payment_id AND v.checkout_intent_id=q.id AND v.mode='LIVE'
  LEFT JOIN api_v2_website_deliveries a ON a.purchase_id=p.id
  WHERE p.state='CONFIRMED' AND NOT p.needs_review AND q.owner_telegram_snapshot IS NULL
    AND EXISTS(SELECT 1 FROM api_v2_fulfillment_outbox o WHERE o.purchase_id=p.id AND o.kind='FULFILLMENT_CONFIRMED')`;

type Candidate = PurchaseRow & SealedDelivery & DeliverySnapshot & { delivery_id: string };

@Injectable()
export class WebsiteDeliveryService {
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(FulfillmentWriteDatabaseService) private readonly writer: FulfillmentWriteDatabaseService,
  ) {}

  async tick(assertLease: (db: ReadExecutor) => Promise<void>) {
    if (!this.config.API_V2_FULFILLMENT_LIVE_ENABLED) return;
    for (let index = 0; index < 5; index++) {
      const claimed = await this.writer.transaction(async (db) => {
        await assertLease(db);
        const row = (await db.query<Candidate>(
          `${candidate} AND a.purchase_id IS NULL ORDER BY p.created_at,p.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED`,
        )).rows[0];
        if (!row) return false;
        await gate(db);
        await this.publish(db, row, null);
        return true;
      });
      if (!claimed) break;
    }
  }

  async retry(db: ReadExecutor, purchaseId: string, actor: string) {
    await gate(db);
    const row = (await db.query<Candidate>(
      `${candidate} AND p.id=$1 AND a.state='FAILED' FOR UPDATE OF p`, [purchaseId],
    )).rows[0];
    if (!row) return false;
    return this.publish(db, row, actor);
  }

  private async publish(db: ReadExecutor, row: Candidate, actor: string | null) {
    let reason: 'PAYMENT_REVIEW' | 'INVALID_ARTIFACT' | null = null;
    try {
      await requirePaid(db, row.payment_id, row.customer_id);
      if (await refundBlocksFulfillment(db, row.payment_id)) reason = 'PAYMENT_REVIEW';
    } catch (error) {
      if (!(error instanceof FulfillmentV2Error || error instanceof PaymentV2Error)) throw error;
      reason = 'PAYMENT_REVIEW';
    }
    let acknowledgements: string[] = [];
    if (!reason) {
      try {
        acknowledgements = planArtifactDelivery(row, openDelivery(this.config, row))
          .map((_, index) => `WEB:${row.delivery_id}:${index + 1}`);
      } catch {
        reason = 'INVALID_ARTIFACT';
      }
    }
    const state = reason ? 'FAILED' : 'PUBLISHED';
    const updated = await db.query(
      `INSERT INTO api_v2_website_deliveries(purchase_id,delivery_id,state,acknowledgement_ids,last_error)
       VALUES($1,$2,$3,$4,$5) ON CONFLICT(purchase_id) DO UPDATE SET state=EXCLUDED.state,
         acknowledgement_ids=EXCLUDED.acknowledgement_ids,last_error=EXCLUDED.last_error,updated_at=now()
       WHERE api_v2_website_deliveries.state='FAILED' AND api_v2_website_deliveries.delivery_id=EXCLUDED.delivery_id
       RETURNING purchase_id`,
      [row.id, row.delivery_id, state, acknowledgements, reason],
    );
    if (updated.rows.length) await audit(db, row.id, `API_V2_WEBSITE_DELIVERY_${state}`, actor);
    return updated.rows.length > 0 && state === 'PUBLISHED';
  }
}
