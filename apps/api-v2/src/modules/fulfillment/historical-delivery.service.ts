import { randomInt } from 'node:crypto';
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  orderCopyPresentation, planArtifactDelivery, planDeliveryParts,
  TelegramPrivateTransport, type DeliveryPart, type DeliveryResult, type DeliverySnapshot,
} from '@sumistore/fulfillment';
import { decryptUtf8, fulfillmentKey } from '@sumistore/security';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { verifiedCapturedPaymentSql } from '../refunds/customer-refund.service.js';
import { fulfillmentKeyring } from './fulfillment-keyring.js';

type Candidate = DeliverySnapshot & {
  id: string;
  job_id: string;
  attempts: number;
  fulfillment_id: string;
  purchase_id: string;
  owner_telegram_snapshot: string;
  sales_channel: 'WEBSITE' | 'TELEGRAM_QR';
  delivery_format: string;
  ciphertext: Buffer;
  nonce: Buffer;
  auth_tag: Buffer;
  key_version: string;
  part_no: number;
  part_kind: string;
  part_attempts: number;
};
type Claim = Pick<Candidate, 'id' | 'job_id' | 'fulfillment_id' | 'purchase_id' | 'part_no' | 'part_attempts'> & {
  lease_token: string;
  attempt_id: string;
};
type ExpiredPurchase = { job_id: string; order_id: string; purchase_id: string };
const retired = `EXISTS(SELECT 1 FROM fulfillment_runtime_control r
  WHERE r.singleton AND (r.worker_ready_until IS NULL OR r.worker_ready_until<=clock_timestamp()))`;
const approvedOrder = `(EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations b WHERE b.order_id=o.id)
  OR EXISTS(SELECT 1 FROM purchase_events e WHERE e.order_id=o.id AND e.kind='PURCHASE_RECONCILED'
    AND e.event_key LIKE 'v2-historical-recovered:%'))`;

