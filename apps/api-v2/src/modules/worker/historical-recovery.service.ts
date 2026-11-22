import { Inject, Injectable } from '@nestjs/common';
import {
  orderCopyPresentation,
  recoveryNotificationEligibility,
  recoveryNotificationKeyboard,
  recoveryNotificationText,
  TelegramPrivateTransport,
  type DeliveryResult,
} from '@sumistore/fulfillment';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { WorkerWriteDatabaseService } from '../../common/database/worker-write-database.service.js';

type Notice = {
  id: string;
  ownerId: string;
  publicCode: string;
  title: string;
  reasonCode: string;
  rejectionReason?: string;
  support?: string;
  leaseToken: string;
  attempts: number;
};
const attemptsLimit = 5;
const workerRetired = `EXISTS(
  SELECT 1 FROM fulfillment_runtime_control
  WHERE singleton AND (worker_ready_until IS NULL OR worker_ready_until<=clock_timestamp())
)`;

@Injectable()
export class HistoricalRecoveryService {
  private readonly transport: TelegramPrivateTransport | undefined;

  constructor(
    @Inject(API_V2_CONFIG) config: ApiV2Config,
    @Inject(WorkerWriteDatabaseService) private readonly writer: WorkerWriteDatabaseService,
  ) {
    if (config.API_V2_TELEGRAM_HISTORICAL_RECOVERY_ENABLED && config.API_V2_TELEGRAM_BOT_TOKEN)
      this.transport = new TelegramPrivateTransport(config.API_V2_TELEGRAM_BOT_TOKEN);
  }

