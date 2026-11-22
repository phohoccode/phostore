import { Inject, Injectable } from '@nestjs/common';
import { TelegramPrivateTransport } from '@sumistore/fulfillment';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { WorkerWriteDatabaseService } from '../../common/database/worker-write-database.service.js';

const maximumAttempts = 5;
const sources = `WITH candidates AS (
  SELECT 'REFUND' AS aggregate_type,r.id AS aggregate_id,r.payment_id,'REFUND_'||r.status AS event
  FROM api_v2_refund_requests r
  UNION ALL
  SELECT 'REFUND',r.id,r.payment_id,'REFUND_RECONCILE' FROM api_v2_refund_requests r
  WHERE r.status='REVIEW' AND EXISTS(SELECT 1 FROM api_v2_refund_events e
    WHERE e.refund_request_id=r.id AND e.action='RECONCILE')
  UNION ALL
  SELECT 'PURCHASE',s.id,s.payment_id,'PURCHASE_REVIEW' FROM api_v2_supplier_purchases s
  WHERE (s.state IN ('FAILED','REVIEW') OR s.needs_review) AND EXISTS(
    SELECT 1 FROM api_v2_fulfillment_outbox o WHERE o.purchase_id=s.id AND o.kind='RECONCILE_REQUIRED')
  UNION ALL
  SELECT 'PAYMENT',p.id,p.id,'PAYMENT_REVIEW' FROM api_v2_payments p
  WHERE p.needs_review AND EXISTS(
    SELECT 1 FROM api_v2_payment_outbox o WHERE o.payment_id=p.id AND o.kind='RECONCILE_REQUIRED')
), sources AS (
  SELECT v.*,p.customer_id,p.order_code,c.telegram_user_id AS recipient
  FROM candidates v JOIN api_v2_payments p ON p.id=v.payment_id
  JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id AND q.customer_id=p.customer_id
    AND q.owner='API_V2' AND q.total_vnd=p.amount_vnd
  JOIN customers c ON c.id=p.customer_id
  WHERE p.status='PAID' AND p.owner='API_V2' AND p.currency='VND' AND p.mode='LIVE'
    AND c.telegram_user_id=q.owner_telegram_snapshot
    AND EXISTS(SELECT 1 FROM api_v2_payment_runtime_control ctl
      WHERE ctl.singleton AND ctl.enabled AND ctl.owner='API_V2'
        AND ctl.approval_reference IS NOT NULL AND ctl.merchant_fingerprint=p.merchant_fingerprint)
    AND EXISTS(SELECT 1 FROM customer_identities i
      WHERE i.customer_id=c.id AND i.provider='TELEGRAM_BOT' AND i.verified_at IS NOT NULL
        AND i.provider_subject=c.telegram_user_id)
    AND EXISTS(SELECT 1 FROM api_v2_payment_inbox e
      WHERE e.payment_id=p.id AND e.result='PAID' AND e.signature_verified
        AND e.processed_at IS NOT NULL AND e.receipt_hash=p.receipt_hash
        AND e.merchant_fingerprint=p.merchant_fingerprint AND e.order_code=p.order_code
        AND e.link_id=p.provider_link_id AND e.amount_vnd=p.amount_vnd AND e.currency=p.currency)
    AND EXISTS(SELECT 1 FROM api_v2_payment_outbox o
      WHERE o.payment_id=p.id AND o.kind='PAYMENT_CONFIRMED')
    AND NOT EXISTS(SELECT 1 FROM api_v2_supplier_purchases s
      JOIN api_v2_delivery_records d ON d.purchase_id=s.id AND d.state='SEALED'
      WHERE s.payment_id=p.id)
)`;

type Claimed = { id: string; lease_token: string; attempts: number };
type Dispatch = { recipient: string; payment_id: string; order_code: string; event: string };

const messages: Readonly<Record<string, string>> = {
  REFUND_REQUESTED: 'Cửa hàng đã tiếp nhận yêu cầu hoàn tiền.',
  REFUND_REVIEW: 'Cửa hàng đang xem xét yêu cầu hoàn tiền.',
  REFUND_RECONCILE: 'Cửa hàng đang đối soát đơn hàng và yêu cầu hoàn tiền.',
  REFUND_PENDING_CONFIRMATION: 'Khoản hoàn tiền đang chờ xác minh.',
  REFUND_REJECTED: 'Yêu cầu hoàn tiền chưa được chấp thuận. Vui lòng liên hệ hỗ trợ.',
  REFUND_REFUNDED: 'Khoản hoàn tiền đã được xác minh.',
  PURCHASE_REVIEW: 'Đơn đã thanh toán và đang được đối soát với nhà cung cấp.',
  PAYMENT_REVIEW: 'Cửa hàng đang đối soát thanh toán của đơn hàng.',
};

@Injectable()
export class RecoveryNotificationService {
  private readonly transport: TelegramPrivateTransport | undefined;

  constructor(
    @Inject(API_V2_CONFIG) config: ApiV2Config,
    @Inject(WorkerWriteDatabaseService) private readonly writer: WorkerWriteDatabaseService,
  ) {
    if (config.API_V2_TELEGRAM_RECOVERY_ENABLED && config.API_V2_TELEGRAM_BOT_TOKEN)
      this.transport = new TelegramPrivateTransport(config.API_V2_TELEGRAM_BOT_TOKEN);
  }