@Injectable()
export class HistoricalDeliveryService {
  private readonly transport?: TelegramPrivateTransport;

  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(FulfillmentWriteDatabaseService) private readonly writer: FulfillmentWriteDatabaseService,
  ) {
    if (config.API_V2_TELEGRAM_HISTORICAL_RECOVERY_ENABLED && config.API_V2_TELEGRAM_BOT_TOKEN)
      this.transport = new TelegramPrivateTransport(config.API_V2_TELEGRAM_BOT_TOKEN);
  }

  async tick(assertLease: (db: ReadExecutor) => Promise<void>) {
    if (!this.config.API_V2_FULFILLMENT_LIVE_ENABLED) return;
    await this.writer.transaction(async (db) => {
      await assertLease(db);
      await this.recoverExpiredPurchases(db);
      await db.query(
        `WITH expired AS (
           SELECT j.id FROM worker_jobs j JOIN orders o ON o.id=j.aggregate_id
           JOIN fulfillments f ON f.order_id=o.id
           WHERE j.kind='DELIVERY' AND j.state='RUNNING' AND j.payload->>'phase'='P08_LIVE'
             AND j.lease_expires_at<=clock_timestamp() AND ${retired} AND ${approvedOrder}
             AND o.payment_mode='LIVE' AND o.payment_state='PAID' AND o.purchase_state='PURCHASED'
             AND o.refund_state='NONE' AND o.fulfillment_state IN ('NOT_READY','DELIVERING','DELIVERY_FAILED')
             AND NOT EXISTS (SELECT 1 FROM delivery_attempts a WHERE a.fulfillment_id=f.id
               AND (a.outcome IN ('STARTED','UNCERTAIN') OR a.attempt_no>=j.attempts))
             AND NOT EXISTS (SELECT 1 FROM fulfillment_delivery_parts d WHERE d.fulfillment_id=f.id
               AND d.state IN ('SENDING','SEND_UNKNOWN'))
             AND EXISTS (SELECT 1 FROM fulfillment_delivery_parts d WHERE d.fulfillment_id=f.id AND d.state='PENDING')
           ORDER BY j.lease_expires_at,j.id LIMIT 20 FOR UPDATE OF j,o,f SKIP LOCKED
         )
         UPDATE worker_jobs j SET state='QUEUED',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,
           last_error_code='DELIVERY_CLAIM_EXPIRED',next_run_at=clock_timestamp()
         FROM expired WHERE j.id=expired.id`,
      );
      const expired = (await db.query<Claim>(
        `SELECT o.id,j.id AS job_id,j.lease_token,f.id AS fulfillment_id,s.id AS purchase_id,d.part_no,
                d.attempts AS part_attempts,a.id AS attempt_id
         FROM worker_jobs j JOIN orders o ON o.id=j.aggregate_id
         JOIN supplier_purchases s ON s.order_id=o.id
         JOIN fulfillments f ON f.order_id=o.id
         JOIN delivery_attempts a ON a.fulfillment_id=f.id AND a.attempt_no=j.attempts
         JOIN fulfillment_delivery_parts d ON d.fulfillment_id=f.id AND d.part_no=a.delivery_part
         WHERE j.kind='DELIVERY' AND j.state='RUNNING' AND j.payload->>'phase'='P08_LIVE'
           AND (j.locked_by='api-v2-historical-delivery' OR (${retired} AND ${approvedOrder}))
           AND j.lease_expires_at<=clock_timestamp() AND a.outcome='STARTED' AND d.state='SENDING'
         ORDER BY j.lease_expires_at,j.id LIMIT 20 FOR UPDATE OF j,o,f,a,d SKIP LOCKED`,
      )).rows;
      for (const claim of expired)
        await this.finish(db, claim, { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' });
    });
    for (let index = 0; index < 5; index++) {
      const prepared = await this.writer.transaction(async (db) => {
        await assertLease(db);
        return this.claim(db);
      });
      if (!prepared) return;
      const { claim, row, part } = prepared;
      let result: DeliveryResult;
      if (row.sales_channel === 'WEBSITE') {
        result = { kind: 'SENT', messageId: `WEB:${row.fulfillment_id}:${row.part_no}` };
      } else {
        try {
          result = await this.transport!.sendPrivate({
            ...part, ...orderCopyPresentation(part.text, row.public_code, part.entities),
            ownerId: row.owner_telegram_snapshot,
            dedupeMarker: `delivery:${row.id}:${row.part_no}`, disableLinkPreviews: true,
          });
        } catch {
          result = { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
        }
      }
      await this.writer.transaction(async (db) => {
        await assertLease(db);
        const current = await db.query(
          `SELECT 1 FROM worker_jobs WHERE id=$1 AND lease_token=$2 AND state='RUNNING'
             AND lease_expires_at>clock_timestamp() FOR UPDATE`, [claim.job_id, claim.lease_token],
        );
        if (current.rows.length) await this.finish(db, claim, result);
      });
    }
  }

  private async recoverExpiredPurchases(db: ReadExecutor) {
    const expired = (await db.query<ExpiredPurchase>(
      `SELECT j.id AS job_id,o.id AS order_id,s.id AS purchase_id
       FROM worker_jobs j JOIN orders o ON o.id=j.aggregate_id
       JOIN supplier_purchases s ON s.order_id=o.id
       WHERE j.kind='PURCHASE' AND j.state='RUNNING' AND j.payload->>'phase'='P08_LIVE'
         AND j.lease_expires_at<=clock_timestamp() AND ${retired} AND ${approvedOrder}
         AND o.payment_mode='LIVE' AND o.payment_state='PAID' AND o.refund_state='NONE'
         AND o.purchase_state='PURCHASING' AND s.mode='LIVE' AND s.state='PURCHASING'
         AND s.lease_token=j.lease_token AND s.lease_expires_at<=clock_timestamp()
       ORDER BY j.lease_expires_at,j.id LIMIT 20 FOR UPDATE OF j,o,s SKIP LOCKED`,
    )).rows;
    for (const row of expired) {
      await db.query(
        `UPDATE supplier_purchases SET state='RECONCILING',last_error_code='PURCHASE_LEASE_LOST',
           lease_token=NULL,lease_expires_at=NULL WHERE id=$1`,
        [row.purchase_id],
      );
      await db.query("UPDATE orders SET purchase_state='RECONCILING' WHERE id=$1", [row.order_id]);
      await db.query(
        `UPDATE purchase_attempts SET outcome='UNKNOWN',normalized_outcome='AMBIGUOUS',finished_at=now()
         WHERE supplier_purchase_id=$1 AND outcome='STARTED'`,
        [row.purchase_id],
      );
      await db.query(
        `UPDATE worker_jobs SET state='RECONCILING',locked_by=NULL,lease_token=NULL,lease_expires_at=NULL,
           last_error_code='PURCHASE_LEASE_LOST' WHERE id=$1`,
        [row.job_id],
      );
      await db.query(
        `INSERT INTO reconciliation_cases(order_id,supplier_purchase_id,reason_code,evidence_hash)
         VALUES($1,$2,'PURCHASE_LEASE_LOST',encode(sha256(convert_to($1::text||':PURCHASE_LEASE_LOST','UTF8')),'hex'))
         ON CONFLICT(order_id) DO UPDATE SET reason_code=EXCLUDED.reason_code,status='OPEN',updated_at=now()`,
        [row.order_id, row.purchase_id],
      );
      await db.query(
        `INSERT INTO purchase_events(order_id,supplier_purchase_id,event_key,kind,previous_state,next_state,reason_code)
         VALUES($1,$2,'v2-historical-purchase-lease:'||$3::text,'LEASE_RECOVERY','PURCHASING','RECONCILING','PURCHASE_LEASE_LOST')`,
        [row.order_id, row.purchase_id, row.job_id],
      );
      await db.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
         VALUES('API_V2_HISTORICAL_PURCHASE_LEASE_LOST','order',$1,'{"source":"api-v2"}'::jsonb)`,
        [row.order_id],
      );
    }
  }

  async retry(db: ReadExecutor, id: string, actor: string) {
    if (!(await db.query('SELECT 1 FROM orders WHERE id=$1', [id])).rows.length)
      throw new NotFoundException();
    if (!this.config.API_V2_FULFILLMENT_LIVE_ENABLED || this.config.API_V2_WORKER_OWNER !== 'V2')
      throw new ConflictException('DELIVERY_RETRY_UNSAFE');
    const change = await db.query(
      `WITH eligible AS (
         SELECT j.id FROM worker_jobs j JOIN orders o ON o.id=j.aggregate_id
         JOIN fulfillments f ON f.order_id=o.id AND f.owner_telegram_snapshot=o.owner_telegram_snapshot
         JOIN supplier_purchases p ON p.order_id=o.id AND p.state='PURCHASED' AND p.mode='LIVE'
         WHERE o.id=$1 AND j.kind='DELIVERY' AND j.state='FAILED' AND j.payload->>'phase'='P08_LIVE'
           AND o.payment_mode='LIVE' AND o.payment_state='PAID' AND o.refund_state='NONE'
           AND o.fulfillment_state='DELIVERY_FAILED' AND ${retired} AND ${approvedOrder}
           AND EXISTS(SELECT 1 FROM api_v2_worker_leases l WHERE l.singleton AND l.owner='V2'
             AND l.fencing_token IS NOT NULL AND l.lease_until>clock_timestamp())
           AND (o.sales_channel='WEBSITE' OR ($2 AND o.sales_channel='TELEGRAM_QR'))
           AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts d WHERE d.fulfillment_id=f.id AND d.state='PENDING')
           AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts d
             WHERE d.fulfillment_id=f.id AND d.state IN ('SENDING','SEND_UNKNOWN'))
           AND NOT EXISTS(SELECT 1 FROM delivery_attempts a WHERE a.fulfillment_id=f.id AND a.outcome IN ('STARTED','UNCERTAIN'))
           AND EXISTS(${verifiedCapturedPaymentSql})
         FOR UPDATE OF j,o SKIP LOCKED
       )
       UPDATE worker_jobs j SET state='QUEUED',next_run_at=clock_timestamp(),last_error_code=NULL
       FROM eligible e WHERE j.id=e.id RETURNING j.id`, [id, !!this.transport],
    );
    if (!change.rows.length) throw new ConflictException('DELIVERY_RETRY_UNSAFE');
    await db.query(
      `UPDATE reconciliation_cases SET status='ACKNOWLEDGED',
       action_audit=jsonb_build_object('action','RETRY_DELIVERY','actor',$2::text) WHERE order_id=$1`,
      [id, actor],
    );
    await db.query(
      `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
       VALUES('FULFILLMENT_RETRY_DELIVERY','order',$1,$2,'{"source":"api-v2"}')`, [id, actor],
    );
    return { queued: true };
  }

  private async claim(db: ReadExecutor) {
    const row = (await db.query<Candidate>(
      `SELECT o.id,o.public_code,o.product_title_snapshot,o.quantity,o.total_snapshot_vnd,o.created_at,
         o.delivery_metadata_snapshot,o.delivery_format,o.owner_telegram_snapshot,o.sales_channel,
         j.id AS job_id,j.attempts,f.id AS fulfillment_id,s.id AS purchase_id,f.ciphertext,f.nonce,f.auth_tag,
         f.key_version,d.part_no,d.part_kind,d.attempts AS part_attempts
       FROM worker_jobs j JOIN orders o ON o.id=j.aggregate_id
       JOIN fulfillments f ON f.order_id=o.id AND f.owner_telegram_snapshot=o.owner_telegram_snapshot
       JOIN customers c ON c.id=o.customer_id
       JOIN supplier_purchases s ON s.order_id=o.id AND s.state='PURCHASED' AND s.mode='LIVE'
       JOIN LATERAL (SELECT part_no,part_kind,state,attempts FROM fulfillment_delivery_parts
         WHERE fulfillment_id=f.id AND state<>'SENT' ORDER BY part_no LIMIT 1) d ON true
       WHERE j.kind='DELIVERY' AND j.payload->>'phase'='P08_LIVE' AND j.state='QUEUED'
         AND j.next_run_at<=clock_timestamp() AND d.state='PENDING' AND ${retired}
         AND o.payment_mode='LIVE' AND o.payment_state='PAID' AND o.refund_state='NONE'
         AND o.purchase_state='PURCHASED' AND o.fulfillment_state IN ('NOT_READY','DELIVERY_FAILED','DELIVERING')
         AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations s WHERE s.order_id=o.id)
         AND ${approvedOrder}
         AND ((o.sales_channel='WEBSITE' AND o.owner_telegram_snapshot=
           'web:'||left(encode(sha256(convert_to(o.customer_id::text,'UTF8')),'hex'),48))
           OR ($1 AND o.sales_channel='TELEGRAM_QR' AND c.telegram_user_id=o.owner_telegram_snapshot
             AND o.owner_telegram_snapshot ~ '^[1-9][0-9]{0,15}$'))
         AND EXISTS(${verifiedCapturedPaymentSql})
       ORDER BY j.next_run_at,j.id LIMIT 1 FOR UPDATE OF j,o,f SKIP LOCKED`,
      [!!this.transport],
    )).rows[0];
    if (!row) return null;
    let part: DeliveryPart | undefined;
    try {
      const { keyring } = fulfillmentKeyring(this.config);
      const items: unknown = JSON.parse(decryptUtf8({
        ciphertext: row.ciphertext.toString('base64'), nonce: row.nonce.toString('base64'),
        authTag: row.auth_tag.toString('base64'), keyVersion: row.key_version,
      }, fulfillmentKey(keyring, row.key_version), `${row.id}:${row.owner_telegram_snapshot}`));
      const parts = row.delivery_format === 'ZIP_V1'
        ? planArtifactDelivery(row, items, row.part_kind === 'CREDENTIAL_ZIP_DOCUMENT')
        : planDeliveryParts(row.public_code, row.product_title_snapshot, items);
      part = parts[row.part_no - 1];
      if (!part || (part.kind ?? 'LEGACY') !== row.part_kind) throw new Error('DELIVERY_PART_MISMATCH');
    } catch {
      await db.query("UPDATE worker_jobs SET state='FAILED',last_error_code='INVALID_ARTIFACT' WHERE id=$1", [row.job_id]);
      await db.query("UPDATE orders SET fulfillment_state='DELIVERING' WHERE id=$1", [row.id]);
      await db.query("UPDATE orders SET fulfillment_state='DELIVERY_FAILED' WHERE id=$1", [row.id]);
      await db.query("UPDATE fulfillments SET state='DELIVERY_FAILED' WHERE id=$1", [row.fulfillment_id]);
      await this.audit(db, row.id, 'FAILED', 'INVALID_ARTIFACT');
      return null;
    }
    const job = (await db.query<{ lease_token: string }>(
      `UPDATE worker_jobs SET state='RUNNING',attempts=attempts+1,locked_by='api-v2-historical-delivery',
         lease_token=gen_random_uuid(),lease_expires_at=clock_timestamp()+interval '45 seconds'
       WHERE id=$1 RETURNING lease_token`, [row.job_id],
    )).rows[0]!;
    const partClaim = await db.query(
      `UPDATE fulfillment_delivery_parts SET state='SENDING',attempts=attempts+1,dispatch_started_at=clock_timestamp()
       WHERE fulfillment_id=$1 AND part_no=$2 AND state='PENDING' RETURNING part_no`,
      [row.fulfillment_id, row.part_no],
    );
    if (!partClaim.rows.length) throw new Error('HISTORICAL_DELIVERY_PART_CONFLICT');
    const attempt = (await db.query<{ id: string }>(
      `INSERT INTO delivery_attempts(fulfillment_id,channel,attempt_no,outcome,delivery_part,dispatch_started_at)
       VALUES($1,$2,$3,'STARTED',$4,clock_timestamp()) RETURNING id`,
      [row.fulfillment_id, row.sales_channel === 'WEBSITE' ? 'WEBSITE' : 'TELEGRAM', row.attempts + 1, row.part_no],
    )).rows[0]!;
    await db.query("UPDATE orders SET fulfillment_state='DELIVERING' WHERE id=$1", [row.id]);
    await db.query("UPDATE fulfillments SET state='DELIVERING' WHERE id=$1", [row.fulfillment_id]);
    await this.audit(db, row.id, 'STARTED', null);
    return { row, part, claim: { ...row, ...job, attempt_id: attempt.id, part_attempts: row.part_attempts + 1 } };
  }

  private async finish(db: ReadExecutor, claim: Claim, result: DeliveryResult) {
    const messageId = result.kind === 'SENT' ? result.messageId : null;
    const reason = result.kind === 'SENT' ? null : result.reason;
    const partState = result.kind === 'SENT' ? 'SENT' : result.kind === 'UNCERTAIN' ? 'SEND_UNKNOWN' : 'PENDING';
    const outcome = result.kind === 'SENT' ? 'SENT' : result.kind === 'UNCERTAIN' ? 'UNCERTAIN' : 'FAILED';
    await db.query(
      `UPDATE fulfillment_delivery_parts SET state=$3,message_id=$4,last_error_code=$5
       WHERE fulfillment_id=$1 AND part_no=$2 AND state='SENDING'`,
      [claim.fulfillment_id, claim.part_no, partState, messageId, reason],
    );
    await db.query(
      `UPDATE delivery_attempts SET outcome=$2,error_code=$3,telegram_message_id=$4
       WHERE id=$1 AND outcome='STARTED'`, [claim.attempt_id, outcome, reason, messageId],
    );
    const remaining = (await db.query(
      "SELECT 1 FROM fulfillment_delivery_parts WHERE fulfillment_id=$1 AND state<>'SENT' LIMIT 1",
      [claim.fulfillment_id],
    )).rows.length > 0;
    const retryAfter = result.kind === 'NOT_SENT' && result.reason === 'RATE_LIMITED' &&
      claim.part_attempts < 3 && Number.isInteger(result.retryAfterSeconds) &&
      result.retryAfterSeconds! >= 1 && result.retryAfterSeconds! <= 300 ? result.retryAfterSeconds! : null;
    const orderState = result.kind === 'SENT' ? remaining ? 'DELIVERING' : 'DELIVERED'
      : result.kind === 'UNCERTAIN' ? 'DELIVERY_UNCERTAIN' : 'DELIVERY_FAILED';
    const jobState = result.kind === 'SENT' ? remaining ? 'QUEUED' : 'SUCCEEDED'
      : result.kind === 'UNCERTAIN' ? 'RECONCILING' : retryAfter !== null ? 'QUEUED' : 'FAILED';
    await db.query('UPDATE orders SET fulfillment_state=$2 WHERE id=$1', [claim.id, orderState]);
    await db.query('UPDATE fulfillments SET state=$2 WHERE id=$1', [
      claim.fulfillment_id, orderState === 'DELIVERY_UNCERTAIN' ? 'DELIVERY_FAILED' : orderState,
    ]);
    await db.query(
      `UPDATE worker_jobs SET state=$3,lease_token=NULL,lease_expires_at=NULL,locked_by=NULL,
         last_error_code=$4,next_run_at=clock_timestamp()+make_interval(secs=>$5::integer)
       WHERE id=$1 AND lease_token=$2`,
      [claim.job_id, claim.lease_token, jobState, reason, retryAfter === null ? 0 : retryAfter + randomInt(3)],
    );
    if (reason && retryAfter === null) {
      await db.query(
        `INSERT INTO reconciliation_cases(order_id,supplier_purchase_id,reason_code,evidence_hash)
         VALUES($1,$2,$3,encode(sha256(convert_to($1::text||':'||$3,'UTF8')),'hex'))
         ON CONFLICT(order_id) DO UPDATE SET reason_code=EXCLUDED.reason_code,status='OPEN',updated_at=now()`,
        [claim.id, claim.purchase_id, reason],
      );
    }
    await db.query(
      `INSERT INTO purchase_events(order_id,supplier_purchase_id,event_key,kind,previous_state,next_state,
         reason_code,delivery_attempt_id)
       VALUES($1,$2,'v2-historical-delivery:'||$3::text,'DELIVERY_RESULT','DELIVERING',$4,$5,$3::uuid)`,
      [claim.id, claim.purchase_id, claim.attempt_id, orderState, reason],
    );
    await this.audit(db, claim.id, outcome, reason);
  }

  private async audit(db: ReadExecutor, orderId: string, state: string, reason: string | null) {
    await db.query(
      `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
       VALUES('API_V2_HISTORICAL_DELIVERY','order',$1,jsonb_build_object('state',$2::text,'reason',$3::text))`,
      [orderId, state, reason],
    );
  }
}
