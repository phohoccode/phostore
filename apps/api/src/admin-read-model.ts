import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  canRetryDeliverySql,
  canManualReviewSql,
  deliveryChannelSql,
  verifiedDeliverySql,
  deliveryTimelineSql,
  deliveryFields,
  serializeDeliveryEvent,
} from '@sumistore/fulfillment';
import { readRevenueTimeline } from './revenue-timeline.js';
import { normalizePurchaseInputs, PAYMENT_STATUSES, type PurchaseInputs } from '@sumistore/contracts';
import { decryptUtf8, type EncryptedValue } from '@sumistore/security';
import { paymentIntentStatusSql } from '@sumistore/payments';
import type { OverviewTimelineRange } from '@sumistore/contracts';
import type {
  AdminCustomerDetail,
  AdminCustomerDto,
  AdminCustomerPage,
  AdminOrderDetail,
  AdminOrderDto,
  AdminOrderPage,
  AdminOrderPurchaseStatus,
  AdminOrderTimelineEvent,
  AdminOverviewDto,
  CatalogWalletDto,
} from '@sumistore/contracts';

type Page = { page: number; limit: number };
export type AdminOrderQuery = Page & {
  status?: string | undefined;
  search?: string | undefined;
  publicCode?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
  dateField?: 'createdAt' | 'paidAt' | undefined;
  customerRef?: string | undefined;
  sort?: 'createdAt' | 'amountVnd' | undefined;
  direction?: 'asc' | 'desc' | undefined;
};
export type AdminCustomerQuery = Page & {
  /** Internal exact lookup; never accepted from customer list HTTP query parameters. */
  customerRef?: string | undefined;
  search?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
};
export type AdminCustomerRole = 'admin' | 'owner';
export type AdminOverviewQuery = { from: string; to: string };

type Row = Record<string, unknown>;

// The intent is authoritative when present; historical orders retain their legacy mapping.
const paymentStatusSql = `CASE WHEN i.status IN (${PAYMENT_STATUSES.map((status) => `'${status}'`).join(',')}) THEN ${paymentIntentStatusSql}
  WHEN o.payment_state='PENDING_PAYMENT' THEN 'PENDING'
  WHEN o.payment_state='PAID' THEN 'PAID'
  WHEN o.payment_state='PAYMENT_EXPIRED' THEN 'EXPIRED'
  WHEN o.payment_state='PAYMENT_CANCELED' THEN 'CANCELED'
  WHEN o.payment_state='PAYMENT_CANCELING' THEN 'CANCEL_PENDING'
  WHEN o.payment_state IN ('PAYMENT_MISMATCH','PAYMENT_RECONCILING') THEN 'PAYMENT_REVIEW'
  ELSE 'UNKNOWN' END`;
const deliveryVerifiedSql = verifiedDeliverySql();
const orderAttentionSql = `((${paymentStatusSql})='PAYMENT_REVIEW' OR o.purchase_state IN ('RECONCILING','PURCHASE_FAILED') OR o.fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN') OR (o.fulfillment_state='DELIVERED' AND NOT ${deliveryVerifiedSql}) OR o.refund_state='REFUND_PENDING')`;
const orderStateSql = `CASE
  WHEN o.refund_state IN ('REFUNDED','REFUND_PENDING') THEN o.refund_state
  WHEN o.fulfillment_state='DELIVERED' THEN CASE WHEN ${deliveryVerifiedSql} THEN 'DELIVERED' ELSE 'UNKNOWN' END
  WHEN o.fulfillment_state IN ('DELIVERING','DELIVERY_FAILED','DELIVERY_UNCERTAIN') THEN o.fulfillment_state
  WHEN o.purchase_state IN ('QUEUED','PURCHASING','RECONCILING','PURCHASE_FAILED','PURCHASED') THEN o.purchase_state
  WHEN (${paymentStatusSql})='PENDING' THEN 'PENDING_PAYMENT'
  ELSE (${paymentStatusSql}) END`;

