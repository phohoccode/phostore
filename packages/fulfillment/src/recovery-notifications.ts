import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { PrivateDeliveryTransport, DeliveryResult } from './delivery.js';
import { assertIsolatedTestPool } from './boundary.js';
import { safeCredential } from '@sumistore/sumistore';
import { BotContentStore } from '@sumistore/customer';
import { orderCopyPresentation } from './delivery.js';
import { botButton, BOT_SUPPORT_TEXT } from '@sumistore/contracts';

// Use the existing cutover/backlog authorization and signed payment receipt.
const eligibility = `o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED'
  AND o.payment_mode='LIVE' AND o.sales_channel='TELEGRAM_QR'
  AND o.owner_telegram_snapshot=c.telegram_user_id
  AND o.owner_telegram_snapshot ~ '^[1-9][0-9]{0,15}$'
  AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations a WHERE a.order_id=o.id)
  AND EXISTS(SELECT 1 FROM fulfillment_runtime_control r WHERE r.singleton AND
    (o.created_at>=r.cutover_at OR EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations b WHERE b.order_id=o.id)))
  AND (
    (n.event='PAID_RECOVERY' AND EXISTS(SELECT 1 FROM reconciliation_cases rc WHERE rc.order_id=o.id AND rc.status='OPEN'))
    OR (n.event='P17_REFUND_REQUESTED' AND EXISTS(SELECT 1 FROM refund_requests rr WHERE rr.order_id=o.id AND rr.status='REQUESTED'))
    OR (n.event='P17_REFUND_REVIEW' AND EXISTS(SELECT 1 FROM refund_requests rr WHERE rr.order_id=o.id AND rr.status='REVIEW'))
    OR (n.event='P17_REFUND_RECONCILE' AND EXISTS(SELECT 1 FROM refund_requests rr WHERE rr.order_id=o.id AND rr.status='REVIEW'))
    OR (n.event='P17_REFUND_PENDING_CONFIRMATION' AND EXISTS(SELECT 1 FROM refund_requests rr WHERE rr.order_id=o.id AND rr.status='PENDING_CONFIRMATION'))
    OR (n.event='P17_REFUND_REJECTED' AND EXISTS(SELECT 1 FROM refund_requests rr WHERE rr.order_id=o.id AND rr.status='REJECTED'))
    OR (n.event='P17_REFUND_REFUNDED' AND EXISTS(SELECT 1 FROM refund_requests rr WHERE rr.order_id=o.id AND rr.status='REFUNDED'))
  )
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
  )`;

export type RecoveryNotificationConsumerOptions = {
  leaseSeconds?: number;
  maxAttempts?: number;
  cleanupIntervalSeconds?: number;
  log?: (event: Record<string, unknown>) => void;
};

type Notice = {
  id: string;
  orderId: string;
  publicCode: string;
  title: string;
  ownerId: string;
  reasonCode: string;
  attempts: number;
  leaseToken: string;
  rejectionReason?: string;
};