  async tick(assertLease: (db: ReadExecutor) => Promise<void>) {
    const transport = this.transport;
    if (!transport) return;
    await this.writer.transaction(async (db) => {
      await assertLease(db);
      await db.query(
        `WITH expired AS (
           SELECT id FROM recovery_notifications WHERE state='SENDING'
             AND lease_expires_at<=clock_timestamp() AND ${workerRetired}
           ORDER BY lease_expires_at,id LIMIT 25 FOR UPDATE SKIP LOCKED
         )
         UPDATE recovery_notifications n SET
           state=CASE WHEN dispatch_started_at IS NOT NULL THEN 'UNKNOWN'
                      WHEN attempts>=$1 THEN 'FAILED' ELSE 'PENDING' END,
           last_error_code='LEASE_EXPIRED',lease_token=NULL,lease_expires_at=NULL
         FROM expired WHERE n.id=expired.id`,
        [attemptsLimit],
      );
      await db.query(
        `WITH stale AS (
           SELECT n.id,CASE WHEN o.fulfillment_state='DELIVERED' THEN 'STALE_DELIVERED'
             WHEN o.owner_telegram_snapshot IS NULL OR
               o.owner_telegram_snapshot IS DISTINCT FROM c.telegram_user_id OR
               o.owner_telegram_snapshot !~ '^[1-9][0-9]{0,15}$' THEN 'RECIPIENT_REVIEW_REQUIRED'
             WHEN n.attempts>=$1 THEN 'MAX_ATTEMPTS'
             ELSE 'STALE_REFUND_STATUS' END AS reason
           FROM recovery_notifications n JOIN orders o ON o.id=n.order_id
           JOIN customers c ON c.id=o.customer_id LEFT JOIN refund_requests r ON r.order_id=o.id
           WHERE n.state='PENDING' AND ${workerRetired} AND (
             o.fulfillment_state='DELIVERED' OR o.owner_telegram_snapshot IS NULL OR
             o.owner_telegram_snapshot IS DISTINCT FROM c.telegram_user_id OR
             o.owner_telegram_snapshot !~ '^[1-9][0-9]{0,15}$' OR n.attempts>=$1 OR
             (r.status IS NOT NULL AND n.event IN (
               'P17_REFUND_REQUESTED','P17_REFUND_REVIEW','P17_REFUND_RECONCILE',
               'P17_REFUND_PENDING_CONFIRMATION','P17_REFUND_REJECTED','P17_REFUND_REFUNDED'
             ) AND CASE WHEN n.event='P17_REFUND_RECONCILE' THEN r.status<>'REVIEW'
                        ELSE n.event<>'P17_REFUND_'||r.status END)
           )
           ORDER BY n.created_at,n.id LIMIT 25 FOR UPDATE OF n SKIP LOCKED
         )
         UPDATE recovery_notifications n SET state='FAILED',last_error_code=stale.reason
         FROM stale WHERE n.id=stale.id`,
        [attemptsLimit],
      );
    });
    const notice = await this.writer.transaction(async (db) => {
      await assertLease(db);
      return this.claim(db);
    });
    if (!notice) return;
    const text = recoveryNotificationText(notice, notice.support ?? undefined);
    let result: DeliveryResult;
    try {
      result = await transport.sendPrivate({
        ownerId: notice.ownerId,
        text,
        ...orderCopyPresentation(text, notice.publicCode),
        replyMarkup: recoveryNotificationKeyboard(notice.publicCode, notice.reasonCode),
        dedupeMarker: `recovery:${notice.id}`,
        disableLinkPreviews: true,
      });
    } catch {
      result = { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
    }
    await this.writer.transaction(async (db) => {
      await assertLease(db);
      await this.finish(db, notice, result);
    });
  }

  private async claim(db: ReadExecutor) {
    return (await db.query<Notice>(
      `WITH candidate AS (
         SELECT n.id,o.owner_telegram_snapshot AS recipient,o.public_code,o.product_title_snapshot,
           (SELECT r.rejection_reason FROM refund_requests r WHERE r.order_id=o.id) AS rejection_reason
         FROM recovery_notifications n JOIN orders o ON o.id=n.order_id
         JOIN customers c ON c.id=o.customer_id
         WHERE n.state='PENDING' AND n.next_attempt_at<=clock_timestamp() AND n.attempts<$1
           AND ${workerRetired} AND (${recoveryNotificationEligibility})
         ORDER BY n.created_at,n.id LIMIT 1 FOR UPDATE OF n SKIP LOCKED
       )
       UPDATE recovery_notifications n SET state='SENDING',attempts=n.attempts+1,
         lease_token=gen_random_uuid(),lease_expires_at=clock_timestamp()+interval '90 seconds',
         recipient_telegram_snapshot=c.recipient,dispatch_started_at=clock_timestamp()
       FROM candidate c WHERE n.id=c.id
       RETURNING n.id,n.attempts,n.lease_token AS "leaseToken",n.reason_code AS "reasonCode",
         c.recipient AS "ownerId",c.public_code AS "publicCode",c.product_title_snapshot AS title,
         c.rejection_reason AS "rejectionReason",
         (SELECT value->'values'->>'support.instructions' FROM settings WHERE key='bot_content_v1') AS support`,
      [attemptsLimit],
    )).rows[0];
  }

  private finish(db: ReadExecutor, notice: Notice, result: DeliveryResult) {
    const delay = result.kind === 'NOT_SENT' ? result.retryAfterSeconds : undefined;
    const retry = result.kind === 'NOT_SENT' && result.reason === 'RATE_LIMITED' &&
      notice.attempts < attemptsLimit && delay !== undefined && Number.isInteger(delay) && delay >= 1 && delay <= 3600;
    const state = result.kind === 'SENT' ? 'SENT' : result.kind === 'UNCERTAIN' ? 'UNKNOWN' : retry ? 'PENDING' : 'FAILED';
    const reason = result.kind === 'SENT' ? null : result.kind === 'UNCERTAIN' ? result.reason
      : retry ? 'TELEGRAM_429' : `TELEGRAM_${result.reason}`;
    return db.query(
      `UPDATE recovery_notifications SET state=$3,last_error_code=$4,telegram_message_id=$5,
         lease_token=NULL,lease_expires_at=NULL,
         sent_at=CASE WHEN $3='SENT' THEN now() ELSE sent_at END,
         dispatch_started_at=CASE WHEN $3='PENDING' THEN NULL ELSE dispatch_started_at END,
         next_attempt_at=CASE WHEN $6::int IS NULL THEN next_attempt_at ELSE now()+make_interval(secs=>$6) END
       WHERE id=$1 AND lease_token=$2 AND state='SENDING' AND lease_expires_at>clock_timestamp()`,
      [notice.id, notice.leaseToken, state, reason, result.kind === 'SENT' ? result.messageId : null, retry ? delay : null],
    );
  }
}