function integer(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) ? n : null;
}
function requiredInteger(value: unknown): number {
  const n = integer(value);
  if (n === null) throw new Error('ADMIN_UNSAFE_INTEGER');
  return n;
}
function iso(value: unknown): string {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new Error('ADMIN_INVALID_TIMESTAMP');
  return date.toISOString();
}
function nullableVnd(value: unknown): number | null {
  return value === null || value === undefined ? null : integer(value);
}
function decryptOrderPurchaseInputs(
  row: Row,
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
function mapPaymentStatus(row: Row): AdminOrderDto['paymentStatus'] {
  return row.payment_status as AdminOrderDto['paymentStatus'];
}
function mapMode(row: Row): AdminOrderDto['mode'] {
  const value = row.intent_mode ?? row.payment_mode;
  return value === 'TEST' || value === 'LIVE' ? value : 'UNKNOWN';
}
function mapChannel(row: Row): AdminOrderDto['channel'] {
  const value = row.sales_channel ?? row.intent_channel;
  return value === 'TELEGRAM_QR' || value === 'TELEGRAM_STARS' || value === 'WEBSITE'
    ? value
    : 'UNKNOWN';
}
function mapPurchase(value: unknown): AdminOrderPurchaseStatus {
  return (
    (
      {
        NOT_QUEUED: 'NOT_STARTED',
        QUEUED: 'QUEUED',
        PURCHASING: 'PURCHASING',
        RECONCILING: 'RECONCILING',
        PURCHASE_FAILED: 'PURCHASE_FAILED',
        PURCHASED: 'PURCHASED',
      } as Record<string, AdminOrderPurchaseStatus>
    )[String(value)] ?? 'UNKNOWN'
  );
}
function mapDelivery(value: unknown): AdminOrderDto['deliveryState'] {
  return (
    (
      {
        NOT_READY: 'NOT_STARTED',
        DELIVERING: 'DELIVERING',
        DELIVERED: 'DELIVERED',
        DELIVERY_FAILED: 'DELIVERY_FAILED',
        DELIVERY_UNCERTAIN: 'DELIVERY_UNCERTAIN',
      } as Record<string, AdminOrderDto['deliveryState']>
    )[String(value)] ?? 'UNKNOWN'
  );
}
function mapOrderCustomer(row: Row, role: AdminCustomerRole = 'admin') {
  const idShort = String(row.customer_id).slice(0, 8);
  if (role !== 'owner') {
    return { customerDisplay: `Khách hàng #${idShort}`, customerIdMasked: null };
  }
  const first = row.telegram_first_name == null ? '' : String(row.telegram_first_name).trim();
  const last = row.telegram_last_name == null ? '' : String(row.telegram_last_name).trim();
  const username = row.telegram_username ? String(row.telegram_username) : null;
  const customerDisplay =
    first || last
      ? [first, last].filter(Boolean).join(' ')
      : username
        ? `@${username}`
        : `Khách hàng #${idShort}`;
  return {
    customerDisplay,
    customerIdMasked: maskTelegramId(row.telegram_user_id ? String(row.telegram_user_id) : null),
  };
}
function mapOrder(row: Row, role: AdminCustomerRole = 'admin'): AdminOrderDto {
  const paymentStatus = mapPaymentStatus(row);
  const customer = mapOrderCustomer(row, role);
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
    paymentStatus,
    channel: mapChannel(row),
    mode: mapMode(row),
    purchaseStatus: mapPurchase(row.purchase_state),
    ...deliveryFields(row),
    fulfillmentState: String(row.fulfillment_state ?? 'UNKNOWN'),
    deliveryState:
      row.fulfillment_state === 'DELIVERED' && row.delivery_verified !== true
        ? 'UNKNOWN'
        : mapDelivery(row.fulfillment_state),
    refundState:
      row.refund_state === 'NONE' ||
      row.refund_state === 'REFUND_PENDING' ||
      row.refund_state === 'REFUNDED'
        ? row.refund_state
        : 'UNKNOWN',
    needsAttention: Boolean(row.needs_attention),
    canceledAt: row.canceled_at ? iso(row.canceled_at) : null,
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : null,
    customerDisplay: customer.customerDisplay,
  };
}

function addParam(values: unknown[], value: unknown): string {
  values.push(value);
  return `$${values.length}`;
}
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
    const q = `%${trimmed}%`;
    const param = addParam(values, q);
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

export class AdminReadRepository {
  revenueTimeline(
    range: OverviewTimelineRange,
    channel?: import('./revenue-timeline.js').RevenueChannel,
  ) {
    return readRevenueTimeline(this.pool, range, new Date(), channel);
  }
  constructor(
    private readonly pool: Pool,
    private readonly maxAgeSeconds = 60,
    private readonly purchaseInputKeyring?: Readonly<Record<string, string>>,
  ) {}

