import type { PaymentStatus, PaymentView } from '@sumistore/contracts';
import { BOT_SUPPORT_TEXT } from '@sumistore/contracts';
import { randomUUID } from 'node:crypto';
import type { PaymentRepository } from './payment-repository.js';
import { select } from './payment-shared.js';
export async function recoveryNotifications(
  repo: PaymentRepository,
  send: (userId: string, text: string) => Promise<void>,
) {
  const token = randomUUID();
  const notice = (
    await repo.pool.query(
      `WITH candidate AS (
      SELECT n.id FROM recovery_notifications n JOIN orders o ON o.id=n.order_id
      JOIN customers c ON c.id=o.customer_id
      WHERE (n.state='PENDING' OR (n.state='SENDING' AND n.lease_expires_at<now()))
      AND n.next_attempt_at<=now() AND o.payment_state='PAID' AND o.fulfillment_state<>'DELIVERED'
      AND o.payment_mode=$1 AND o.sales_channel='TELEGRAM_QR'
      AND o.owner_telegram_snapshot=c.telegram_user_id AND o.owner_telegram_snapshot ~ '^[1-9][0-9]{0,15}$'
      AND ($2::boolean=false OR o.owner_telegram_snapshot=ANY($3::text[]))
      ORDER BY n.created_at FOR UPDATE OF n SKIP LOCKED LIMIT 1
    ) UPDATE recovery_notifications n SET state='SENDING',lease_token=$4,
      lease_expires_at=now()+interval '90 seconds',attempts=attempts+1 FROM candidate c, orders o
      WHERE n.id=c.id AND o.id=n.order_id RETURNING n.id,n.reason_code,o.public_code,o.owner_telegram_snapshot`,
      [repo.mode(), repo.mode() === 'TEST', repo.options.testUserIds, token],
    )
  ).rows[0];
  if (!notice) return;
  const confirmedOos = [
    'OUT_OF_STOCK',
    'SUPPLIER_CONFIRMED_OUT_OF_STOCK',
    'INSUFFICIENT_QTY',
  ].includes(notice.reason_code);
  const text = `📦 Cập nhật đơn ${notice.public_code}\n\nThanh toán: Đã xác nhận\n${confirmedOos ? 'Nguồn hàng tạm hết; cửa hàng đang kiểm tra.' : 'Việc mua/giao hàng đang cần kiểm tra; kết quả nhà cung cấp chưa được xác minh.'}\n\nBạn không cần thanh toán lại.\n${BOT_SUPPORT_TEXT}`;
  try {
    await send(String(notice.owner_telegram_snapshot), text);
    await repo.pool.query(
      "UPDATE recovery_notifications SET state='SENT',sent_at=now(),lease_token=NULL,lease_expires_at=NULL,last_error_code=NULL WHERE id=$1 AND lease_token=$2",
      [notice.id, token],
    );
  } catch {
    await repo.pool.query(
      "UPDATE recovery_notifications SET state='PENDING',next_attempt_at=now()+make_interval(secs=>LEAST(3600,30*attempts)),last_error_code='TELEGRAM_NOTICE_FAILED',lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2",
      [notice.id, token],
    );
  }
}

export async function notifications(
  repo: PaymentRepository,
  send: (userId: string, view: PaymentView) => Promise<void>,
) {
  // One consumer at a time; ambiguous send crash may repeat an informational notification, never a purchase.
  await repo.tx(async (c) => {
    const rows = (
      await c.query(
        `${select.replace(
          'SELECT i.*',
          'SELECT n.id AS notification_id,n.status AS notification_status,i.*',
        )} JOIN payment_notifications n ON n.intent_id=i.id
         WHERE n.sent_at IS NULL AND i.sales_channel='TELEGRAM_QR' AND i.mode=$1
           AND ($2::boolean=false OR o.owner_telegram_snapshot=ANY($3::text[]))
         ORDER BY n.created_at LIMIT 50 FOR UPDATE OF n SKIP LOCKED`,
        [repo.mode(), repo.mode() === 'TEST' || repo.options.botTestMode, repo.options.testUserIds],
      )
    ).rows;
    for (const row of rows) {
      const notificationId = String(row.notification_id);
      const notificationStatus = String(row.notification_status);
      if (notificationStatus !== String(row.status)) {
        await c.query('UPDATE payment_notifications SET sent_at=now() WHERE id=$1', [
          notificationId,
        ]);
        continue;
      }
      if (!/^[0-9]{1,16}$/.test(String(row.owner_telegram_snapshot))) continue;
      await send(String(row.owner_telegram_snapshot), {
        ...repo.view(row),
        status: notificationStatus as PaymentStatus,
      });
      await c.query('UPDATE payment_notifications SET sent_at=now() WHERE id=$1', [notificationId]);
    }
  });
}
