import { z } from 'zod';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { timestamp } from '../catalog/catalog-read.model.js';

export const empty = z.object({}).strict();
export const deliveryRetryBody = z
  .object({ channel: z.enum(['WEBSITE', 'TELEGRAM']).default('WEBSITE') })
  .strict();
export const bindingSchema = z
  .object({
    supplierId: z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/),
    sourceId: z.string().uuid(),
    offerId: z.string().uuid().nullable(),
    externalProductId: z.string().min(1).max(200),
    costPriceVnd: z.number().int().safe().positive(),
    productType: z.enum(['account', 'slot', 'upgrade_account']),
    purchaseRequirements: z.record(z.string(), z.unknown()),
    metadata: z.object({ deliveryType: z.enum(['AUTO', 'MANUAL']).nullable().optional() }).strict(),
  })
  .strict();
export const evidenceSchema = z
  .object({
    eventId: z.string().uuid(),
    operationKey: z.string().min(1).max(200),
    supplierId: z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/),
    dispatchToken: z.string().uuid(),
    result: z.enum(['CONFIRMED', 'PENDING', 'FAILED', 'UNKNOWN']),
    providerReference: z.string().min(1).max(200).optional(),
    quantity: z.number().int().min(1).max(100).optional(),
    unitCostVnd: z.number().int().safe().positive().optional(),
    currency: z.literal('VND').optional(),
    deliveryItems: z.array(z.string().min(1).max(8192)).min(1).max(100).optional(),
  })
  .strict();
export type PurchaseRow = {
  id: string;
  payment_id: string;
  checkout_intent_id: string;
  customer_id: string;
  supplier_id: string;
  operation_key: string;
  quantity: number;
  unit_cost_vnd: string;
  total_cost_vnd: string;
  source_snapshot: unknown;
  state: string;
  needs_review: boolean;
  dispatch_token: string | null;
  dispatched_at: Date | null;
  confirmed_event_key: string | null;
  provider_reference_hash: string | null;
  poll_attempts?: number;
  poll_after?: Date | null;
  poll_enabled?: boolean;
  created_at: Date;
  updated_at: Date;
};
export function dto(p: PurchaseRow, deliveryAvailable = false, dispatchEnabled = false) {
  return {
    id: p.id,
    paymentId: p.payment_id,
    checkoutIntentId: p.checkout_intent_id,
    owner: 'API_V2',
    state: p.state,
    quantity: p.quantity,
    needsReview: p.needs_review,
    dispatchEnabled,
    deliveryAvailable,
    createdAt: timestamp(p.created_at),
    updatedAt: timestamp(p.updated_at),
  };
}
export async function gate(db: ReadExecutor, supplierId?: string) {
  const row = (
    await db.query<{ enabled: boolean }>(`SELECT enabled FROM api_v2_fulfillment_runtime_control
    WHERE singleton AND owner='API_V2' AND approval_reference IS NOT NULL`)
  ).rows[0];
  if (row?.enabled !== true) throw new FulfillmentV2Error('FULFILLMENT_DISABLED');
  if (
    supplierId &&
    !(
      await db.query(
        `SELECT 1 FROM api_v2_fulfillment_supplier_control
    WHERE supplier_id=$1 AND enabled AND approval_reference IS NOT NULL`,
        [supplierId],
      )
    ).rows.length
  )
    throw new FulfillmentV2Error('SUPPLIER_CAPABILITY_UNAVAILABLE');
}
export async function audit(
  db: ReadExecutor,
  id: string,
  action: string,
  subject: string | null = null,
  liveDispatch = false,
) {
  await db.query(
    `INSERT INTO audit_logs(actor_subject,action,aggregate_type,aggregate_id,metadata)
    VALUES($1,$2,'API_V2_PURCHASE',$3,jsonb_build_object('source','api-v2','liveDispatch',$4::boolean))`,
    [subject, action, id, liveDispatch],
  );
}
export async function outbox(
  db: ReadExecutor,
  id: string,
  kind: 'DISPATCH' | 'FULFILLMENT_CONFIRMED' | 'RECONCILE_REQUIRED',
  eventKey = '',
) {
  await db.query(
    `INSERT INTO api_v2_fulfillment_outbox(id,purchase_id,dedupe_key,kind)
    VALUES(gen_random_uuid(),$1,$2,$3) ON CONFLICT(dedupe_key) DO NOTHING`,
    [id, `${kind}:${id}:${eventKey}`, kind],
  );
}