  async listOrders(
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
    const result = await this.pool.query({
      text: `${orderSelect.replace('SELECT o.id', 'SELECT count(*) OVER() AS total_count,o.id')} WHERE ${where} ORDER BY ${orderBy} ${direction},o.id ${direction} LIMIT ${limit} OFFSET ${skip}`,
      values,
    });
    const items = result.rows.map((row) => mapOrder(row, role));
    const total = result.rows[0]
      ? requiredInteger(result.rows[0].total_count)
      : await this.countOrders(query);
    return { items, page: query.page, limit: query.limit, total };
  }

  private async countOrders(query: AdminOrderQuery): Promise<number> {
    const values: unknown[] = [];
    const where = orderWhere(query, values).join(' AND ');
    const result = await this.pool.query({
      text: `SELECT count(*)::int AS total ${orderSource} WHERE ${where}`,
      values,
    });
    return requiredInteger(result.rows[0]?.total ?? 0);
  }

  async getOrder(id: string, role: AdminCustomerRole = 'admin'): Promise<AdminOrderDetail | null> {
    const result = await this.pool.query({
      text: `${orderSelect.replace('SELECT o.id', 'SELECT o.id,o.owner_telegram_snapshot,o.supplier_purchase_snapshot')} WHERE o.id=$1::uuid`,
      values: [id],
    });
    const row = result.rows[0] as Row | undefined;
    if (!row) return null;
    const order = mapOrder(row, role);
    const customer = mapOrderCustomer(row, role);
    const events = await this.pool.query({
      text: `
        SELECT id::text,kind,previous_status AS previous_state,next_status AS next_state,NULL::text AS reason_code,reference_hash,created_at,NULL::text AS delivery_channel,NULL::int AS attempt_no,NULL::int AS part_no,'PAYMENT_EVENT'::text AS source
        FROM payment_events WHERE intent_id=$1::uuid
        UNION ALL
        ${deliveryTimelineSql('$2::uuid')}
        ORDER BY created_at ASC,id ASC`,
      values: [row.payment_intent_id, id],
    });
    const timeline: AdminOrderTimelineEvent[] = events.rows.map((event: Row) =>
      serializeDeliveryEvent(event),
    );
    const safeReasonCode =
      row.case_reason_code ?? row.purchase_error_code ?? row.delivery_error_code ?? null;
    const payosOrderCode = integer(row.payos_order_code ?? row.intent_order_code);
    const purchaseInputs = decryptOrderPurchaseInputs(row, this.purchaseInputKeyring);
    return {
      ...order,
      storeProductId: row.store_product_id ? String(row.store_product_id) : null,
      paymentIntentId: row.payment_intent_id ? String(row.payment_intent_id) : null,
      paymentId: row.payment_id ? String(row.payment_id) : null,
      payosOrderCode,
      safePaymentRef: row.provider_transaction_id
        ? createHash('sha256')
            .update(String(row.provider_transaction_id))
            .digest('hex')
            .slice(0, 16)
        : null,
      deliveredAt:
        row.delivery_verified === true && row.delivered_at ? iso(row.delivered_at) : null,
      safeReasonCode: safeReasonCode ? String(safeReasonCode) : null,
      customerRef: String(row.customer_id),
      customerDisplay: customer.customerDisplay,
      customerIdMasked: customer.customerIdMasked,
      purchaseInputs,
      allowedActions: {
        canRetryDelivery: role === 'owner' && Boolean(row.can_retry_delivery),
        canManualReview: role === 'owner' && Boolean(row.can_manual_review),
      },
      timeline,
    };
  }