  async tick(assertLease: (db: ReadExecutor) => Promise<void>) {
    const transport = this.transport;
    if (!transport) return;
    const notices = await this.writer.transaction(async (db) => {
      await assertLease(db);
      await db.query(
        `WITH expired AS (
           SELECT id FROM api_v2_recovery_notifications
           WHERE state='SENDING' AND lease_until<=clock_timestamp()
           ORDER BY lease_until,id LIMIT 20 FOR UPDATE SKIP LOCKED
         )
         UPDATE api_v2_recovery_notifications n SET
           state=CASE WHEN n.dispatch_started_at IS NOT NULL THEN 'UNKNOWN'
                      WHEN n.attempts >= $1 THEN 'FAILED' ELSE 'QUEUED' END,
           lease_token=NULL,lease_until=NULL,last_error='LEASE_EXPIRED',updated_at=now()
         FROM expired WHERE n.id=expired.id`,
        [maximumAttempts],
      );
      await db.query(
        `${sources}
         INSERT INTO api_v2_recovery_notifications
           (aggregate_type,aggregate_id,customer_id,recipient,event)
         SELECT s.aggregate_type,s.aggregate_id,s.customer_id,s.recipient,s.event
         FROM sources s WHERE NOT EXISTS(
           SELECT 1 FROM api_v2_recovery_notifications n WHERE n.aggregate_type=s.aggregate_type
             AND n.aggregate_id=s.aggregate_id AND n.event=s.event)
         ORDER BY s.aggregate_id,s.event LIMIT 20
         ON CONFLICT(aggregate_type,aggregate_id,event) DO NOTHING`,
      );
      return (await db.query<Claimed>(
        `WITH picked AS (
           SELECT id FROM api_v2_recovery_notifications
           WHERE state='QUEUED' AND available_at<=clock_timestamp() AND attempts<$1
           ORDER BY available_at,created_at,id LIMIT 5 FOR UPDATE SKIP LOCKED
         )
         UPDATE api_v2_recovery_notifications n SET state='SENDING',attempts=n.attempts+1,
           lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '90 seconds',
           updated_at=now()
         FROM picked WHERE n.id=picked.id RETURNING n.id,n.lease_token,n.attempts`,
        [maximumAttempts],
      )).rows;
    });
    for (const notice of notices) {
      const dispatch = await this.writer.transaction(async (db) => {
        await assertLease(db);
        return (await db.query<Dispatch>(
          `${sources}
           UPDATE api_v2_recovery_notifications n SET dispatch_started_at=clock_timestamp(),updated_at=now()
           FROM sources s WHERE n.id=$1 AND n.lease_token=$2 AND n.state='SENDING'
             AND n.lease_until>clock_timestamp() AND n.dispatch_started_at IS NULL
             AND n.aggregate_type=s.aggregate_type AND n.aggregate_id=s.aggregate_id
             AND n.event=s.event AND n.customer_id=s.customer_id AND n.recipient=s.recipient
           RETURNING n.recipient,n.event,s.order_code,s.payment_id`,
          [notice.id, notice.lease_token],
        )).rows[0];
      });
      const message = dispatch && messages[dispatch.event];
      if (!dispatch || !message) {
        await this.finish(notice, 'FAILED', 'ELIGIBILITY_CHANGED');
        continue;
      }
      const result = await transport.sendPrivate({
        ownerId: dispatch.recipient,
        text: `Mã đơn: V2-${dispatch.order_code}\n${message}\nVui lòng không thanh toán thêm.`,
        dedupeMarker: `recovery:${notice.id}`,
        disableLinkPreviews: true,
        replyMarkup: {
          inline_keyboard: [[{ text: 'Kiểm tra đơn hàng', callback_data: `paycheck:${dispatch.payment_id}` }]],
        },
      });
      if (result.kind === 'SENT') {
        await this.finish(notice, 'SENT', null, result.messageId);
      } else if (result.kind === 'UNCERTAIN') {
        await this.finish(notice, 'UNKNOWN', result.reason);
      } else {
        const retry = result.retryAfterSeconds;
        if (result.reason === 'RATE_LIMITED' && notice.attempts < maximumAttempts &&
            retry !== undefined && Number.isInteger(retry) && retry >= 1 && retry <= 3600) {
          await this.finish(notice, 'QUEUED', 'TELEGRAM_429', null, retry);
        } else {
          await this.finish(notice, 'FAILED', result.reason);
        }
      }
    }
  }

  private finish(
    notice: Claimed,
    state: 'SENT' | 'UNKNOWN' | 'FAILED' | 'QUEUED',
    reason: string | null,
    messageId: string | null = null,
    retrySeconds = 0,
  ) {
    return this.writer.transaction((db) => db.query(
      `UPDATE api_v2_recovery_notifications SET state=$3,last_error=$4,telegram_message_id=$5,
        available_at=CASE WHEN $3='QUEUED' THEN clock_timestamp()+make_interval(secs=>$6::int) ELSE available_at END,
        dispatch_started_at=CASE WHEN $3='QUEUED' THEN NULL ELSE dispatch_started_at END,
        lease_token=NULL,lease_until=NULL,updated_at=now()
       WHERE id=$1 AND lease_token=$2 AND state='SENDING'
         AND lease_until>clock_timestamp()`,
      [notice.id, notice.lease_token, state, reason, messageId, retrySeconds],
    ));
  }
}
