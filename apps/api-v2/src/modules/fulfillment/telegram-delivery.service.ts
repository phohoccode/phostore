import { createHash, randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  orderCopyPresentation,
  planArtifactDelivery,
  TelegramPrivateTransport,
  type DeliveryPart,
  type DeliveryResult,
} from '@sumistore/fulfillment';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { WorkerWriteDatabaseService } from '../../common/database/worker-write-database.service.js';
import { FulfillmentV2Error, PaymentV2Error } from '../../common/filters/http-errors.js';
import { refundBlocksFulfillment, requirePaid } from './fulfillment-eligibility.js';
import { gate, type PurchaseRow } from './fulfillment.model.js';
import { openDelivery, type SealedDelivery } from './fulfillment-verifier.js';

const noPlan = '0'.repeat(64);
const maxAutomaticAttempts = 3;
const retryableFailure = "'BOT_BLOCKED','USER_UNAVAILABLE','RATE_LIMITED','AUTH_ERROR'";

export async function requeueTelegramDelivery(db: ReadExecutor, purchase: PurchaseRow, actor: string) {
  await requirePaid(db, purchase.payment_id, purchase.customer_id);
  if (await refundBlocksFulfillment(db, purchase.payment_id))
    throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
  const updated = await db.query(
    `UPDATE api_v2_telegram_delivery_parts p SET state='QUEUED',
       available_at=clock_timestamp(),last_error=NULL,updated_at=now()
     WHERE p.purchase_id=$1 AND p.state='FAILED' AND p.last_error IN (${retryableFailure})
       AND NOT EXISTS(SELECT 1 FROM api_v2_telegram_delivery_parts x WHERE x.purchase_id=p.purchase_id
         AND (x.state IN ('SENDING','UNKNOWN') OR (x.part_no<p.part_no AND x.state<>'SENT')))
     RETURNING p.part_no,p.attempts`,
    [purchase.id],
  );
  const part = updated.rows[0];
  if (!part) return false;
  await deliveryAudit(db, purchase.id, part.part_no, part.attempts, 'REQUEUED', null, actor);
  return true;
}

type Candidate = PurchaseRow & SealedDelivery & {
  delivery_id: string;
  recipient: string;
  order_code: string;
  product_title_snapshot: string;
  total_vnd: string;
  checkout_created_at: Date;
  delivery_metadata_snapshot: { description?: string; instructions?: string; warranty?: string };
  part_no: number | null;
  part_hash: string | null;
};
type Claim = {
  purchase_id: string;
  part_no: number;
  attempts: number;
  lease_token: string;
};

function partHash(part: DeliveryPart) {
  const hash = createHash('sha256').update(JSON.stringify([
    part.kind, part.text, part.entities, part.document?.filename, part.document?.mimeType,
  ]));
  if (part.document) hash.update(part.document.content);
  return hash.digest('hex');
}

function deliveryAudit(
  db: ReadExecutor,
  purchaseId: string,
  partNo: number,
  attempts: number,
  state: string,
  reason: string | null,
  actor: string | null = null,
  messageId: string | null = null,
) {
  return db.query(
    `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
     VALUES('API_V2_TELEGRAM_DELIVERY','API_V2_PURCHASE',$1,$2,$3::jsonb)`,
    [purchaseId, actor, JSON.stringify({ partNo, attempts, state, reason, messageId })],
  );
}

