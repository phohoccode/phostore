import { createHash } from 'node:crypto';

import { HttpException, NotFoundException } from '@nestjs/common';

import type { QueryResultRow as Row } from 'pg';

import type { ReadExecutor } from '../../common/database/database.service.js';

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
import { nativeCaptureSql } from '../payments/payment.model.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

const paymentIntentStatusSql = `(CASE WHEN i.status='PENDING' AND i.cancellation_state<>'NONE' THEN 'CANCEL_PENDING' ELSE i.status END)`;

const paymentIntentStatus = (r: Row): PaymentStatus =>
  r.status === 'PENDING' && r.cancellation_state !== 'NONE'
    ? 'CANCEL_PENDING'
    : (r.status as PaymentStatus);

const PAYMENT_REVIEW_SQL = `(i.status='PAYMENT_REVIEW' OR EXISTS(SELECT 1 FROM payment_receipt_reviews pr WHERE pr.intent_id=i.id AND pr.resolved_at IS NULL) OR (i.status='FAILED' AND o.refund_state<>'REFUNDED' AND NOT EXISTS(SELECT 1 FROM reconciliation_cases rc WHERE rc.order_id=o.id AND rc.status='RESOLVED')))`;

const historicalPayments = `FROM payment_intents i
  JOIN orders o ON o.id=i.order_id AND i.superseded_by IS NULL
  JOIN payments p ON p.id=i.payment_id`;

const adminSelect = `SELECT i.id,i.order_id,i.order_code,i.status,i.mode,i.sales_channel,
  i.cancellation_state,i.transfer_description,i.created_at,i.updated_at,o.public_code,
  o.sales_channel AS order_sales_channel,o.product_title_snapshot,o.sale_price_snapshot_vnd,
  o.total_snapshot_vnd,o.quantity,o.payment_expires_at,o.customer_id,o.refund_state,
  p.payos_order_code,p.payos_payment_link_id,p.provider_transaction_id,p.received_at,
  c.telegram_user_id,c.telegram_username,c.telegram_first_name,c.telegram_last_name,
  inbox.inbox_exists,inbox.signature_verified,inbox.processed_at AS inbox_processed_at,
  review_ev.kind AS review_event_kind,(${PAYMENT_REVIEW_SQL}) AS needs_review
  ${historicalPayments}
  LEFT JOIN customers c ON c.id=o.customer_id
  LEFT JOIN LATERAL (
    SELECT true AS inbox_exists,e.signature_verified,e.processed_at FROM payment_event_inbox e
    WHERE (p.provider_event_id IS NOT NULL AND e.event_key=p.provider_event_id) OR e.intent_id=i.id
    ORDER BY e.signature_verified DESC,e.processed_at DESC NULLS LAST,e.received_at DESC LIMIT 1
  ) inbox ON true
  LEFT JOIN LATERAL (
    SELECT pe.kind FROM payment_events pe WHERE pe.intent_id=i.id
      AND (pe.next_status='PAYMENT_REVIEW'
        OR pe.kind IN ('ADDITIONAL_PAYMENT','REFERENCE_REUSED','AMOUNT_MISMATCH','ASSOCIATION_MISMATCH'))
    ORDER BY pe.created_at DESC,pe.id DESC LIMIT 1
  ) review_ev ON true`;

export function maskTelegramId(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(Math.max(2, value.length - 4))}${value.slice(-2)}`;
}

function mapAdminCustomer(r: Row, role: 'admin' | 'owner' = 'admin') {
  const idShort = String(r.customer_id).slice(0, 8);
  if (role !== 'owner') {
    return { customerDisplay: `Customer #${idShort}`, customerIdMasked: null };
  }
  const first = r.telegram_first_name == null ? '' : String(r.telegram_first_name).trim();
  const last = r.telegram_last_name == null ? '' : String(r.telegram_last_name).trim();
  const username = r.telegram_username ? String(r.telegram_username) : null;
  const customerDisplay =
    first || last
      ? [first, last].filter(Boolean).join(' ')
      : username
        ? `@${username}`
        : `Customer #${idShort}`;
  return {
    customerDisplay,
    customerIdMasked: maskTelegramId(r.telegram_user_id ? String(r.telegram_user_id) : null),
  };
}

