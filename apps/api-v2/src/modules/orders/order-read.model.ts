import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';

export const orderStatuses = [
  'CREATE_PENDING',
  'CREATE_UNKNOWN',
  'PENDING_PAYMENT',
  'PAID',
  'EXPIRED',
  'CANCELED',
  'CANCEL_PENDING',
  'PAYMENT_REVIEW',
  'FAILED',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'PURCHASED',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'DELIVERY_UNCERTAIN',
  'REFUND_PENDING',
  'REFUNDED',
  'UNKNOWN',
] as const;
const query = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().trim().max(200).optional(),
    status: z.enum([...orderStatuses, 'ATTENTION']).optional(),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .strict();
export const orderQuery = query.refine(
  (q) =>
    (q.page - 1) * q.limit <= 10000 &&
    (!q.from ||
      !q.to ||
      (Date.parse(q.from) < Date.parse(q.to) &&
        Date.parse(q.to) - Date.parse(q.from) <= 366 * 86400000)),
);
// Both audiences get the same safe filters; identity/customer IDs are never query parameters.
export const customerOrderQuery = query
  .extend({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .refine(
    (q) =>
      (q.page - 1) * q.limit <= 10000 &&
      (!q.from ||
        !q.to ||
        (Date.parse(q.from) < Date.parse(q.to) &&
          Date.parse(q.to) - Date.parse(q.from) <= 366 * 86400000)),
  );
export const idParam = z.object({ id: z.string().uuid() }).strict();
export type OrderQuery = z.infer<typeof query>;
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException();
  return result.data;
}
export type OrderRow = {
  id: string;
  public_code: string;
  customer_id: string;
  product_title: string | null;
  quantity: number;
  amount_vnd: string | number;
  created_at: Date | string;
  updated_at: Date | string;
  payment_status: string;
  purchase_state: string;
  fulfillment_state: string;
  refund_state: string;
  channel: string;
  mode: string;
  status: string;
  delivery_verified: boolean;
  delivery_channel: string | null;
  needs_attention: boolean;
};
const allowedPurchase = [
  'NOT_QUEUED',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'PURCHASED',
];
const allowedFulfillment = [
  'NOT_READY',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'DELIVERY_UNCERTAIN',
];
function normalized(value: string, allowed: readonly string[]) {
  return allowed.includes(value) ? value : 'UNKNOWN';
}
function integer(value: unknown): number {
  const n = Number(value);
  if (value === null || value === undefined || !Number.isSafeInteger(n) || n < 0)
    throw new ServiceUnavailableException();
  return n;
}
function iso(value: Date | string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new ServiceUnavailableException();
  return date.toISOString();
}
export function customerDto(row: OrderRow) {
  return {
    id: row.id,
    publicCode: row.public_code,
    productTitle: row.product_title,
    quantity: integer(row.quantity),
    amountVnd: integer(row.amount_vnd),
    currency: 'VND',
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    status: normalized(row.status, orderStatuses),
    paymentStatus: normalized(row.payment_status, [
      'CREATE_PENDING',
      'CREATE_UNKNOWN',
      'PENDING',
      'PAID',
      'EXPIRED',
      'CANCELED',
      'CANCEL_PENDING',
      'PAYMENT_REVIEW',
      'FAILED',
    ]),
    purchaseState: normalized(row.purchase_state, allowedPurchase),
    fulfillmentState:
      row.fulfillment_state === 'DELIVERED' && !row.delivery_verified
        ? 'UNKNOWN'
        : normalized(row.fulfillment_state, allowedFulfillment),
    refundState: normalized(row.refund_state, ['NONE', 'REFUND_PENDING', 'REFUNDED']),
    deliveryEvidence: row.delivery_verified
      ? 'VERIFIED'
      : row.fulfillment_state === 'DELIVERED'
        ? 'UNVERIFIED'
        : 'NOT_DELIVERED',
  };
}
export function adminDto(row: OrderRow) {
  return {
    ...customerDto(row),
    customerRef: `customer-${createHash('sha256').update(row.customer_id).digest('hex').slice(0, 12)}`,
    channel: normalized(row.channel, ['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE']),
    mode: normalized(row.mode, ['LIVE', 'TEST']),
    deliveryChannel: normalized(row.delivery_channel ?? 'UNKNOWN', ['WEBSITE', 'TELEGRAM']),
    needsAttention: row.needs_attention,
  };
}
export type TimelineRow = {
  id: string;
  source: string;
  state: string | null;
  created_at: Date | string;
};
export function timelineDto(row: TimelineRow) {
  const safeStates = [
    ...orderStatuses,
    'PENDING',
    'NOT_QUEUED',
    'NOT_READY',
    'SENT',
    'STARTED',
    'UNCERTAIN',
    'NONE',
  ];
  return {
    id: row.id,
    source: normalized(row.source, ['PAYMENT', 'PURCHASE', 'DELIVERY']),
    state: normalized(row.state ?? 'UNKNOWN', safeStates),
    createdAt: iso(row.created_at),
  };
}
