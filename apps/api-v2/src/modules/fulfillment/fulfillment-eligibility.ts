import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { requirePaymentOwnership } from '../payments/payment.model.js';

export async function refundBlocksFulfillment(db: ReadExecutor, paymentId: string) {
  return (await db.query(
    `SELECT 1 FROM api_v2_refund_requests
     WHERE payment_id=$1 AND status IN ('PENDING_CONFIRMATION','REFUNDED')`,
    [paymentId],
  )).rows.length > 0;
}

export async function requirePaid(db: ReadExecutor, paymentId: string, customerId: string) {
  const row = (
    await db.query<{ merchant_fingerprint: string }>(
      `SELECT merchant_fingerprint FROM api_v2_payments
    WHERE id=$1 AND customer_id=$2 AND owner='API_V2' AND currency='VND' AND status='PAID'
      AND cancellation_state NOT IN ('REQUESTED','CONFIRMED') AND NOT needs_review FOR SHARE`,
      [paymentId, customerId],
    )
  ).rows[0];
  if (!row) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
  await requirePaymentOwnership(db, row.merchant_fingerprint);
  const verified = (
    await db.query(
      `SELECT 1 FROM api_v2_payments p JOIN api_v2_checkout_intents c ON c.id=p.checkout_intent_id
    WHERE p.id=$1 AND c.customer_id=p.customer_id AND c.total_vnd=p.amount_vnd AND c.owner='API_V2'
      AND EXISTS(SELECT 1 FROM api_v2_payment_inbox e WHERE e.payment_id=p.id AND e.result='PAID' AND e.signature_verified
        AND e.processed_at IS NOT NULL AND e.receipt_hash=p.receipt_hash AND e.merchant_fingerprint=p.merchant_fingerprint
        AND e.order_code=p.order_code AND e.link_id=p.provider_link_id AND e.amount_vnd=p.amount_vnd AND e.currency='VND')
      AND EXISTS(SELECT 1 FROM api_v2_payment_outbox o WHERE o.payment_id=p.id AND o.kind='PAYMENT_CONFIRMED')`,
      [paymentId],
    )
  ).rows[0];
  if (!verified) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
}