  async listCustomers(
    query: AdminCustomerQuery,
    role: AdminCustomerRole = 'admin',
  ): Promise<AdminCustomerPage> {
    const values: unknown[] = [];
    const where = ['1=1'];
    if (query.customerRef) where.push(`c.id = ${addParam(values, query.customerRef)}::uuid`);
    if (query.from) where.push(`c.created_at >= ${addParam(values, query.from)}::timestamptz`);
    if (query.to) where.push(`c.created_at < ${addParam(values, query.to)}::timestamptz`);
    if (query.channel === 'UNKNOWN') {
      where.push(
        `EXISTS (SELECT 1 FROM orders channel_orders LEFT JOIN payment_intents channel_intents ON channel_intents.order_id=channel_orders.id AND channel_intents.superseded_by IS NULL WHERE channel_orders.customer_id=c.id AND COALESCE(channel_orders.sales_channel,channel_intents.sales_channel) IS NULL)`,
      );
    } else if (query.channel) {
      const channelParam = addParam(values, query.channel);
      where.push(
        `EXISTS (SELECT 1 FROM orders channel_orders LEFT JOIN payment_intents channel_intents ON channel_intents.order_id=channel_orders.id AND channel_intents.superseded_by IS NULL WHERE channel_orders.customer_id=c.id AND COALESCE(channel_orders.sales_channel,channel_intents.sales_channel)=${channelParam})`,
      );
    }
    if (query.search?.trim()) {
      const q = `%${query.search.trim()}%`;
      const p = addParam(values, q);
      where.push(
        `(c.id::text ILIKE ${p} OR EXISTS (SELECT 1 FROM orders so WHERE so.customer_id=c.id AND so.public_code ILIKE ${p}))`,
      );
    }
    const offset = (query.page - 1) * query.limit;
    const limit = addParam(values, query.limit);
    const skip = addParam(values, offset);
    const result = await this.pool.query({
      text: `
        WITH filtered_customers AS (
          SELECT c.id,c.created_at,c.telegram_user_id,c.telegram_username,c.telegram_first_name,c.telegram_last_name,c.telegram_profile_updated_at
          FROM customers c
          WHERE ${where.join(' AND ')}
        ), paged_customers AS (
          SELECT fc.*,count(*) OVER()::int AS total_count
          FROM filtered_customers fc
          ORDER BY fc.created_at DESC,fc.id DESC
          LIMIT ${limit} OFFSET ${skip}
        )
        SELECT pc.total_count,
          pc.id,pc.created_at,pc.telegram_user_id,pc.telegram_username,pc.telegram_first_name,pc.telegram_last_name,pc.telegram_profile_updated_at,
          array_agg(DISTINCT COALESCE(o.sales_channel,i.sales_channel)) FILTER (WHERE COALESCE(o.sales_channel,i.sales_channel) IS NOT NULL) AS sales_channels,
          count(o.id)::int AS order_count,
          count(o.id) FILTER (WHERE o.payment_state='PAID')::int AS paid_order_count,
          count(o.id) FILTER (WHERE o.fulfillment_state='DELIVERED')::int AS delivered_order_count,
          count(o.id) FILTER (WHERE COALESCE(i.mode,o.payment_mode)='TEST')::int AS test_order_count,
          count(o.id) FILTER (WHERE COALESCE(i.mode,o.payment_mode)='LIVE')::int AS live_order_count,
          COALESCE(sum(CASE WHEN o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode)='TEST' THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END),0) AS test_spend_vnd,
          COALESCE(sum(CASE WHEN o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode)='LIVE' THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END),0) AS live_spend_vnd,
          CASE WHEN count(o.id) FILTER (WHERE o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode) IS NULL)>0 THEN
            sum(CASE WHEN o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode) IS NULL THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END) ELSE NULL END AS unknown_spend_vnd
        FROM paged_customers pc
        LEFT JOIN orders o ON o.customer_id=pc.id
        LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
        GROUP BY pc.total_count,pc.id,pc.created_at,pc.telegram_user_id,pc.telegram_username,pc.telegram_first_name,pc.telegram_last_name,pc.telegram_profile_updated_at
        ORDER BY pc.created_at DESC,pc.id DESC`,
      values,
    });
    const items = result.rows.map((row) => mapCustomer(row, role));
    const total = result.rows[0]
      ? requiredInteger(result.rows[0].total_count)
      : requiredInteger(
          (
            await this.pool.query({
              text: `SELECT count(*)::int AS total FROM customers c WHERE ${where.join(' AND ')}`,
              values: values.slice(0, -2),
            })
          ).rows[0]?.total ?? 0,
        );
    return {
      items,
      page: query.page,
      limit: query.limit,
      total,
    };
  }

  async getCustomer(
    id: string,
    role: AdminCustomerRole = 'admin',
  ): Promise<AdminCustomerDetail | null> {
    const page = await this.listCustomers({ page: 1, limit: 1, customerRef: id }, role);
    const item = page.items.find((candidate) => candidate.customerRef === id);
    if (!item) return null;
    const orders = await this.listOrders({ page: 1, limit: 25, customerRef: id }, role);
    return { ...item, recentOrders: orders.items };
  }