const safeText = (value: unknown, max: number) =>
  [...String(value ?? '')]
    .map((char) => (char.codePointAt(0)! <= 31 || char.codePointAt(0) === 127 ? ' ' : char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const safeTitle = (value: unknown) => {
  try {
    safeCredential(String(value ?? ''));
  } catch {
    return 'Sản phẩm';
  }
  const title = safeText(value, 180);
  return /https?:|www\.|password|passwd|api[_ -]?key|secret|token|zip/i.test(title)
    ? 'Sản phẩm'
    : title || 'Sản phẩm';
};

export function recoveryNotificationText(
  notice: Pick<Notice, 'publicCode' | 'title' | 'reasonCode' | 'rejectionReason'>,
  support = BOT_SUPPORT_TEXT,
) {
  const confirmedOutOfStock = [
    'OUT_OF_STOCK',
    'SUPPLIER_CONFIRMED_OUT_OF_STOCK',
    'INSUFFICIENT_QTY',
  ].includes(notice.reasonCode);
  const refundRequested = notice.reasonCode === 'REFUND_REQUESTED';
  const refundUpdates: Record<string, string> = {
    REFUND_REVIEW: 'Cửa hàng đang xem xét yêu cầu hoàn tiền. Chưa xác nhận tiền đã hoàn lại.',
    REFUND_RECONCILE:
      'Cửa hàng đang đối soát với nhà cung cấp để xác định tình trạng đơn. Chưa xác nhận tiền đã hoàn lại.',
    REFUND_PENDING_CONFIRMATION:
      'Khoản hoàn đang chờ xác minh. Chưa xác nhận hoàn tiền thành công.',
    REFUND_REJECTED:
      'Yêu cầu hoàn tiền chưa được chấp thuận. Vui lòng liên hệ hỗ trợ để được giải thích.',
    REFUND_REFUNDED:
      'Khoản hoàn tiền đã được xác minh và ghi nhận thành công. Vui lòng kiểm tra tài khoản nhận tiền.',
  };
  const refundUpdate = refundUpdates[notice.reasonCode];
  return [
    refundRequested
      ? '💸 Đã tiếp nhận yêu cầu hoàn tiền'
      : refundUpdate
        ? '💸 Cập nhật yêu cầu hoàn tiền'
        : '⚠️ Đơn hàng đang chờ xử lý',
    '',
    `Mã đơn: ${safeText(notice.publicCode, 64)}`,
    `Sản phẩm: ${safeTitle(notice.title)}`,
    'Trạng thái thanh toán: Đã thanh toán',
    '',
    refundUpdate ??
      (refundRequested
        ? 'Cửa hàng đã ghi nhận yêu cầu và sẽ kiểm tra tình trạng đơn. Đây chưa phải là xác nhận đã hoàn tiền.'
        : confirmedOutOfStock
          ? 'Nhà cung cấp hiện hết hàng. Cửa hàng đang kiểm tra và sẽ cập nhật khi có kết quả.'
          : 'Nhà cung cấp chưa xác nhận khả năng cung cấp. Đơn hàng đã thanh toán nhưng chưa giao; kết quả mua hàng chưa được xác minh. Cửa hàng đang kiểm tra và sẽ cập nhật khi có kết quả.'),
    ...(notice.reasonCode === 'REFUND_REJECTED' && notice.rejectionReason
      ? [`Lý do: ${safeText(notice.rejectionReason, 500)}`]
      : []),
    '',
    'Bạn không cần thanh toán thêm.',
    safeText(support, 600),
  ].join('\n');
}

export function recoveryNotificationKeyboard(publicCode: string, reasonCode: string) {
  return {
    inline_keyboard: [
      [botButton('copy', '📋 Sao chép mã đơn', { copy_text: { text: publicCode } })],
      [
        botButton('order', '🔎 Kiểm tra trạng thái', {
          callback_data: `notice:ordercheck:${publicCode}`,
        }),
      ],
      ...(!reasonCode.startsWith('REFUND_')
        ? [
            [
              botButton('refund', '💸 Gửi yêu cầu hoàn tiền', {
                callback_data: `notice:refundrequest:${publicCode}`,
              }),
            ],
          ]
        : []),
      [botButton('open', '📄 Mở đơn', { callback_data: `notice:orderopen:${publicCode}` })],
      [botButton('support', '💬 Hỗ trợ', { callback_data: 'notice:support' })],
    ],
  };
}

export class RecoveryNotificationConsumer {
  private lastMetricsAt = 0;
  private readonly leaseSeconds: number;
  private readonly maxAttempts: number;
  private readonly cleanupIntervalMs: number;
  private lastCleanupAt = 0;
  private readonly log: (event: Record<string, unknown>) => void;
  constructor(
    private readonly pool: Pool,
    private readonly transport: PrivateDeliveryTransport,
    options: RecoveryNotificationConsumerOptions = {},
  ) {
    this.leaseSeconds = options.leaseSeconds ?? 90;
    this.maxAttempts = options.maxAttempts ?? 5;
    const cleanupIntervalSeconds = options.cleanupIntervalSeconds ?? 60;
    this.cleanupIntervalMs = cleanupIntervalSeconds * 1000;
    this.log =
      options.log ?? ((event) => console.log(JSON.stringify({ service: 'worker', ...event })));
    if (!Number.isInteger(this.leaseSeconds) || this.leaseSeconds < 15 || this.leaseSeconds > 300)
      throw new Error('INVALID_RECOVERY_NOTIFICATION_LEASE');
    if (!Number.isInteger(this.maxAttempts) || this.maxAttempts < 1 || this.maxAttempts > 20)
      throw new Error('INVALID_RECOVERY_NOTIFICATION_ATTEMPTS');
    if (
      !Number.isInteger(cleanupIntervalSeconds) ||
      cleanupIntervalSeconds < 1 ||
      cleanupIntervalSeconds > 3600
    )
      throw new Error('INVALID_RECOVERY_NOTIFICATION_CLEANUP_INTERVAL');
  }

  async tick(): Promise<boolean> {
    if (this.transport.mode === 'INTERCEPTED_TEST') await assertIsolatedTestPool(this.pool);
    else if (process.env.PURCHASE_RUNTIME_MODE !== 'live')
      throw new Error('RECOVERY_LIVE_DISABLED');
    await this.metrics();
    const leaseToken = cryptoRandomUuid();
    const runCleanup = Date.now() - this.lastCleanupAt >= this.cleanupIntervalMs;
    const notice = await this.claim(leaseToken, runCleanup);
    if (runCleanup) this.lastCleanupAt = Date.now();
    if (!notice) return false;
    if (!(await this.startDispatch(notice))) {
      await this.pool.query(
        `UPDATE recovery_notifications SET state='FAILED',last_error_code='ELIGIBILITY_CHANGED',lease_token=NULL,lease_expires_at=NULL
         WHERE id=$1 AND state='SENDING' AND lease_token=$2`,
        [notice.id, notice.leaseToken],
      );
      this.log({
        event: 'recovery_notification_skipped',
        notificationId: notice.id,
        reason: 'ELIGIBILITY_CHANGED',
      });
      return true;
    }
    const started = Date.now();
    let result: DeliveryResult;
    try {
      const content = await new BotContentStore(this.pool).read();
      const support = content.fields.find((field) => field.key === 'support.instructions');
      const text = recoveryNotificationText(
        notice,
        support?.overridden ? support.value : undefined,
      );
      result = await this.transport.sendPrivate({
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
    const state = await this.finish(notice, result);
    this.log({
      event: 'recovery_notification_result',
      notificationId: notice.id,
      publicCode: notice.publicCode,
      state,
      attempt: notice.attempts,
      leaseToken: notice.leaseToken,
      durationMs: Date.now() - started,
      failureCode: result.kind === 'SENT' ? undefined : result.reason,
    });
    return true;
  }

  private async claim(leaseToken: string, runCleanup: boolean): Promise<Notice | null> {
    if (runCleanup) await this.cleanup();
    const result = await this.pool.query(
      `WITH candidate AS (
        SELECT n.id, o.id AS order_id, o.public_code, o.product_title_snapshot,
               o.owner_telegram_snapshot, n.reason_code,
               (SELECT rr.rejection_reason FROM refund_requests rr WHERE rr.order_id=o.id) AS rejection_reason
        FROM recovery_notifications n
        JOIN orders o ON o.id=n.order_id JOIN customers c ON c.id=o.customer_id
          WHERE n.state='PENDING' AND n.event IN ('PAID_RECOVERY','P17_REFUND_REQUESTED','P17_REFUND_REVIEW','P17_REFUND_RECONCILE','P17_REFUND_PENDING_CONFIRMATION','P17_REFUND_REJECTED','P17_REFUND_REFUNDED') AND n.next_attempt_at<=now() AND n.attempts<$1
          AND ${eligibility}
        ORDER BY n.created_at,n.id FOR UPDATE OF n SKIP LOCKED LIMIT 1
      )
      UPDATE recovery_notifications n SET state='SENDING',lease_token=$2,dispatch_started_at=NULL,
        recipient_telegram_snapshot=c.owner_telegram_snapshot,
        lease_expires_at=now()+make_interval(secs=>$3),attempts=n.attempts+1
      FROM candidate c WHERE n.id=c.id
      RETURNING c.id,c.order_id,c.reason_code,n.attempts,c.public_code,c.product_title_snapshot,
        c.owner_telegram_snapshot,c.rejection_reason`,
      [this.maxAttempts, leaseToken, this.leaseSeconds],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      orderId: String(row.order_id),
      publicCode: String(row.public_code),
      title: String(row.product_title_snapshot ?? 'Sản phẩm'),
      ownerId: String(row.owner_telegram_snapshot),
      reasonCode: String(row.reason_code),
      attempts: Number(row.attempts),
      leaseToken,
      ...(row.rejection_reason ? { rejectionReason: String(row.rejection_reason) } : {}),
    };
  }

  private async cleanup(): Promise<void> {
    await this.pool.query(
      `UPDATE recovery_notifications SET state=CASE WHEN dispatch_started_at IS NULL THEN 'PENDING' ELSE 'UNKNOWN' END,
       last_error_code='LEASE_EXPIRED',lease_token=NULL,lease_expires_at=NULL
       WHERE state='SENDING' AND lease_expires_at<now()`,
    );
    await this.pool.query(
      `UPDATE recovery_notifications n SET state='FAILED',last_error_code=CASE
        WHEN o.fulfillment_state='DELIVERED' THEN 'STALE_DELIVERED' ELSE 'RECIPIENT_REVIEW_REQUIRED' END
       FROM orders o JOIN customers c ON c.id=o.customer_id WHERE n.order_id=o.id AND n.state='PENDING'
       AND (o.fulfillment_state='DELIVERED' OR o.owner_telegram_snapshot IS DISTINCT FROM c.telegram_user_id
         OR o.owner_telegram_snapshot IS NULL OR o.owner_telegram_snapshot !~ '^[1-9][0-9]{0,15}$')`,
    );
    await this.pool.query(
      `UPDATE recovery_notifications n SET state='FAILED',last_error_code='STALE_REFUND_STATUS'
       FROM refund_requests r WHERE n.order_id=r.order_id AND n.state='PENDING'
         AND n.event IN ('P17_REFUND_REQUESTED','P17_REFUND_REVIEW','P17_REFUND_RECONCILE','P17_REFUND_PENDING_CONFIRMATION','P17_REFUND_REJECTED','P17_REFUND_REFUNDED')
         AND CASE WHEN n.event='P17_REFUND_RECONCILE' THEN r.status<>'REVIEW'
           ELSE n.event <> 'P17_REFUND_' || r.status END`,
    );
    await this.pool.query(
      `UPDATE recovery_notifications SET state='FAILED',last_error_code='MAX_ATTEMPTS',lease_token=NULL,lease_expires_at=NULL
       WHERE state='PENDING' AND attempts >= $1`,
      [this.maxAttempts],
    );
  }

  private async startDispatch(notice: Notice): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE recovery_notifications n SET dispatch_started_at=now()
       FROM orders o JOIN customers c ON c.id=o.customer_id
       WHERE o.id=n.order_id AND n.id=$1 AND n.state='SENDING' AND n.lease_token=$2
         AND n.lease_expires_at>now() AND n.dispatch_started_at IS NULL
         AND n.recipient_telegram_snapshot=o.owner_telegram_snapshot AND ${eligibility}
       RETURNING n.id`,
      [notice.id, notice.leaseToken],
    );
    return Boolean(result.rowCount);
  }

  private async finish(notice: Notice, result: DeliveryResult) {
    if (result.kind === 'SENT') {
      const updated = await this.pool.query(
        `UPDATE recovery_notifications SET state='SENT',sent_at=now(),telegram_message_id=$3,
          lease_token=NULL,lease_expires_at=NULL,last_error_code=NULL
         WHERE id=$1 AND state='SENDING' AND lease_token=$2`,
        [notice.id, notice.leaseToken, result.messageId],
      );
      return updated.rowCount ? 'SENT' : 'LEASE_LOST';
    }
    if (result.kind === 'UNCERTAIN') {
      const updated = await this.pool.query(
        `UPDATE recovery_notifications SET state='UNKNOWN',last_error_code=$3,lease_token=NULL,lease_expires_at=NULL
         WHERE id=$1 AND state='SENDING' AND lease_token=$2`,
        [notice.id, notice.leaseToken, result.reason],
      );
      return updated.rowCount ? 'UNKNOWN' : 'LEASE_LOST';
    }
    if (
      result.reason === 'RATE_LIMITED' &&
      notice.attempts < this.maxAttempts &&
      Number.isSafeInteger(result.retryAfterSeconds) &&
      result.retryAfterSeconds! >= 1 &&
      result.retryAfterSeconds! <= 3600
    ) {
      const delay = result.retryAfterSeconds!;
      const updated = await this.pool.query(
        `UPDATE recovery_notifications SET state='PENDING',next_attempt_at=now()+make_interval(secs=>$3),
          last_error_code='TELEGRAM_429',lease_token=NULL,lease_expires_at=NULL,dispatch_started_at=NULL
         WHERE id=$1 AND state='SENDING' AND lease_token=$2`,
        [notice.id, notice.leaseToken, delay],
      );
      return updated.rowCount ? 'PENDING' : 'LEASE_LOST';
    }
    const updated = await this.pool.query(
      `UPDATE recovery_notifications SET state='FAILED',last_error_code=$3,lease_token=NULL,lease_expires_at=NULL
       WHERE id=$1 AND state='SENDING' AND lease_token=$2`,
      [notice.id, notice.leaseToken, `TELEGRAM_${result.reason}`],
    );
    return updated.rowCount ? 'FAILED' : 'LEASE_LOST';
  }

  private async metrics() {
    if (Date.now() - this.lastMetricsAt < 60000) return;
    const result = await this.pool.query(`SELECT
      count(*) FILTER(WHERE state='PENDING')::int AS pending,
      count(*) FILTER(WHERE state='SENT')::int AS sent,
      count(*) FILTER(WHERE state='FAILED')::int AS failed,
      count(*) FILTER(WHERE state='UNKNOWN')::int AS unknown,
      count(*) FILTER(WHERE state='PENDING' AND next_attempt_at>now())::int AS retry_scheduled,
      coalesce(extract(epoch FROM now()-min(created_at) FILTER(WHERE state='PENDING')),0)::float AS oldest_pending_seconds
      FROM recovery_notifications`);
    this.log({ event: 'recovery_notification_heartbeat', enabled: true, ...result.rows[0] });
    this.lastMetricsAt = Date.now();
  }
}

function cryptoRandomUuid() {
  return randomUUID();
}
