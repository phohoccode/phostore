import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  customerOrderPaymentState,
  customerOrderState,
  customerOrderStatusLabels,
  normalizeDeliveryChannel,
  normalizeSalesChannel,
  type AdminOrderDto,
} from '@sumistore/contracts';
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
const date = z.string().refine((value) => Number.isFinite(Date.parse(value)))
  .transform((value) => new Date(value).toISOString());
const query = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().trim().max(200).optional(),
    status: z.enum([...orderStatuses, 'ATTENTION']).optional(),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .strict();
const rangeCheck = (q: { page: number; limit: number; from?: string | undefined; to?: string | undefined }) =>
  (q.page - 1) * q.limit <= 10000 &&
  (!q.from || !q.to || (Date.parse(q.from) < Date.parse(q.to) &&
    Date.parse(q.to) - Date.parse(q.from) <= 366 * 86400000));
export const orderQuery = query.extend({
  dateField: z.enum(['createdAt', 'paidAt']).optional(),
  publicCode: z.string().trim().min(1).max(200).optional(),
  sort: z.enum(['createdAt', 'amountVnd']).optional(),
  direction: z.enum(['asc', 'desc']).optional(),
}).refine(rangeCheck);
const customerRawStates = [
  'PAYMENT_EXPIRED', 'PAYMENT_MISMATCH', 'PAYMENT_RECONCILING', 'PAYMENT_CANCELING',
  'PAYMENT_CANCELED', 'NOT_QUEUED', 'NOT_READY',
] as const;
export const customerPublicStates = [
  'PENDING_PAYMENT', 'CANCELING', 'CANCELED', 'PAID', 'PROCESSING', 'DELIVERED', 'EXPIRED', 'ATTENTION',
] as const;
export const customerOrderQuery = query.extend({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum([...orderStatuses, ...customerRawStates, ...customerPublicStates]).optional(),
}).refine(rangeCheck);
export const idParam = z.object({ id: z.string().uuid() }).strict();
export const orderReferenceParam = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).strict();
type AdminOrderQuery = z.infer<typeof orderQuery>;
export type OrderQuery = Omit<AdminOrderQuery, 'status'> & {
  status?: z.infer<typeof customerOrderQuery>['status'];
};
export function parse<T>(schema: z.ZodType<T>, input: unknown, errorCode = 'INVALID_REQUEST'): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException(errorCode);
  return result.data;
}
export type OrderRow = {
  id: string;
  public_code: string;
  customer_id: string;
  product_title: string | null;
  quantity: number;
  amount_vnd: string | number;
  captured_amount_vnd: string | number | null;
  created_at: Date | string;
  updated_at: Date | string;
  payment_status: string;
  payment_state: string;
  is_paid: boolean;
  paid_at: Date | string | null;
  canceled_at: Date | string | null;
  cancellation_reason: string | null;
  unit_price_vnd: string | number;
  expires_at: Date | string | null;
  delivery_format: string | null;
  delivery_metadata_snapshot: Record<string, unknown> | null;
  purchase_state: string;
  fulfillment_state: string;
  refund_state: string;
  refund_status: string;
  channel: string;
  mode: string;
  status: string;
  delivery_verified: boolean;
  artifact_available: boolean;
  delivery_channel: string | null;
  needs_attention: boolean;
  native_order: boolean;
  purchase_id: string | null;
  safe_reason_code?: string | null;
  can_retry_delivery?: boolean;
  can_manual_review?: boolean;
  delivered_at?: Date | string | null;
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
  const paymentState = customerOrderPaymentState(row.payment_state, row.payment_status);
  const state = customerOrderState({
    payment_state: paymentState,
    purchase_state: row.purchase_state,
    fulfillment_state: row.fulfillment_state === 'DELIVERED' && !row.delivery_verified
      ? 'NOT_READY' : row.fulfillment_state,
  });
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
    state,
    statusLabel: customerOrderStatusLabels[state],
    salesChannel: row.channel === 'UNKNOWN' ? null : row.channel,
    paymentState,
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
export function adminDto(row: OrderRow): AdminOrderDto & ReturnType<typeof customerDto> & { customerRef: string } {
  const order = customerDto(row);
  const salesChannel = normalizeSalesChannel(row.channel);
  const fulfillment = order.fulfillmentState;
  const mode = row.mode === 'LIVE' || row.mode === 'TEST' ? row.mode : 'UNKNOWN';
  const orderState = orderStatuses.find((status) => status === order.status) ?? 'UNKNOWN';
  const paymentStatus = [
    'CREATE_PENDING', 'CREATE_UNKNOWN', 'PENDING', 'PAID', 'EXPIRED',
    'CANCELED', 'CANCEL_PENDING', 'PAYMENT_REVIEW', 'FAILED',
  ] as const;
  const refundStates = ['NONE', 'REFUND_PENDING', 'REFUNDED'] as const;
  const purchaseStates = ['QUEUED', 'PURCHASING', 'RECONCILING', 'PURCHASE_FAILED', 'PURCHASED'] as const;
  const deliveryStates = ['DELIVERING', 'DELIVERED', 'DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'] as const;
  return {
    ...order,
    customerRef: `customer-${createHash('sha256').update(row.customer_id).digest('hex').slice(0, 12)}`,
    orderState,
    paidAt: row.paid_at ? iso(row.paid_at) : null,
    paymentStatus: paymentStatus.find((status) => status === order.paymentStatus) ?? 'UNKNOWN',
    channel: salesChannel,
    salesChannel,
    mode,
    purchaseStatus: order.purchaseState === 'NOT_QUEUED' ? 'NOT_STARTED'
      : purchaseStates.find((state) => state === order.purchaseState) ?? 'UNKNOWN',
    fulfillmentState: row.fulfillment_state,
    deliveryState: fulfillment === 'NOT_READY' ? 'NOT_STARTED'
      : deliveryStates.find((state) => state === fulfillment) ?? 'UNKNOWN',
    deliveryChannel: normalizeDeliveryChannel(row.delivery_channel),
    readyToDownload: row.artifact_available,
    refundState: refundStates.find((state) => state === order.refundState) ?? 'UNKNOWN',
    deliveryEvidence: order.deliveryEvidence === 'VERIFIED' || order.deliveryEvidence === 'UNVERIFIED'
      ? order.deliveryEvidence : 'NOT_DELIVERED',
    needsAttention: row.needs_attention,
    canceledAt: row.canceled_at ? iso(row.canceled_at) : null,
    cancellationReason: row.cancellation_reason,
  };
}
export type TimelineRow = {
  id: string;
  kind: string;
  previous_state: string | null;
  next_state: string | null;
  reason_code: string | null;
  reference_hash: string | null;
  source: string;
  created_at: Date | string;
  delivery_channel: string | null;
  attempt_no: number | null;
  part_no: number | null;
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
    'SENDING',
    'REQUEUED',
    'REQUESTED',
    'REVIEW',
    'RECONCILE',
    'PENDING_CONFIRMATION',
    'RECORD_MANUAL_REFUND',
    'REJECTED',
  ];
  return {
    id: row.id,
    kind: row.kind,
    previousState: row.previous_state,
    nextState: normalized(row.next_state ?? 'UNKNOWN', safeStates),
    reasonCode: row.reason_code,
    referenceHash: row.reference_hash,
    deliveryChannel: normalizeDeliveryChannel(row.delivery_channel),
    attemptNo: row.attempt_no === null ? null : Number(row.attempt_no),
    partNo: row.part_no === null ? null : Number(row.part_no),
    source: normalized(row.source, ['PAYMENT', 'PURCHASE', 'DELIVERY', 'REFUND']),
    createdAt: iso(row.created_at),
  };
}