function adminItem(
  r: Row,
  role: 'admin' | 'owner' = 'admin',
): AdminPaymentListItem {
  const customer = mapAdminCustomer(r, role);
  const salesChannel =
    (r.sales_channel ?? r.order_sales_channel) === 'TELEGRAM_QR' ||
    (r.sales_channel ?? r.order_sales_channel) === 'TELEGRAM_STARS' ||
    (r.sales_channel ?? r.order_sales_channel) === 'WEBSITE'
      ? ((r.sales_channel ?? r.order_sales_channel) as
          | 'TELEGRAM_QR'
          | 'TELEGRAM_STARS'
          | 'WEBSITE')
      : ('UNKNOWN' as const);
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
    policy: salesChannel === 'TELEGRAM_QR' ? PLATFORM_POLICY : 'NONE',
    ...(r.transfer_description ? { transferDescription: String(r.transfer_description) } : {}),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    payosOrderCode: Number.isSafeInteger(payosOrderCodeNum) ? payosOrderCodeNum : null,
    payosPaymentLinkId: r.payos_payment_link_id ? String(r.payos_payment_link_id) : null,
    safeTransactionRef: r.provider_transaction_id
      ? hash(String(r.provider_transaction_id)).slice(0, 16)
      : (r.receipt_hash ? hash(String(r.receipt_hash)).slice(0, 16) : null),
    paidAt: r.received_at ? new Date(r.received_at).toISOString() : null,
    salesChannel,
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

const nativeStatus = `CASE WHEN v.status='PAID' THEN 'PAID'
  WHEN v.cancellation_state='CONFIRMED' THEN 'CANCELED'
  WHEN v.status='PAYMENT_REVIEW' OR v.needs_review THEN 'PAYMENT_REVIEW'
  WHEN v.cancellation_state<>'NONE' THEN 'CANCEL_PENDING'
  WHEN v.status='RESERVED' THEN 'CREATE_PENDING' ELSE v.status END`;
export const nativePaymentChannelSql = `CASE WHEN q.owner_telegram_snapshot IS NOT NULL THEN 'TELEGRAM_QR'
  WHEN EXISTS(SELECT 1 FROM api_v2_website_checkout_tokens k WHERE k.payment_id=v.id) THEN 'WEBSITE' END`;
const cancelReview = `(v.cancellation_state='REQUESTED' AND EXISTS (
  SELECT 1 FROM api_v2_payment_dispatches d WHERE d.payment_id=v.id AND d.operation='CANCEL_LINK' AND d.state='REVIEW'
))`;
const nativeReview = `(v.status='PAYMENT_REVIEW' OR v.needs_review OR ${cancelReview})`;
const nativePayments = `FROM api_v2_payments v
  JOIN api_v2_checkout_intents q ON q.id=v.checkout_intent_id AND q.customer_id=v.customer_id`;
const nativeAdminSelect = `SELECT v.id,v.id AS order_id,v.order_code,'V2-'||v.order_code AS public_code,
  v.customer_id,v.created_at,v.updated_at,v.mode,(${nativeStatus}) AS status,v.cancellation_state,
  (${nativePaymentChannelSql}) AS sales_channel,q.product_title_snapshot,q.unit_price_vnd AS sale_price_snapshot_vnd,
  v.amount_vnd AS total_snapshot_vnd,q.quantity,v.expires_at AS payment_expires_at,
  v.provider_link_id AS payos_payment_link_id,v.description AS transfer_description,capture.receipt_hash,
  capture.received_at,(inbox.signature_verified IS NOT NULL) AS inbox_exists,inbox.signature_verified,
  inbox.processed_at AS inbox_processed_at,c.telegram_user_id,c.telegram_username,c.telegram_first_name,c.telegram_last_name,
  (${nativeReview}) AS needs_review,
  CASE WHEN r.status='REFUNDED' THEN 'REFUNDED' WHEN r.status='PENDING_CONFIRMATION' THEN 'REFUND_PENDING'
    ELSE 'NONE' END AS refund_state,
  COALESCE((SELECT reason FROM api_v2_payment_reviews WHERE payment_id=v.id
    ORDER BY created_at DESC,event_key DESC LIMIT 1),
    CASE WHEN ${cancelReview} THEN 'CANCEL_REQUIRES_REVIEW' END) AS review_event_kind
  ${nativePayments}
  LEFT JOIN customers c ON c.id=v.customer_id
  LEFT JOIN api_v2_refund_requests r ON r.payment_id=v.id AND r.customer_id=v.customer_id
  LEFT JOIN ${nativeCaptureSql('v')}
  LEFT JOIN LATERAL (
    SELECT e.signature_verified,e.processed_at FROM api_v2_payment_inbox e
    WHERE e.payment_id=v.id OR (e.processed_at IS NULL AND e.order_code=v.order_code
      AND e.merchant_fingerprint=v.merchant_fingerprint)
    ORDER BY e.processed_at DESC NULLS LAST,e.received_at DESC,e.event_key LIMIT 1
  ) inbox ON true`;

export async function list(
  db: ReadExecutor,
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
  includeNative = false,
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
    throw new HttpException('INVALID_QUERY', 400);
  const search = query.search?.trim() || null;
  const pattern = search ? `%${search}%` : null;
  const attentionOnly = Boolean(query.attentionOnly);
  const dateColumn = query.dateField === 'paidAt' ? 'p.received_at' : 'i.created_at';
  const nativeDateColumn = query.dateField === 'paidAt' ? 'capture.received_at' : 'v.created_at';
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
  const nativeWhere = [
    `((${nativeStatus})=$1 OR $1::text IS NULL)`,
    `(NOT $2::boolean OR ${nativeReview})`,
    `($3::text IS NULL OR ('V2-'||v.order_code) ILIKE $3 OR q.product_title_snapshot ILIKE $3 OR v.order_code::text ILIKE $3)`,
  ];
  if (query.channel === 'UNKNOWN') {
    where.push('COALESCE(i.sales_channel,o.sales_channel) IS NULL');
    nativeWhere.push(`(${nativePaymentChannelSql}) IS NULL`);
  } else if (query.channel) {
    const channel = param(query.channel);
    where.push(`COALESCE(i.sales_channel,o.sales_channel)=${channel}::text`);
    nativeWhere.push(`(${nativePaymentChannelSql})=${channel}::text`);
  }
  if (query.from) {
    const from = param(query.from);
    where.push(`${dateColumn}>=${from}::timestamptz`);
    nativeWhere.push(`${nativeDateColumn}>=${from}::timestamptz`);
  }
  if (query.to) {
    const to = param(query.to);
    where.push(`${dateColumn}<${to}::timestamptz`);
    nativeWhere.push(`${nativeDateColumn}<${to}::timestamptz`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const limitParam = param(limit);
  const offsetParam = param((page - 1) * limit);
  if (includeNative) {
    const row = (await db.query<{ items: Row[]; total: number }>(
      `WITH matched AS (
         SELECT i.id,i.created_at,false AS native ${historicalPayments} ${whereSql}
         UNION ALL
         SELECT v.id,v.created_at,true ${nativePayments}
         ${query.dateField === 'paidAt' ? `LEFT JOIN ${nativeCaptureSql('v')}` : ''}
         WHERE ${nativeWhere.join(' AND ')}
       ), page AS (
         SELECT * FROM matched ORDER BY created_at DESC,id,native LIMIT ${limitParam} OFFSET ${offsetParam}
       ), items AS (
         SELECT a.id,a.created_at,false AS native,to_jsonb(a) AS record
         FROM page x CROSS JOIN LATERAL (${adminSelect} WHERE i.id=x.id AND NOT x.native) a
         UNION ALL
         SELECT a.id,a.created_at,true,to_jsonb(a)
         FROM page x CROSS JOIN LATERAL (${nativeAdminSelect} WHERE v.id=x.id AND x.native) a
       )
       SELECT (SELECT count(*)::integer FROM matched) AS total,
         COALESCE((SELECT jsonb_agg(record ORDER BY created_at DESC,id,native) FROM items),'[]'::jsonb) AS items`,
      values,
    )).rows[0]!;
    return { page, limit, total: row.total, items: row.items.map((item) => adminItem(item, role)) };
  }
  const rows = (
    await db.query(
      `${adminSelect.replace('SELECT i.id', 'SELECT count(*) OVER()::int total_count,i.id')} ${whereSql} ORDER BY i.created_at DESC,i.id LIMIT ${limitParam} OFFSET ${offsetParam}`,
      values,
    )
  ).rows;
  const total = rows[0]
    ? Number(rows[0].total_count)
    : Number(
        (
          await db.query(
            `SELECT count(*) ${historicalPayments} ${whereSql}`,
            values.slice(0, -2),
          )
        ).rows[0]?.count ?? 0,
      );
  return {
    items: rows.map((r) => adminItem(r, role)),
    page,
    limit,
    total,
  };
}

export async function detail(
  db: ReadExecutor,
  id: string,
  role: 'admin' | 'owner' = 'admin',
  includeNative = false,
): Promise<AdminPaymentDetail> {
  const native = includeNative
    ? (await db.query(`${nativeAdminSelect} WHERE v.id=$1`, [id])).rows[0]
    : undefined;
  const row = native ?? (await db.query(`${adminSelect} WHERE i.id=$1`, [id])).rows[0];
  if (!row) throw new NotFoundException('PAYMENT_NOT_FOUND');
  const events = (
    await db.query(
      native
        ? `SELECT id,substring(action FROM 16) AS kind,NULL::text AS previous_status,
            CASE action WHEN 'API_V2_PAYMENT_RESERVED' THEN 'CREATE_PENDING'
              WHEN 'API_V2_PAYMENT_LINK_CREATED' THEN 'PENDING'
              WHEN 'API_V2_PAYMENT_PAID' THEN 'PAID'
              WHEN 'API_V2_PAYMENT_CANCEL_REQUESTED' THEN 'CANCEL_PENDING'
              WHEN 'API_V2_PAYMENT_CANCEL_CONFIRMED' THEN 'CANCELED'
              WHEN 'API_V2_PAYMENT_PROVIDER_REVIEW' THEN 'PAYMENT_REVIEW'
              WHEN 'API_V2_PAYMENT_EXPIRED' THEN 'PAYMENT_REVIEW'
            END AS next_status,NULL::text AS reference_hash,created_at
          FROM audit_logs WHERE aggregate_type='API_V2_PAYMENT' AND aggregate_id=$1
          ORDER BY created_at,id LIMIT 100`
        : `SELECT id,kind,previous_status,next_status,reference_hash,created_at
           FROM payment_events WHERE intent_id=$1 ORDER BY created_at,id LIMIT 100`,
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
    ...adminItem(row, role),
    events,
    purchaseBlocked: true,
  };
}

export async function health(
  db: ReadExecutor,
  mode: PaymentHealth['mode'],
): Promise<PaymentHealth> {
  const includeNative = mode !== 'DISABLED';
  const nativePending = includeNative
    ? ' + (SELECT count(*) FROM api_v2_payment_inbox WHERE processed_at IS NULL)'
    : '';
  const nativeLast = includeNative
    ? `GREATEST(max(created_at),
        (SELECT max(created_at) FROM audit_logs WHERE aggregate_type='API_V2_PAYMENT'),
        (SELECT max(received_at) FROM api_v2_payment_inbox))`
    : 'max(created_at)';
  const nativePolicy = includeNative
    ? `EXISTS(SELECT 1 FROM payment_intents i JOIN orders o ON o.id=i.order_id
            WHERE i.superseded_by IS NULL AND COALESCE(i.sales_channel,o.sales_channel)='TELEGRAM_QR')
          OR EXISTS(SELECT 1 FROM api_v2_payments v
            JOIN api_v2_checkout_intents q ON q.id=v.checkout_intent_id AND q.customer_id=v.customer_id
            WHERE q.owner_telegram_snapshot IS NOT NULL)`
    : 'false';
  const r = (
    await db.query(
      `SELECT ((SELECT count(*) FROM payment_event_inbox WHERE processed_at IS NULL)
        ${nativePending})::int AS pending,${nativeLast} AS last,
        (${nativePolicy}) AS telegram_policy`,
    )
  ).rows[0]!;
  return {
    mode,
    policy: r.telegram_policy === true ? PLATFORM_POLICY : 'NONE',
    liveEnabled: mode === 'LIVE',
    pendingInbox: r.pending,
    lastEventAt: r.last ? new Date(r.last).toISOString() : null,
  };
}

export async function metrics(db: ReadExecutor, mode: PaymentMetrics['mode']): Promise<PaymentMetrics> {
  const native = mode === 'DISABLED' ? '' : `UNION ALL
    SELECT (${nativeStatus}),v.amount_vnd,(${nativeReview})
    ${nativePayments}`;
  const r = (
    await db.query(
      `WITH facts AS (
        SELECT (${paymentIntentStatusSql}) AS status,
          COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) AS amount,
          (${PAYMENT_REVIEW_SQL}) AS needs_review
        ${historicalPayments}
        ${native}
      ) SELECT
          count(*)::int AS total,
          count(*) FILTER(WHERE status='PAID')::int AS paid,
          COALESCE(sum(amount) FILTER(WHERE status='PAID'),0)::text AS amount,
          count(*) FILTER(WHERE status IN ('PENDING','CREATE_PENDING','CREATE_UNKNOWN','CANCEL_PENDING'))::int AS pending,
          COALESCE(sum(amount) FILTER(WHERE status IN ('PENDING','CREATE_PENDING','CREATE_UNKNOWN','CANCEL_PENDING')),0)::text AS pending_amount,
          count(*) FILTER(WHERE status='EXPIRED')::int AS expired,
          count(*) FILTER(WHERE status='CANCELED')::int AS canceled,
          count(*) FILTER(WHERE status='FAILED')::int AS failed,
          count(*) FILTER(WHERE needs_review)::int AS review
        FROM facts`,
    )
  ).rows[0]!;
  const amount = Number(r.amount);
  const pendingAmount = Number(r.pending_amount);
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(pendingAmount))
    throw new HttpException({ error: { code: 'METRICS_OUT_OF_RANGE' } }, 500);
  return {
    currency: 'VND',
    mode,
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
