import type {
  AdminPaymentDetail,
  AdminPaymentListItem,
  PaymentEventSummary,
  PaymentHealth,
  PaymentMetrics,
  PaymentPage,
  PaymentStatus,
} from '@sumistore/contracts';
import { PLATFORM_POLICY } from '@sumistore/payos';
import type { PaymentRepository } from './payment-repository.js';
import {
  PAYMENT_REVIEW_SQL,
  PaymentError,
  Row,
  adminSelect,
  hash,
  mapAdminCustomer,
  paymentIntentStatus,
  paymentIntentStatusSql,
} from './payment-shared.js';
export function adminItem(
  repo: PaymentRepository,
  r: Row,
  role: 'admin' | 'owner' = 'admin',
): AdminPaymentListItem {
  const customer = mapAdminCustomer(r, role);
  const payosOrderCodeRaw = r.payos_order_code ?? r.order_code;
  const payosOrderCodeNum = payosOrderCodeRaw == null ? null : Number(payosOrderCodeRaw);
  const idempotentProcessed = r.inbox_exists === true ? r.inbox_processed_at != null : null;
  const signatureVerified =
    r.signature_verified === true ? true : r.signature_verified === false ? false : null;
  return {
    id: String(r.id),
    orderId: String(r.order_id),
    publicCode: String(r.public_code),
    title: String(r.product_title_snapshot),
    unitPriceVnd: Number(r.sale_price_snapshot_vnd),
    quantity: Number(r.quantity),
    amountVnd: Number(r.total_snapshot_vnd),
    expiresAt: new Date(r.payment_expires_at).toISOString(),
    status: paymentIntentStatus(r),
    mode: r.mode,
    policy: r.sales_channel === 'TELEGRAM_QR' ? PLATFORM_POLICY : 'NONE',
    ...(r.transfer_description ? { transferDescription: String(r.transfer_description) } : {}),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    payosOrderCode: Number.isSafeInteger(payosOrderCodeNum) ? payosOrderCodeNum : null,
    payosPaymentLinkId: r.payos_payment_link_id ? String(r.payos_payment_link_id) : null,
    safeTransactionRef: r.provider_transaction_id
      ? hash(String(r.provider_transaction_id)).slice(0, 16)
      : null,
    paidAt: r.received_at ? new Date(r.received_at).toISOString() : null,
    salesChannel:
      (r.sales_channel ?? r.order_sales_channel) === 'TELEGRAM_QR' ||
      (r.sales_channel ?? r.order_sales_channel) === 'TELEGRAM_STARS' ||
      (r.sales_channel ?? r.order_sales_channel) === 'WEBSITE'
        ? ((r.sales_channel ?? r.order_sales_channel) as
            'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE')
        : ('UNKNOWN' as const),
    customerRef: String(r.customer_id),
    customerDisplay: customer.customerDisplay,
    customerIdMasked: customer.customerIdMasked,
    signatureVerified,
    idempotentProcessed,
    reconciliationReason: r.review_event_kind
      ? String(r.review_event_kind)
      : r.status === 'FAILED'
        ? 'PAYMENT_CREATE_FAILED'
        : null,
    refundState:
      r.refund_state === 'NONE' ||
      r.refund_state === 'REFUND_PENDING' ||
      r.refund_state === 'REFUNDED'
        ? (r.refund_state as 'NONE' | 'REFUND_PENDING' | 'REFUNDED')
        : ('UNKNOWN' as const),
    needsReview: Boolean(r.needs_review),
  };
}

export async function list(
  repo: PaymentRepository,
  query: {
    page?: number;
    limit?: number;
    status?: PaymentStatus;
    attentionOnly?: boolean;
    search?: string | undefined;
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
    from?: string | undefined;
    to?: string | undefined;
    dateField?: 'createdAt' | 'paidAt' | undefined;
  } = {},
  role: 'admin' | 'owner' = 'admin',
): Promise<PaymentPage> {
  const page = query.page ?? 1,
    limit = query.limit ?? 25;
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 100000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new PaymentError('INVALID_QUERY', 400);
  const search = query.search?.trim() || null;
  const pattern = search ? `%${search}%` : null;
  const attentionOnly = Boolean(query.attentionOnly);
  const dateColumn = query.dateField === 'paidAt' ? 'p.received_at' : 'i.created_at';
  const values: unknown[] = [query.status ?? null, attentionOnly, pattern];
  const param = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const where: string[] = [
    `(${paymentIntentStatusSql}=$1 OR $1::text IS NULL)`,
    `(NOT $2::boolean OR ${PAYMENT_REVIEW_SQL})`,
    `($3::text IS NULL OR o.public_code ILIKE $3 OR COALESCE(o.product_title_snapshot,'') ILIKE $3 OR i.order_code::text ILIKE $3)`,
  ];
  if (query.channel === 'UNKNOWN') where.push('COALESCE(i.sales_channel,o.sales_channel) IS NULL');
  else if (query.channel)
    where.push(`COALESCE(i.sales_channel,o.sales_channel)=${param(query.channel)}::text`);
  if (query.from) where.push(`${dateColumn}>=${param(query.from)}::timestamptz`);
  if (query.to) where.push(`${dateColumn}<${param(query.to)}::timestamptz`);
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const limitParam = param(limit);
  const offsetParam = param((page - 1) * limit);
  const rows = (
    await repo.pool.query(
      `${adminSelect.replace('SELECT i.*', 'SELECT count(*) OVER()::int total_count,i.*')} ${whereSql} ORDER BY i.created_at DESC,i.id LIMIT ${limitParam} OFFSET ${offsetParam}`,
      values,
    )
  ).rows;
  const total = rows[0]
    ? Number(rows[0].total_count)
    : Number(
        (
          await repo.pool.query(
            `SELECT count(*) FROM payment_intents i JOIN orders o ON o.id=i.order_id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id ${whereSql}`,
            values.slice(0, -2),
          )
        ).rows[0]?.count ?? 0,
      );
  return {
    items: rows.map((r) => adminItem(repo, r, role)),
    page,
    limit,
    total,
  };
}