@Injectable()
export class TelegramDeliveryService {
  private readonly transport: TelegramPrivateTransport | undefined;

  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(WorkerWriteDatabaseService) private readonly writer: WorkerWriteDatabaseService,
  ) {
    if (config.API_V2_TELEGRAM_DELIVERY_ENABLED && config.API_V2_TELEGRAM_BOT_TOKEN)
      this.transport = new TelegramPrivateTransport(config.API_V2_TELEGRAM_BOT_TOKEN);
  }

  async tick(assertLease: (db: ReadExecutor) => Promise<void>) {
    const transport = this.transport;
    if (!transport) return;
    await this.writer.transaction(async (db) => {
      await assertLease(db);
      const expired = await db.query<Claim>(
        `WITH batch AS (
           SELECT purchase_id,part_no FROM api_v2_telegram_delivery_parts
           WHERE state='SENDING' AND lease_until<=clock_timestamp() ORDER BY lease_until LIMIT 20
           FOR UPDATE SKIP LOCKED
         )
         UPDATE api_v2_telegram_delivery_parts p SET state='UNKNOWN',last_error='LEASE_EXPIRED',
           lease_token=NULL,lease_until=NULL,updated_at=now()
         FROM batch b WHERE p.purchase_id=b.purchase_id AND p.part_no=b.part_no
         RETURNING p.purchase_id,p.part_no,p.attempts`,
      );
      for (const part of expired.rows)
        await deliveryAudit(db, part.purchase_id, part.part_no, part.attempts, 'UNKNOWN', 'LEASE_EXPIRED');
    });
    for (let slot = 0; slot < 5; slot++) {
      const prepared = await this.writer.transaction(async (db) => {
        await assertLease(db);
        return this.prepare(db);
      });
      if (prepared === null) break;
      if (!prepared) continue;
      const { claim, part, recipient, publicCode } = prepared;
      let result: DeliveryResult;
      try {
        result = await transport.sendPrivate({
          ...part,
          ...orderCopyPresentation(part.text, publicCode, part.entities),
          ownerId: recipient,
          dedupeMarker: `delivery:${claim.purchase_id}:${claim.part_no}`,
          disableLinkPreviews: true,
        });
      } catch {
        result = { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
      }
      await this.writer.transaction(async (db) => {
        await assertLease(db);
        await this.finish(db, claim, result);
      });
    }
  }

  private async prepare(db: ReadExecutor) {
    await gate(db);
    const row = (await db.query<Candidate>(
      `SELECT p.*,d.id AS delivery_id,d.delivery_hash,d.delivery_count,d.ciphertext,d.nonce,d.auth_tag,d.key_version,
         q.owner_telegram_snapshot AS recipient,q.created_at AS checkout_created_at,q.total_vnd,
         q.product_title_snapshot,q.delivery_metadata_snapshot,t.part_no,t.part_hash,v.order_code
       FROM api_v2_supplier_purchases p
       JOIN api_v2_delivery_records d ON d.purchase_id=p.id AND d.event_key=p.confirmed_event_key AND d.state='SEALED'
       JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id AND q.customer_id=p.customer_id
       JOIN api_v2_payments v ON v.id=p.payment_id AND v.checkout_intent_id=q.id AND v.mode='LIVE'
       LEFT JOIN LATERAL (
         SELECT part_no,part_hash,state,available_at FROM api_v2_telegram_delivery_parts t
         WHERE t.purchase_id=p.id AND t.state<>'SENT' ORDER BY part_no LIMIT 1
       ) t ON true
       WHERE p.state='CONFIRMED' AND NOT p.needs_review AND d.delivery_count=p.quantity
         AND q.owner_telegram_snapshot IS NOT NULL
         AND EXISTS(SELECT 1 FROM api_v2_fulfillment_outbox o WHERE o.purchase_id=p.id AND o.kind='FULFILLMENT_CONFIRMED')
         AND ((t.state='QUEUED' AND t.available_at<=clock_timestamp()) OR
           (t.part_no IS NULL AND NOT EXISTS(
             SELECT 1 FROM api_v2_telegram_delivery_parts t WHERE t.purchase_id=p.id)))
       ORDER BY (t.part_no IS NULL),COALESCE(t.available_at,p.created_at),p.id
       LIMIT 1 FOR SHARE OF p SKIP LOCKED`,
    )).rows[0];
    if (!row) return null;

    let parts: DeliveryPart[];
    try {
      const items = openDelivery(this.config, row);
      if (items.some((item) => item.startsWith('V2-SANDBOX/')))
        throw new Error('SANDBOX_DELIVERY');
      parts = planArtifactDelivery({
        public_code: `V2-${row.order_code}`,
        product_title_snapshot: row.product_title_snapshot,
        total_snapshot_vnd: row.total_vnd,
        created_at: row.checkout_created_at,
        quantity: row.quantity,
        delivery_metadata_snapshot: row.delivery_metadata_snapshot,
      }, items);
    } catch {
      return this.reject(db, row, 'INVALID_ARTIFACT');
    }

    const partNo = row.part_no ?? 1;
    const part = parts[partNo - 1];
    if (!part || !part.kind || parts.length > 12 || (row.part_hash && row.part_hash !== partHash(part)))
      return this.reject(db, row, 'PART_PLAN_CHANGED');
    if (row.part_no === null) {
      const plan = parts.map((item, index) => ({
        part_no: index + 1, part_kind: item.kind, part_hash: partHash(item),
      }));
      await db.query(
        `INSERT INTO api_v2_telegram_delivery_parts(purchase_id,delivery_id,recipient,part_no,part_kind,part_hash)
         SELECT $1,$2,$3,part_no,part_kind,part_hash
         FROM jsonb_to_recordset($4::jsonb) AS plan(part_no int,part_kind text,part_hash text)`,
        [row.id, row.delivery_id, row.recipient, JSON.stringify(plan)],
      );
    }
    try {
      await requirePaid(db, row.payment_id, row.customer_id);
    } catch (error) {
      if (!(error instanceof FulfillmentV2Error || error instanceof PaymentV2Error)) throw error;
      return this.reject(db, { ...row, part_no: partNo }, 'PAYMENT_REVIEW');
    }
    if (await refundBlocksFulfillment(db, row.payment_id))
      return this.reject(db, { ...row, part_no: partNo }, 'REFUND_IN_PROGRESS');
    const claim = (await db.query<Claim>(
      `UPDATE api_v2_telegram_delivery_parts t SET state='SENDING',attempts=t.attempts+1,
         dispatch_started_at=clock_timestamp(),lease_token=gen_random_uuid(),
         lease_until=clock_timestamp()+interval '45 seconds',last_error=NULL,updated_at=now()
       WHERE t.purchase_id=$1 AND t.part_no=$2 AND t.state='QUEUED'
         AND t.delivery_id=$3 AND t.recipient=$4 AND t.part_hash=$5
         AND EXISTS(SELECT 1 FROM customers c JOIN customer_identities i ON i.customer_id=c.id
           WHERE c.id=$6 AND c.telegram_user_id=t.recipient AND i.provider='TELEGRAM_BOT'
             AND i.provider_subject=t.recipient AND i.verified_at IS NOT NULL)
       RETURNING t.purchase_id,t.part_no,t.lease_token,t.attempts`,
      [row.id, partNo, row.delivery_id, row.recipient, partHash(part), row.customer_id],
    )).rows[0];
    if (!claim) return this.reject(db, { ...row, part_no: partNo }, 'USER_UNAVAILABLE');
    await deliveryAudit(db, row.id, partNo, claim.attempts, 'SENDING', null);
    return { claim, part, recipient: row.recipient, publicCode: `V2-${row.order_code}` };
  }

  private async reject(db: ReadExecutor, row: Candidate, reason: string) {
    const partNo = row.part_no ?? 1;
    if (row.part_no === null)
      await db.query(
        `INSERT INTO api_v2_telegram_delivery_parts(purchase_id,delivery_id,recipient,part_no,part_kind,part_hash)
         VALUES($1,$2,$3,1,'PRODUCT_INFO_MESSAGE',$4)`,
        [row.id, row.delivery_id, row.recipient, noPlan],
      );
    const result = await db.query(
      `UPDATE api_v2_telegram_delivery_parts SET state='FAILED',last_error=$3,updated_at=now()
       WHERE purchase_id=$1 AND part_no=$2 AND state='QUEUED' RETURNING attempts`,
      [row.id, partNo, reason],
    );
    if (result.rows[0])
      await deliveryAudit(db, row.id, partNo, result.rows[0].attempts, 'FAILED', reason);
    return undefined;
  }

  private async finish(db: ReadExecutor, claim: Claim, result: DeliveryResult) {
    const reason = result.kind === 'SENT' ? null : result.reason;
    const messageId = result.kind === 'SENT' ? result.messageId : null;
    const retryAfter = result.kind === 'NOT_SENT' ? result.retryAfterSeconds : undefined;
    const retry = reason === 'RATE_LIMITED' && claim.attempts < maxAutomaticAttempts &&
      retryAfter !== undefined && Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 300
      ? retryAfter + randomInt(3)
      : null;
    const state = result.kind === 'SENT' ? 'SENT'
      : result.kind === 'UNCERTAIN' ? 'UNKNOWN'
      : retry === null ? 'FAILED' : 'QUEUED';
    const updated = await db.query(
      `UPDATE api_v2_telegram_delivery_parts
       SET state=$4,telegram_message_id=$5,last_error=$6,lease_token=NULL,lease_until=NULL,
         dispatch_started_at=CASE WHEN $4 IN ('SENT','UNKNOWN') THEN dispatch_started_at ELSE NULL END,
         available_at=CASE WHEN $7::int IS NULL THEN available_at ELSE clock_timestamp()+make_interval(secs=>$7) END,
         updated_at=now()
       WHERE purchase_id=$1 AND part_no=$2 AND lease_token=$3 AND state='SENDING'
         AND lease_until>clock_timestamp() RETURNING part_no`,
      [claim.purchase_id, claim.part_no, claim.lease_token, state, messageId, reason, retry],
    );
    if (updated.rows.length)
      await deliveryAudit(db, claim.purchase_id, claim.part_no, claim.attempts, state, reason, null, messageId);
  }
}
