import { z } from 'zod';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { PaymentV2Error } from '../../common/filters/http-errors.js';
import { money, timestamp } from '../catalog/catalog-read.model.js';

export const emptyPaymentBody = z.object({}).strict();
export const paymentColumns =
  'id,checkout_intent_id,customer_id,amount_vnd,currency,status,provider_link_id,merchant_fingerprint,order_code,description,receipt_hash,needs_review,expires_at,created_at';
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
export async function paymentAudit(
  db: ReadExecutor,
  id: string,
  action: string,
  subject: string | null = null,
) {
  await db.query(
    `INSERT INTO audit_logs(actor_subject,action,aggregate_type,aggregate_id,metadata)
    VALUES($1,$2,'API_V2_PAYMENT',$3,'{"source":"api-v2","owner":"API_V2","liveDispatch":false}')`,
    [subject, action, id],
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
