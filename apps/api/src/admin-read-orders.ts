import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  canManualReviewSql,
  canRetryDeliverySql,
  deliveryChannelSql,
  deliveryFields,
  deliveryTimelineSql,
  serializeDeliveryEvent,
} from '@sumistore/fulfillment';
import {
  PAYMENT_STATUSES,
  normalizePurchaseInputs,
  type AdminOrderDetail,
  type AdminOrderDto,
  type AdminOrderPage,
  type AdminOrderPurchaseStatus,
  type AdminOrderTimelineEvent,
  type PurchaseInputs,
} from '@sumistore/contracts';
import { decryptUtf8, type EncryptedValue } from '@sumistore/security';
import {
  type AdminCustomerRole,
  type AdminOrderQuery,
  type AdminReadRow,
  addParam,
  deliveryVerifiedSql,
  integer,
  iso,
  nullableVnd,
  orderAttentionSql,
  orderStateSql,
  paymentStatusSql,
  requiredInteger,
  resolveAdminCustomerIdentity,
  uuidPattern,
} from './admin-read-shared.js';

function decryptOrderPurchaseInputs(
  row: AdminReadRow,
  keyring: Readonly<Record<string, string>> | undefined,
): PurchaseInputs | null {
  if (!keyring) return null;
  const terms = row.supplier_purchase_snapshot as
    | { version?: number; inputs?: EncryptedValue }
    | null
    | undefined;
  if (!terms || terms.version !== 2 || !terms.inputs) return null;
  const envelope = terms.inputs;
  const key = keyring[envelope.keyVersion];
  if (!key) return null;
  try {
    const aad = `checkout-inputs:${String(row.id)}:${String(row.owner_telegram_snapshot)}`;
    const parsed = JSON.parse(decryptUtf8(envelope, key, aad));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizePurchaseInputs(parsed as PurchaseInputs) ?? null;
  } catch {
    return null;
  }
}

function mapMode(row: AdminReadRow): AdminOrderDto['mode'] {
  const value = row.intent_mode ?? row.payment_mode;
  return value === 'TEST' || value === 'LIVE' ? value : 'UNKNOWN';
}

function mapChannel(row: AdminReadRow): AdminOrderDto['channel'] {
  const value = row.sales_channel ?? row.intent_channel;
  return value === 'TELEGRAM_QR' || value === 'TELEGRAM_STARS' || value === 'WEBSITE'
    ? value
    : 'UNKNOWN';
}

const PURCHASE_STATUS_MAP: Record<string, AdminOrderPurchaseStatus> = {
  NOT_QUEUED: 'NOT_STARTED',
  QUEUED: 'QUEUED',
  PURCHASING: 'PURCHASING',
  RECONCILING: 'RECONCILING',
  PURCHASE_FAILED: 'PURCHASE_FAILED',
  PURCHASED: 'PURCHASED',
};

const DELIVERY_STATUS_MAP: Record<string, AdminOrderDto['deliveryState']> = {
  NOT_READY: 'NOT_STARTED',
  DELIVERING: 'DELIVERING',
  DELIVERED: 'DELIVERED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
  DELIVERY_UNCERTAIN: 'DELIVERY_UNCERTAIN',
};

function mapOrder(row: AdminReadRow, role: AdminCustomerRole = 'admin'): AdminOrderDto {
  const identity = resolveAdminCustomerIdentity(row, String(row.customer_id), role);
  return {
    id: String(row.id),
    publicCode: String(row.public_code),
    productTitle:
      row.product_title === null || row.product_title === undefined
        ? null
        : String(row.product_title),
    quantity: requiredInteger(row.quantity),
    amountVnd: nullableVnd(row.amount_vnd),
    createdAt: iso(row.created_at),
    paidAt: row.paid_at ? iso(row.paid_at) : null,
    updatedAt: iso(row.updated_at),
    orderState: row.order_state as AdminOrderDto['orderState'],
    paymentStatus: row.payment_status as AdminOrderDto['paymentStatus'],
    channel: mapChannel(row),
    mode: mapMode(row),
    purchaseStatus: PURCHASE_STATUS_MAP[String(row.purchase_state)] ?? 'UNKNOWN',
    ...deliveryFields(row),
    fulfillmentState: String(row.fulfillment_state ?? 'UNKNOWN'),
    deliveryState:
      row.fulfillment_state === 'DELIVERED' && row.delivery_verified !== true
        ? 'UNKNOWN'
        : (DELIVERY_STATUS_MAP[String(row.fulfillment_state)] ?? 'UNKNOWN'),
    refundState:
      row.refund_state === 'NONE' ||
      row.refund_state === 'REFUND_PENDING' ||
      row.refund_state === 'REFUNDED'
        ? row.refund_state
        : 'UNKNOWN',
    needsAttention: Boolean(row.needs_attention),
    canceledAt: row.canceled_at ? iso(row.canceled_at) : null,
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : null,
    customerDisplay: identity.displayName,
  };
}

