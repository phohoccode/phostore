import { z } from 'zod';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { PaymentV2Error } from '../../common/filters/http-errors.js';
import { money, timestamp } from '../catalog/catalog-read.model.js';

export const emptyPaymentBody = z.object({}).strict();
export const paymentColumns =
  'id,checkout_intent_id,customer_id,amount_vnd,currency,status,provider_link_id,merchant_fingerprint,order_code,description,receipt_hash,needs_review,cancellation_state,cancellation_requested_at,cancellation_reason,expires_at,created_at';
export function nativeCaptureSql(payment: 'p' | 'v') {
  return `LATERAL (
    SELECT e.received_at,e.receipt_hash,e.amount_vnd FROM api_v2_payment_inbox e
    WHERE e.payment_id=${payment}.id AND e.receipt_hash=${payment}.receipt_hash AND e.result='PAID'
      AND e.signature_verified AND e.processed_at IS NOT NULL
      AND e.order_code=${payment}.order_code AND e.link_id=${payment}.provider_link_id
      AND e.merchant_fingerprint=${payment}.merchant_fingerprint
      AND e.amount_vnd=${payment}.amount_vnd AND e.currency='VND'
    ORDER BY e.received_at,e.event_key LIMIT 1
  ) capture ON true`;
}
export type PaymentRow = {
  id: string;
  checkout_intent_id: string;
  customer_id: string;
  amount_vnd: string;
  currency: string;
  status: string;
  provider_link_id: string | null;
  merchant_fingerprint: string;
  order_code: string;
  description: string;
  receipt_hash: string | null;
  needs_review: boolean;
  cancellation_state: 'NONE' | 'REQUESTED' | 'REJECTED' | 'CONFIRMED';
  cancellation_requested_at: Date | null;
  cancellation_reason: string | null;
  expires_at: Date;
  created_at: Date;
};
export function paymentDto(row: PaymentRow) {
  return {
    id: row.id,
    checkoutIntentId: row.checkout_intent_id,
    owner: 'API_V2',
    status: row.status,
    amountVnd: money(row.amount_vnd),
    currency: 'VND',
    needsReview: row.needs_review,
    cancellationState: row.cancellation_state,
    cancelAvailable:
      ['RESERVED', 'PENDING'].includes(row.status) && row.cancellation_state === 'NONE',
    paymentInstructionsAvailable: false,
    fulfillmentEnabled: false,
    expiresAt: timestamp(row.expires_at),
    createdAt: timestamp(row.created_at),
  };
}
export async function requirePaymentOwnership(db: ReadExecutor, merchant: string) {
  const control = (
    await db.query<{ allowed: boolean }>(
      `SELECT enabled AND owner='API_V2' AND merchant_fingerprint=$1
    AND webhook_path='/api/v2/payment/webhooks/payos' AND approval_reference IS NOT NULL AS allowed
    FROM api_v2_payment_runtime_control WHERE singleton`,
      [merchant],
    )
  ).rows[0];
  if (control?.allowed !== true) throw new PaymentV2Error('PAYMENT_DISABLED');
  // A merchant already handling V1 money cannot be silently adopted by V2.
  const existing = (
    await db.query(
      `SELECT 1 FROM (
    SELECT merchant_fingerprint FROM payment_intents WHERE merchant_fingerprint=$1
    UNION ALL SELECT merchant_fingerprint FROM payos_code_authority WHERE merchant_fingerprint=$1
  ) v1_merchant LIMIT 1`,
      [merchant],
    )
  ).rows[0];
  if (existing) throw new PaymentV2Error('PAYMENT_DISABLED');
}

export async function requireLivePaymentApproval(db: ReadExecutor, merchant: string) {
  const approval = await db.query(
    `SELECT 1 FROM api_v2_payment_runtime_control WHERE singleton
      AND enabled AND owner='API_V2' AND merchant_fingerprint=$1
      AND live_approval_reference IS NOT NULL AND live_cutover_at<=clock_timestamp()`,
    [merchant],
  );
  if (!approval.rows.length) throw new PaymentV2Error('PAYMENT_DISABLED');
}
export async function paymentAudit(
  db: ReadExecutor,
  id: string,
  action: string,
  subject: string | null = null,
  liveDispatch = false,
) {
  await db.query(
    `INSERT INTO audit_logs(actor_subject,action,aggregate_type,aggregate_id,metadata)
    VALUES($1,$2,'API_V2_PAYMENT',$3,jsonb_build_object('source','api-v2','owner','API_V2','liveDispatch',$4::boolean))`,
    [subject, action, id, liveDispatch],
  );
}
export async function paymentOutbox(
  db: ReadExecutor,
  id: string,
  kind: 'CREATE_LINK' | 'PAYMENT_CONFIRMED' | 'RECONCILE_REQUIRED',
  eventKey = '',
) {
  await db.query(
    `INSERT INTO api_v2_payment_outbox(id,payment_id,dedupe_key,kind)
    VALUES(gen_random_uuid(),$1,$2,$3) ON CONFLICT(dedupe_key) DO NOTHING`,
    [id, `${kind}:${id}:${eventKey}`, kind],
  );
}