export async function detail(
  repo: PaymentRepository,
  id: string,
  role: 'admin' | 'owner' = 'admin',
): Promise<AdminPaymentDetail> {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new PaymentError('INVALID_ID', 400);
  const r = (await repo.pool.query(`${adminSelect} WHERE i.id=$1`, [id])).rows[0];
  if (!r) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
  const events = (
    await repo.pool.query(
      'SELECT * FROM payment_events WHERE intent_id=$1 ORDER BY created_at ASC,id ASC LIMIT 100',
      [id],
    )
  ).rows.map((e) => ({
    id: String(e.id),
    kind: String(e.kind),
    previousStatus: e.previous_status,
    nextStatus: e.next_status,
    referenceHash: e.reference_hash,
    createdAt: new Date(e.created_at).toISOString(),
  })) as PaymentEventSummary[];
  return {
    ...adminItem(repo, r, role),
    events,
    purchaseBlocked: true,
  };
}

export async function health(repo: PaymentRepository): Promise<PaymentHealth> {
  const r = (
    await repo.pool.query(
      'SELECT (SELECT count(*)::int FROM payment_event_inbox WHERE processed_at IS NULL) AS pending,max(created_at) AS last FROM payment_events',
    )
  ).rows[0]!;
  return {
    mode: repo.enabled ? repo.mode() : 'DISABLED',
    policy: repo.channel() === 'TELEGRAM_QR' ? PLATFORM_POLICY : 'NONE',
    liveEnabled: repo.enabled && repo.mode() === 'LIVE',
    pendingInbox: r.pending,
    lastEventAt: r.last ? new Date(r.last).toISOString() : null,
  };
}

export async function metrics(repo: PaymentRepository): Promise<PaymentMetrics> {
  const r = (
    await repo.pool.query(
      `SELECT
          count(*)::int AS total,
          count(*) FILTER(WHERE i.status='PAID')::int AS paid,
          COALESCE(sum(COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity)) FILTER(WHERE i.status='PAID'),0)::text AS amount,
          count(*) FILTER(WHERE i.status IN ('PENDING','CREATE_PENDING','CREATE_UNKNOWN'))::int AS pending,
          COALESCE(sum(COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity)) FILTER(WHERE i.status IN ('PENDING','CREATE_PENDING','CREATE_UNKNOWN')),0)::text AS pending_amount,
          count(*) FILTER(WHERE i.status='EXPIRED')::int AS expired,
          count(*) FILTER(WHERE i.status='CANCELED')::int AS canceled,
          count(*) FILTER(WHERE i.status='FAILED')::int AS failed,
          count(*) FILTER(WHERE ${PAYMENT_REVIEW_SQL})::int AS review
        FROM payment_intents i JOIN orders o ON o.id=i.order_id AND i.superseded_by IS NULL
        JOIN payments p ON p.id=i.payment_id`,
    )
  ).rows[0]!;
  const amount = Number(r.amount);
  const pendingAmount = Number(r.pending_amount);
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(pendingAmount))
    throw new PaymentError('METRICS_OUT_OF_RANGE', 500);
  return {
    currency: 'VND',
    mode: repo.enabled ? repo.mode() : 'DISABLED',
    totalCount: Number(r.total),
    paidCount: Number(r.paid),
    paidAmountVnd: amount,
    pendingCount: Number(r.pending),
    pendingAmountVnd: pendingAmount,
    expiredCount: Number(r.expired),
    canceledCount: Number(r.canceled),
    failedCount: Number(r.failed),
    reviewCount: Number(r.review),
  };
}