function orderWhere(query: AdminOrderQuery, values: unknown[]): string[] {
  const where = ['1=1'];
  if (query.publicCode)
    where.push(`lower(o.public_code)=lower(${addParam(values, query.publicCode)})`);
  if (query.customerRef) where.push(`o.customer_id=${addParam(values, query.customerRef)}::uuid`);
  const dateColumn = query.dateField === 'paidAt' ? 'p.received_at' : 'o.created_at';
  if (query.from) where.push(`${dateColumn} >= ${addParam(values, query.from)}::timestamptz`);
  if (query.to) where.push(`${dateColumn} < ${addParam(values, query.to)}::timestamptz`);
  if (query.channel === 'UNKNOWN') {
    where.push('COALESCE(o.sales_channel,i.sales_channel) IS NULL');
  } else if (query.channel) {
    where.push(`COALESCE(o.sales_channel,i.sales_channel)=${addParam(values, query.channel)}`);
  }
  if (query.search?.trim()) {
    const trimmed = query.search.trim();
    const param = addParam(values, `%${trimmed}%`);
    const matches = [
      `o.public_code ILIKE ${param}`,
      `COALESCE(o.product_title_snapshot,sp.display_name,'') ILIKE ${param}`,
      `COALESCE(p.payos_order_code,i.order_code)::text ILIKE ${param}`,
      `p.payos_payment_link_id ILIKE ${param}`,
      `left(encode(sha256(convert_to(p.provider_transaction_id,'UTF8')),'hex'),16) ILIKE ${param}`,
    ];
    if (uuidPattern.test(trimmed)) {
      const uuidParam = addParam(values, trimmed);
      matches.push(`o.id=${uuidParam}::uuid`, `o.customer_id=${uuidParam}::uuid`);
    }
    where.push(`(${matches.join(' OR ')})`);
  }
  const status = query.status;
  if (status === 'ATTENTION') {
    where.push(orderAttentionSql);
  } else if (status) {
    const statusMap: Record<string, string> = {
      PENDING_PAYMENT: `(${paymentStatusSql})='PENDING'`,
      CANCEL_PENDING: `(${paymentStatusSql})='CANCEL_PENDING'`,
      ...Object.fromEntries(
        PAYMENT_STATUSES.filter((state) => state !== 'PENDING').map((state) => [
          state,
          `(${paymentStatusSql})='${state}'`,
        ]),
      ),
      UNKNOWN: `(${orderStateSql})='UNKNOWN'`,
      QUEUED: "o.purchase_state='QUEUED'",
      PURCHASING: "o.purchase_state='PURCHASING'",
      RECONCILING: "o.purchase_state='RECONCILING'",
      PURCHASE_FAILED: "o.purchase_state='PURCHASE_FAILED'",
      PURCHASED: "o.purchase_state='PURCHASED'",
      DELIVERING: "o.fulfillment_state='DELIVERING'",
      DELIVERED: "o.fulfillment_state='DELIVERED'",
      DELIVERY_FAILED: "o.fulfillment_state='DELIVERY_FAILED'",
      DELIVERY_UNCERTAIN: "o.fulfillment_state='DELIVERY_UNCERTAIN'",
      REFUND_PENDING: "o.refund_state='REFUND_PENDING'",
      REFUNDED: "o.refund_state='REFUNDED'",
    };
    if (statusMap[status]) where.push(statusMap[status]);
  }
  return where;
}

const orderSource = `FROM orders o
  LEFT JOIN store_products sp ON sp.id=o.store_product_id
  LEFT JOIN LATERAL (SELECT p.* FROM payments p WHERE p.order_id=o.id ORDER BY p.created_at DESC,p.id DESC LIMIT 1) p ON true
  LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL`;

const orderSelect = `
  SELECT o.id,o.public_code,o.store_product_id,o.quantity,o.created_at,o.updated_at,o.payment_state,o.payment_mode,
    o.sales_channel,o.purchase_state,o.fulfillment_state,o.delivery_format,o.refund_state,o.customer_id,o.canceled_at,o.cancellation_reason,
    (${deliveryChannelSql()}) AS delivery_channel,(${deliveryVerifiedSql}) AS delivery_verified,
    COALESCE(o.product_title_snapshot,sp.display_name) AS product_title,
    COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) AS amount_vnd,
    p.status AS payment_row_status,p.id AS payment_id,p.payos_order_code,p.provider_transaction_id,
    i.id AS payment_intent_id,i.status AS intent_status,i.mode AS intent_mode,i.sales_channel AS intent_channel,i.order_code AS intent_order_code,
    CASE WHEN (${paymentStatusSql})='PAID' THEN p.received_at END AS paid_at,
    (${paymentStatusSql}) AS payment_status,(${orderStateSql}) AS order_state,${orderAttentionSql} AS needs_attention,
    c.telegram_user_id,c.telegram_username,c.telegram_first_name,c.telegram_last_name,
    s.last_error_code AS purchase_error_code,rc.reason_code AS case_reason_code,
    last_delivery.error_code AS delivery_error_code,
    (CASE WHEN o.fulfillment_state='DELIVERED' AND (${deliveryVerifiedSql}) THEN (SELECT max(da.attempted_at) FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id WHERE f.order_id=o.id AND da.outcome='SENT') END) AS delivered_at,
    ${canRetryDeliverySql('o', 's')} AS can_retry_delivery,
    ${canManualReviewSql('o', 'rc')} AS can_manual_review
  ${orderSource}
  LEFT JOIN customers c ON c.id=o.customer_id
  LEFT JOIN supplier_purchases s ON s.order_id=o.id
  LEFT JOIN reconciliation_cases rc ON rc.order_id=o.id
  LEFT JOIN LATERAL (SELECT da.error_code FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id WHERE f.order_id=o.id AND da.outcome IN ('FAILED','UNCERTAIN') AND da.error_code IS NOT NULL ORDER BY da.attempted_at DESC, da.attempt_no DESC LIMIT 1) last_delivery ON true`;