  async auditCustomerIdentityAccess(
    subject: string,
    scope: 'LIST' | 'DETAIL',
    count: number,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO audit_logs(actor_subject,action,aggregate_type,metadata)
       VALUES($1,'CUSTOMER_IDENTITY_VIEWED','customer',jsonb_build_object('scope',$2::text,'count',$3::int))`,
      [subject, scope, count],
    );
  }

  async overview(query: AdminOverviewQuery): Promise<AdminOverviewDto> {
    // KPI aggregation and the latest supplier snapshot are independent reads.
    // Running them together keeps the overview latency bounded by the slower
    // query while preserving the existing two-query contract and DTO mapping.
    const [result, supplierBalance] = await Promise.all([
      this.pool.query({
        text: `
        SELECT count(*)::int AS total,
          count(*) FILTER (WHERE o.payment_state='PAID')::int AS paid,
          count(*) FILTER (WHERE o.fulfillment_state='DELIVERED')::int AS delivered,
          count(*) FILTER (WHERE ${orderAttentionSql})::int AS attention,
          COALESCE(sum(CASE WHEN o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode)='TEST' THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END),0) AS test_amount,
          COALESCE(sum(CASE WHEN o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode)='LIVE' THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END),0) AS live_amount,
          CASE WHEN count(*) FILTER (WHERE o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode)='LIVE' AND o.cost_price_snapshot_vnd IS NULL)>0 THEN NULL
            ELSE COALESCE(sum(o.cost_price_snapshot_vnd::numeric*o.quantity) FILTER (WHERE o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode)='LIVE'),0) END AS estimated_live_cost,
          CASE WHEN count(*) FILTER (WHERE o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode) IS NULL)>0 THEN sum(CASE WHEN o.payment_state='PAID' AND COALESCE(i.mode,o.payment_mode) IS NULL THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END) ELSE NULL END AS unknown_amount,
          COALESCE((SELECT worker_ready_until > now() FROM fulfillment_runtime_control WHERE singleton), false) AS live_worker_ready,
          COALESCE((SELECT worker_ready_until IS NOT NULL FROM fulfillment_runtime_control WHERE singleton), false) AS worker_seen,
          COALESCE((SELECT (value->>'lastHeartbeatAt')::timestamptz > now() - interval '3 minutes' FROM settings WHERE key = 'catalog_sync_scheduler'), false) AS scheduler_alive,
          COALESCE((SELECT (value->>'lastHeartbeatAt') IS NOT NULL FROM settings WHERE key = 'catalog_sync_scheduler'), false) AS scheduler_seen,
          COALESCE((SELECT count(*) FROM worker_jobs WHERE state = 'FAILED' AND updated_at > now() - interval '1 hour'), 0)::int AS dead_jobs
        FROM orders o LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
        WHERE o.created_at >= $1::timestamptz AND o.created_at < $2::timestamptz`,
        values: [query.from, query.to],
      }),
      this.wallet(),
    ]);
    const liveAmount = requiredInteger(result.rows[0].live_amount);
    const estimatedCost = nullableVnd(result.rows[0].estimated_live_cost);
    const row0 = result.rows[0] as
      | (Row & {
          live_worker_ready?: boolean;
          worker_seen?: boolean;
          scheduler_alive?: boolean;
          scheduler_seen?: boolean;
          dead_jobs?: number;
        })
      | undefined;
    const isLiveReady = Boolean(row0?.live_worker_ready);
    const isWorkerSeen = Boolean(row0?.worker_seen);
    const isSchedulerAlive = Boolean(row0?.scheduler_alive);
    const isSchedulerSeen = Boolean(row0?.scheduler_seen);
    const deadJobsCount = Number(row0?.dead_jobs ?? 0);

    const workerState: AdminOverviewDto['workerState'] =
      deadJobsCount > 0
        ? 'DEGRADED'
        : isLiveReady || isSchedulerAlive
          ? 'ONLINE'
          : isWorkerSeen || isSchedulerSeen
            ? 'OFFLINE'
            : 'UNKNOWN';

    return {
      range: { from: iso(query.from), to: iso(query.to), timeZone: 'Asia/Ho_Chi_Minh' },
      orders: {
        total: requiredInteger(result.rows[0]?.total ?? 0),
        paid: requiredInteger(result.rows[0]?.paid ?? 0),
        delivered: requiredInteger(result.rows[0]?.delivered ?? 0),
        attention: requiredInteger(result.rows[0]?.attention ?? 0),
      },
      paidAmountVnd: {
        test: requiredInteger(result.rows[0]?.test_amount ?? 0),
        live: requiredInteger(result.rows[0]?.live_amount ?? 0),
        unknown: nullableVnd(result.rows[0]?.unknown_amount),
      },
      estimatedSupplierCostVnd: estimatedCost,
      estimatedGrossProfitVnd: estimatedCost === null ? null : liveAmount - estimatedCost,
      supplierBalance,
      workerState,
      dataUpdatedAt: new Date().toISOString(),
    };
  }

  async wallet(): Promise<CatalogWalletDto> {
    const result = await this.pool.query({
      text: `SELECT s.amount_vnd,s.checked_at,s.threshold_vnd,s.is_low,r.status,r.error_code
        FROM supplier_balance_snapshots s LEFT JOIN catalog_sync_runs r ON r.id=s.sync_run_id
        WHERE s.source='SUMISTORE'
        ORDER BY s.checked_at DESC LIMIT 1`,
    });
    const row = result.rows[0] as Row | undefined;
    if (!row)
      return {
        supplierBalanceVnd: null,
        supplierBalanceCheckedAt: null,
        lowBalanceThresholdVnd: 0,
        isLowBalance: null,
        freshness: 'UNKNOWN',
        lastErrorCode: null,
        recentTransactions: [],
      };
    const checkedAt = new Date(String(row.checked_at));
    const stale = Date.now() - checkedAt.getTime() > this.maxAgeSeconds * 1000;
    return {
      supplierBalanceVnd: nullableVnd(row.amount_vnd),
      supplierBalanceCheckedAt: iso(row.checked_at),
      lowBalanceThresholdVnd: requiredInteger(row.threshold_vnd),
      isLowBalance: stale ? null : Boolean(row.is_low),
      freshness: stale || row.status === 'FAILED' ? 'STALE' : 'FRESH',
      lastErrorCode: row.status === 'FAILED' && row.error_code ? String(row.error_code) : null,
      recentTransactions: [],
    };
  }
}

function maskTelegramId(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(Math.max(2, value.length - 4))}${value.slice(-2)}`;
}
function mapCustomer(row: Row, role: AdminCustomerRole = 'admin'): AdminCustomerDto {
  const first = row.telegram_first_name == null ? '' : String(row.telegram_first_name).trim();
  const last = row.telegram_last_name == null ? '' : String(row.telegram_last_name).trim();
  const username = role === 'owner' && row.telegram_username ? String(row.telegram_username) : null;
  const displayName =
    role === 'owner' && (first || last)
      ? [first, last].filter(Boolean).join(' ')
      : username
        ? `@${username}`
        : `Khách hàng #${String(row.id).slice(0, 8)}`;
  return {
    customerRef: String(row.id),
    displayName,
    username: username ? `@${username}` : null,
    telegramIdMasked:
      role === 'owner'
        ? maskTelegramId(row.telegram_user_id ? String(row.telegram_user_id) : null)
        : null,
    identityState:
      role === 'owner'
        ? row.telegram_profile_updated_at
          ? 'RECORDED'
          : 'NOT_COLLECTED'
        : 'REDACTED',
    telegramProfileUpdatedAt:
      role === 'owner' && row.telegram_profile_updated_at
        ? iso(row.telegram_profile_updated_at)
        : null,
    createdAt: iso(row.created_at),
    orderCount: requiredInteger(row.order_count),
    paidOrderCount: requiredInteger(row.paid_order_count),
    deliveredOrderCount: requiredInteger(row.delivered_order_count),
    testOrderCount: requiredInteger(row.test_order_count),
    liveOrderCount: requiredInteger(row.live_order_count),
    testSpendVnd: requiredInteger(row.test_spend_vnd),
    liveSpendVnd: requiredInteger(row.live_spend_vnd),
    unknownSpendVnd: nullableVnd(row.unknown_spend_vnd),
    salesChannels: Array.isArray(row.sales_channels)
      ? row.sales_channels.filter(
          (value): value is 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' =>
            value === 'TELEGRAM_QR' || value === 'TELEGRAM_STARS' || value === 'WEBSITE',
        )
      : [],
  };
}