async function countAdminOrders(pool: Pool, query: AdminOrderQuery): Promise<number> {
  const values: unknown[] = [];
  const where = orderWhere(query, values).join(' AND ');
  const result = await pool.query({
    text: `SELECT count(*)::int AS total ${orderSource} WHERE ${where}`,
    values,
  });
  return requiredInteger(result.rows[0]?.total ?? 0);
}

export async function listAdminOrders(
  pool: Pool,
  query: AdminOrderQuery,
  role: AdminCustomerRole = 'admin',
): Promise<AdminOrderPage> {
  const values: unknown[] = [];
  const where = orderWhere(query, values).join(' AND ');
  const offset = (query.page - 1) * query.limit;
  const limit = addParam(values, query.limit);
  const skip = addParam(values, offset);
  const orderBy =
    query.sort === 'amountVnd'
      ? 'COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity)'
      : 'o.created_at';
  const direction = query.direction === 'asc' ? 'ASC' : 'DESC';
  const result = await pool.query({
    text: `${orderSelect.replace('SELECT o.id', 'SELECT count(*) OVER() AS total_count,o.id')} WHERE ${where} ORDER BY ${orderBy} ${direction},o.id ${direction} LIMIT ${limit} OFFSET ${skip}`,
    values,
  });
  const items = result.rows.map((row) => mapOrder(row, role));
  const total = result.rows[0]
    ? requiredInteger(result.rows[0].total_count)
    : await countAdminOrders(pool, query);
  return { items, page: query.page, limit: query.limit, total };
}

export async function getAdminOrder(
  pool: Pool,
  purchaseInputKeyring: Readonly<Record<string, string>> | undefined,
  id: string,
  role: AdminCustomerRole = 'admin',
): Promise<AdminOrderDetail | null> {
  const result = await pool.query({
    text: `${orderSelect.replace('SELECT o.id', 'SELECT o.id,o.owner_telegram_snapshot,o.supplier_purchase_snapshot')} WHERE o.id=$1::uuid`,
    values: [id],
  });
  const row = result.rows[0] as AdminReadRow | undefined;
  if (!row) return null;
  const order = mapOrder(row, role);
  const customerIdentity = resolveAdminCustomerIdentity(row, String(row.customer_id), role);
  const events = await pool.query({
    text: `
      SELECT id::text,kind,previous_status AS previous_state,next_status AS next_state,NULL::text AS reason_code,reference_hash,created_at,NULL::text AS delivery_channel,NULL::int AS attempt_no,NULL::int AS part_no,'PAYMENT_EVENT'::text AS source
      FROM payment_events WHERE intent_id=$1::uuid
      UNION ALL
      ${deliveryTimelineSql('$2::uuid')}
      ORDER BY created_at ASC,id ASC`,
    values: [row.payment_intent_id, id],
  });
  const timeline: AdminOrderTimelineEvent[] = events.rows.map((event: AdminReadRow) =>
    serializeDeliveryEvent(event),
  );
  const safeReasonCode =
    row.case_reason_code ?? row.purchase_error_code ?? row.delivery_error_code ?? null;
  return {
    ...order,
    storeProductId: row.store_product_id ? String(row.store_product_id) : null,
    paymentIntentId: row.payment_intent_id ? String(row.payment_intent_id) : null,
    paymentId: row.payment_id ? String(row.payment_id) : null,
    payosOrderCode: integer(row.payos_order_code ?? row.intent_order_code),
    safePaymentRef: row.provider_transaction_id
      ? createHash('sha256').update(String(row.provider_transaction_id)).digest('hex').slice(0, 16)
      : null,
    deliveredAt: row.delivery_verified === true && row.delivered_at ? iso(row.delivered_at) : null,
    safeReasonCode: safeReasonCode ? String(safeReasonCode) : null,
    customerRef: String(row.customer_id),
    customerDisplay: customerIdentity.displayName,
    customerIdMasked: customerIdentity.telegramIdMasked,
    purchaseInputs: decryptOrderPurchaseInputs(row, purchaseInputKeyring),
    allowedActions: {
      canRetryDelivery: role === 'owner' && Boolean(row.can_retry_delivery),
      canManualReview: role === 'owner' && Boolean(row.can_manual_review),
    },
    timeline,
  };
}
