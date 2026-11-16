import { createHash } from 'node:crypto';
import type { Pool, QueryResultRow } from 'pg';
import {
  deliveryChannelSql,
  verifiedDeliverySql,
  deliveryFields,
  deliveryTimelineSql,
  serializeDeliveryEvent,
} from './channel-projection.js';
import type {
  FulfillmentStatus,
  FulfillmentView,
  FulfillmentPage,
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
  FulfillmentDecisionGuidance,
} from '@sumistore/contracts';

export class FulfillmentError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode = 422,
  ) {
    super(code);
  }
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const statuses = [
  'UNKNOWN',
  'NOT_STARTED',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'READY_TO_DELIVER',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'DELIVERY_UNCERTAIN',
];
const stateSql = `CASE WHEN o.fulfillment_state='DELIVERY_UNCERTAIN' THEN 'DELIVERY_UNCERTAIN' WHEN o.fulfillment_state='DELIVERED' THEN CASE WHEN ${verifiedDeliverySql()} THEN 'DELIVERED' ELSE 'UNKNOWN' END WHEN o.fulfillment_state='DELIVERY_FAILED' THEN 'DELIVERY_FAILED' WHEN o.fulfillment_state='DELIVERING' THEN 'DELIVERING' WHEN s.state='PURCHASED' THEN 'READY_TO_DELIVER' WHEN s.state='FAILED' THEN 'PURCHASE_FAILED' WHEN s.state='RECONCILING' THEN 'RECONCILING' WHEN s.state='PURCHASING' THEN 'PURCHASING' WHEN s.state='QUEUED' THEN 'QUEUED' ELSE 'NOT_STARTED' END`;
export const FULFILLMENT_ATTENTION_SQL = `(r.status='OPEN' OR ${stateSql} IN ('UNKNOWN','RECONCILING','PURCHASE_FAILED','DELIVERY_FAILED','DELIVERY_UNCERTAIN'))`;

export function canRetryDeliverySql(orderAlias = 'o', purchaseAlias = 's'): string {
  return `(${orderAlias}.payment_state='PAID' AND ${purchaseAlias}.state='PURCHASED' AND ${orderAlias}.fulfillment_state='DELIVERY_FAILED' AND ${orderAlias}.refund_state='NONE'
    AND EXISTS(SELECT 1 FROM worker_jobs j JOIN fulfillments f ON f.order_id=j.aggregate_id
      WHERE j.aggregate_id=${orderAlias}.id AND j.kind='DELIVERY' AND j.state='FAILED' AND j.payload->>'phase'='P08_LIVE'
        AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state='PENDING')
        AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state IN ('SENDING','SEND_UNKNOWN'))
        AND NOT EXISTS(SELECT 1 FROM delivery_attempts a WHERE a.fulfillment_id=f.id AND a.outcome IN ('STARTED','UNCERTAIN'))))`;
}

export function canManualReviewSql(orderAlias = 'o', caseAlias = 'r'): string {
  return `(${orderAlias}.payment_mode='LIVE' AND ${orderAlias}.fulfillment_state<>'DELIVERED'
    AND EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=${orderAlias}.id AND j.kind IN ('PURCHASE','DELIVERY'))
    AND NOT EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=${orderAlias}.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='RUNNING')
    AND (${caseAlias}.status IS DISTINCT FROM 'OPEN' OR EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=${orderAlias}.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='QUEUED')))`;
}

const source = `FROM orders o LEFT JOIN store_products sp ON sp.id=o.store_product_id LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN supplier_purchases s ON s.order_id=o.id LEFT JOIN reconciliation_cases r ON r.order_id=o.id LEFT JOIN LATERAL (SELECT da.error_code FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id WHERE f.order_id=o.id AND da.outcome IN ('FAILED','UNCERTAIN') AND da.error_code IS NOT NULL ORDER BY da.attempted_at DESC, da.attempt_no DESC LIMIT 1) last_delivery ON true WHERE o.payment_mode IN ('TEST','LIVE')`;
const salesChannelSql = `(COALESCE(o.sales_channel,(SELECT i.sales_channel FROM payment_intents i WHERE i.order_id=o.id AND i.superseded_by IS NULL)))`;
const select = `SELECT o.id,o.public_code,o.customer_id,COALESCE(o.product_title_snapshot,sp.display_name) AS product_title,o.quantity,COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) AS amount_vnd,o.payment_state,o.payment_mode,o.sales_channel,o.purchase_state,o.fulfillment_state,o.delivery_format,o.refund_state,o.created_at,GREATEST(o.updated_at,s.updated_at) updated_at,(${deliveryChannelSql()}) AS delivery_channel,(${verifiedDeliverySql()}) AS delivery_verified,s.supplier_order_code,s.attempt_count,COALESCE((SELECT max(d.attempt_no) FROM delivery_attempts d JOIN fulfillments f ON f.id=d.fulfillment_id WHERE f.order_id=o.id),0)::int delivery_count,(CASE WHEN o.fulfillment_state='DELIVERED' AND (${verifiedDeliverySql()}) THEN (SELECT max(da.attempted_at) FROM delivery_attempts da JOIN fulfillments f ON f.id=da.fulfillment_id WHERE f.order_id=o.id AND da.outcome='SENT') END) AS delivered_at,COALESCE(r.reason_code,s.last_error_code,last_delivery.error_code) AS reason_code,r.status AS case_status,c.telegram_user_id,c.telegram_username,c.telegram_first_name,c.telegram_last_name,${canRetryDeliverySql()} AS can_retry_delivery,${canManualReviewSql()} AS can_manual_review,(${FULFILLMENT_ATTENTION_SQL}) AS attention_flag,${stateSql} status ${source}`;
const channelSelect = select.replace('SELECT o.id', `SELECT
  (SELECT i.sales_channel FROM payment_intents i WHERE i.order_id=o.id AND i.superseded_by IS NULL) AS intent_channel,o.id`);
const listSelect = channelSelect.replace(/^SELECT\s+/, 'SELECT count(*) OVER()::int total_count, ');

function maskTelegramId(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(Math.max(2, value.length - 4))}${value.slice(-2)}`;
}
function mapCustomer(r: QueryResultRow, role: 'admin' | 'owner' = 'admin') {
  const idShort = String(r.customer_id).slice(0, 8);
  if (role !== 'owner') {
    return { customerDisplay: `Khách hàng #${idShort}`, customerIdMasked: null };
  }
  const first = r.telegram_first_name == null ? '' : String(r.telegram_first_name).trim();
  const last = r.telegram_last_name == null ? '' : String(r.telegram_last_name).trim();
  const username = r.telegram_username ? String(r.telegram_username) : null;
  const customerDisplay =
    first || last
      ? [first, last].filter(Boolean).join(' ')
      : username
        ? `@${username}`
        : `Khách hàng #${idShort}`;
  return {
    customerDisplay,
    customerIdMasked: maskTelegramId(r.telegram_user_id ? String(r.telegram_user_id) : null),
  };
}
const reasonMessages: Record<string, string> = {
  AMOUNT_MISMATCH: 'Số tiền thanh toán chưa khớp. Cần đối soát.',
  LATE_PAYMENT: 'Thanh toán được ghi nhận sau thời hạn.',
  WEBHOOK_SIGNATURE_MISMATCH: 'Chưa xác minh được thông báo thanh toán.',
  BOT_BLOCKED: 'Không thể gửi tin do khách hàng đã chặn bot.',
  USER_UNAVAILABLE: 'Hiện không thể gửi tin đến khách hàng.',
  RATE_LIMITED: 'Đã chạm giới hạn gửi yêu cầu. Hãy chờ trước khi kiểm tra lại.',
  TRANSPORT_UNKNOWN: 'Chưa xác định kết quả kết nối. Cần đối soát kết quả trước khi thao tác.',
  OUT_OF_STOCK: 'Nguồn tạm hết hàng.',
  SUPPLIER_CONFIRMED_OUT_OF_STOCK: 'Nhà cung cấp xác nhận tạm hết hàng.',
  INSUFFICIENT_QTY: 'Nguồn không đủ số lượng yêu cầu.',
  PRODUCT_UNAVAILABLE: 'Sản phẩm tạm thời không khả dụng từ nguồn.',
  SUPPLIER_UNREACHABLE: 'Không thể kiểm tra nguồn hàng. Thử lại.',
  SUPPLIER_PRICE_CHANGED: 'Giá vốn nguồn đã thay đổi. Cần kiểm tra lại.',
  ADMIN_MANUAL_REVIEW: 'Đã chuyển sang hàng đợi xử lý đối soát.',
  DELIVERY_RETRY_UNSAFE: 'Chưa đủ điều kiện an toàn để thử giao lại.',
  MANUAL_REVIEW_UNAVAILABLE: 'Đơn hàng không ở trạng thái cần đánh dấu xử lý.',
  DELIVERY_INELIGIBLE: 'Đơn hàng không đủ điều kiện giao hàng tự động.',
  POLICY_BLOCKED_STARS_REQUIRED: 'Thao tác bị giới hạn bởi chính sách kênh thanh toán.',
};
function decisionGuidanceFor(
  status: FulfillmentStatus,
  safeReasonCode: string | null,
): FulfillmentDecisionGuidance {
  if (status === 'RECONCILING') return 'WAIT_RECONCILING_NO_RETRY';
  if (status === 'DELIVERY_FAILED') return 'DELIVERY_RETRY_ONLY_NO_PURCHASE';
  if (status === 'PURCHASE_FAILED') return 'PURCHASE_FAILED_PREPARE_REFUND';
  if (status === 'DELIVERY_UNCERTAIN') return 'DELIVERY_UNCERTAIN_VERIFY_FIRST';
  if (safeReasonCode === 'POLICY_BLOCKED_STARS_REQUIRED') return 'POLICY_BLOCKED_TEST_MODE';
  return 'NORMAL_AUTOMATIC_FLOW';
}
function nullableVnd(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

function view(r: QueryResultRow, role: 'admin' | 'owner' = 'admin'): FulfillmentView {
  const status = r.status as FulfillmentStatus;
  const safeReasonCode =
    r.fulfillment_state === 'DELIVERED' && r.delivery_verified !== true
      ? 'DELIVERY_EVIDENCE_UNAVAILABLE'
      : r.reason_code
        ? String(r.reason_code)
        : null;
  const customer = mapCustomer(r, role);
  const caseStatus =
    r.case_status === 'OPEN' || r.case_status === 'ACKNOWLEDGED' || r.case_status === 'RESOLVED'
      ? (r.case_status as 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED')
      : null;
  return {
    ...deliveryFields(r),
    orderId: String(r.id),
    publicCode: String(r.public_code),
    productTitle: r.product_title == null ? 'Chưa có tên sản phẩm' : String(r.product_title),
    quantity: Number(r.quantity),
    amountVnd: nullableVnd(r.amount_vnd),
    customerRef: String(r.customer_id),
    customerDisplay: customer.customerDisplay,
    customerIdMasked: customer.customerIdMasked,
    paymentStatus: String(r.payment_state),
    purchaseStatus: status,
    purchaseState: String(r.purchase_state),
    deliveryState:
      r.fulfillment_state === 'DELIVERED' && r.delivery_verified !== true
        ? 'UNKNOWN'
        : String(r.fulfillment_state),
    safeReasonCode,
    safeReasonMessage: safeReasonCode
      ? (reasonMessages[safeReasonCode] ??
        'Có thông tin cần kiểm tra. Hãy đối chiếu trạng thái hiện tại.')
      : null,
    decisionGuidance: decisionGuidanceFor(status, safeReasonCode),
    supplierOrderRefRedacted: r.supplier_order_code
      ? digest(String(r.supplier_order_code)).slice(0, 16)
      : null,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    deliveredAt:
      r.delivery_verified === true && r.delivered_at
        ? new Date(r.delivered_at).toISOString()
        : null,
    purchaseAttemptCount: Number(r.attempt_count ?? 0),
    deliveryAttemptCount: Number(r.delivery_count ?? 0),
    needsAttention: Boolean(r.attention_flag),
    refundState:
      r.refund_state === 'NONE' ||
      r.refund_state === 'REFUND_PENDING' ||
      r.refund_state === 'REFUNDED'
        ? (r.refund_state as 'NONE' | 'REFUND_PENDING' | 'REFUNDED')
        : 'UNKNOWN',
    reconciliationCaseStatus: caseStatus,
    allowedActions: {
      canRetryDelivery: role === 'owner' && Boolean(r.can_retry_delivery),
      canManualReview: role === 'owner' && Boolean(r.can_manual_review),
    },
    mode: r.payment_mode === 'LIVE' ? 'LIVE' : 'TEST',
  };
}
export class FulfillmentReadRepository {
  constructor(private readonly pool: Pick<Pool, 'query'>) {}
  async retryDelivery(orderId: string, actor: string) {
    const result = await this.pool.query(
      `WITH candidate AS (
        SELECT j.id,o.id order_id FROM worker_jobs j JOIN orders o ON o.id=j.aggregate_id
        JOIN supplier_purchases s ON s.order_id=o.id JOIN fulfillments f ON f.order_id=o.id
        WHERE o.id=$1 AND o.payment_state='PAID' AND o.refund_state='NONE'
          AND o.fulfillment_state='DELIVERY_FAILED' AND s.state='PURCHASED'
          AND j.kind='DELIVERY' AND j.state='FAILED' AND j.payload->>'phase'='P08_LIVE'
          AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state='PENDING')
          AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.state IN ('SENDING','SEND_UNKNOWN'))
          AND NOT EXISTS(SELECT 1 FROM delivery_attempts a WHERE a.fulfillment_id=f.id AND a.outcome IN ('STARTED','UNCERTAIN'))
        FOR UPDATE OF j,o SKIP LOCKED
      ), changed AS (
        UPDATE worker_jobs j SET state='QUEUED',next_run_at=now(),last_error_code=NULL FROM candidate c WHERE j.id=c.id RETURNING c.order_id
      ), audit AS (
        INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) SELECT 'FULFILLMENT_RETRY_DELIVERY','order',order_id,jsonb_build_object('actor',$2::text) FROM changed
      ), cases AS (
        UPDATE reconciliation_cases r SET status='ACKNOWLEDGED',action_audit=jsonb_build_object('actor',$2::text,'action','RETRY_DELIVERY') FROM changed c WHERE r.order_id=c.order_id
      ) SELECT order_id FROM changed`,
      [orderId, actor],
    );
    if (!result.rowCount) throw new FulfillmentError('DELIVERY_RETRY_UNSAFE', 409);
    return { queued: true };
  }
  async manualReview(orderId: string, actor: string) {
    const result = await this.pool.query(
      `WITH locked_jobs AS MATERIALIZED (
        SELECT id,state FROM worker_jobs WHERE aggregate_id=$1 AND kind IN ('PURCHASE','DELIVERY') ORDER BY id FOR UPDATE NOWAIT
      ), candidate AS (
        SELECT o.id,s.id purchase_id FROM orders o LEFT JOIN supplier_purchases s ON s.order_id=o.id
        WHERE o.id=$1 AND o.payment_mode='LIVE' AND o.fulfillment_state<>'DELIVERED'
          AND EXISTS(SELECT 1 FROM locked_jobs) AND NOT EXISTS(SELECT 1 FROM locked_jobs WHERE state='RUNNING')
        FOR UPDATE OF o
      ), paused AS (
        UPDATE worker_jobs j SET state='FAILED',last_error_code='ADMIN_MANUAL_REVIEW'
        FROM candidate c WHERE j.aggregate_id=c.id AND j.kind IN ('PURCHASE','DELIVERY') AND j.state='QUEUED'
      ), cases AS (
        INSERT INTO reconciliation_cases(order_id,supplier_purchase_id,reason_code,action_audit)
        SELECT id,purchase_id,'ADMIN_MANUAL_REVIEW',jsonb_build_object('actor',$2::text) FROM candidate
        ON CONFLICT(order_id) DO UPDATE SET status='OPEN',reason_code='ADMIN_MANUAL_REVIEW',action_audit=EXCLUDED.action_audit RETURNING order_id
      ), audit AS (
        INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) SELECT 'FULFILLMENT_MANUAL_REVIEW','order',order_id,jsonb_build_object('actor',$2::text) FROM cases
      ) SELECT order_id FROM cases`,
      [orderId, actor],
    );
    if (!result.rowCount) throw new FulfillmentError('MANUAL_REVIEW_UNAVAILABLE', 409);
    return { review: true };
  }
  async list(
    query: {
      page?: number;
      limit?: number;
      status?: FulfillmentStatus;
      attentionOnly?: boolean;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    } = {},
    role: 'admin' | 'owner' = 'admin',
  ): Promise<FulfillmentPage> {
    const page = query.page ?? 1,
      limit = query.limit ?? 25;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      (query.status && !statuses.includes(query.status))
    )
      throw new FulfillmentError('INVALID_QUERY', 400);
    const search = query.search?.trim() || null;
    const values = [
      query.status ?? null,
      query.attentionOnly ?? false,
      search ? `%${search}%` : null,
      query.channel === 'UNKNOWN' ? null : query.channel ?? null,
    ];
    const channelWhere = query.channel === 'UNKNOWN'
      ? `${salesChannelSql} IS NULL`
      : `($4::text IS NULL OR ${salesChannelSql}=$4)`;
    const where = ` AND ($1::text IS NULL OR ${stateSql}=$1) AND (NOT $2::boolean OR ${FULFILLMENT_ATTENTION_SQL}) AND ($3::text IS NULL OR o.public_code ILIKE $3 OR COALESCE(o.product_title_snapshot,sp.display_name,'') ILIKE $3 OR COALESCE(s.supplier_order_code,'') ILIKE $3) AND ${channelWhere}`;
    const rows = (
      await this.pool.query(
        `${listSelect}${where} ORDER BY o.created_at DESC,o.id LIMIT $5 OFFSET $6`,
        [...values, limit, (page - 1) * limit],
      )
    ).rows;
    const total = rows[0]
      ? Number(rows[0].total_count)
      : Number(
          (await this.pool.query(`SELECT count(*) ${source}${where}`, values)).rows[0]?.count ?? 0,
        );
    return { items: rows.map((row) => view(row, role)), page, limit, total };
  }
  async detail(id: string, role: 'admin' | 'owner' = 'admin'): Promise<FulfillmentDetail> {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw new FulfillmentError('INVALID_ID', 400);
    const row = (await this.pool.query(`${channelSelect} AND o.id=$1`, [id])).rows[0];
    if (!row) throw new FulfillmentError('FULFILLMENT_NOT_FOUND', 404);
    const [eventsResult, noticeResult] = await Promise.all([
      this.pool.query(
        `SELECT * FROM (${deliveryTimelineSql('$1')}
         UNION ALL SELECT e.id::text,e.kind,e.previous_status,e.next_status,NULL::text,e.reference_hash,e.created_at,NULL::text,NULL::int,NULL::int,'PAYMENT_EVENT'::text FROM payment_events e JOIN payment_intents i ON i.id=e.intent_id WHERE i.order_id=$1
         UNION ALL SELECT id::text,action,NULL::text,metadata->>'state',metadata->>'failureCode',NULL::text,created_at,NULL::text,NULL::int,NULL::int,'AUDIT_LOG'::text
           FROM audit_logs WHERE aggregate_id=$1 AND aggregate_type='order' AND action='RECOVERY_NOTIFICATION_STATE'
         ) timeline ORDER BY created_at ASC,id ASC`,
        [id],
      ),
      this.pool.query(
        'SELECT state,attempts,sent_at,last_error_code,telegram_message_id FROM recovery_notifications WHERE order_id=$1',
        [id],
      ),
    ]);
    const events = eventsResult.rows.map(serializeDeliveryEvent);
    const notice = noticeResult.rows[0];
    return {
      ...view(row, role),
      events,
      secretsRedacted: true,
      recoveryNotification: notice
        ? {
            state: notice.state,
            attempts: notice.attempts,
            sentAt: notice.sent_at ? new Date(notice.sent_at).toISOString() : null,
            lastErrorCode: notice.last_error_code,
            telegramMessageId: notice.telegram_message_id
              ? String(notice.telegram_message_id)
              : null,
          }
        : null,
    };
  }
  async health(): Promise<FulfillmentHealth> {
    const [summaryResult, lastEventResult, queueResult, operationsResult, runtimeResult] =
      await Promise.all([
        this.pool.query(
          `SELECT count(*) FILTER(WHERE EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind='PURCHASE' AND j.state='QUEUED'))::int queued,count(*) FILTER(WHERE s.state='RECONCILING')::int reconciling,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind='DELIVERY' AND j.state='QUEUED'))::int delivery,count(*) FILTER(WHERE o.fulfillment_state='DELIVERY_UNCERTAIN')::int uncertain,count(*) FILTER(WHERE o.payment_mode='LIVE')::int live_count ${source}`,
        ),
        this.pool.query('SELECT max(created_at) last FROM purchase_events'),
        this.pool.query(
          `SELECT COALESCE(extract(epoch FROM now()-min(created_at) FILTER(WHERE state IN ('QUEUED','RUNNING'))),0)::int oldest,COALESCE(sum(GREATEST(attempts-1,0)),0)::int retries,count(*) FILTER(WHERE state='FAILED')::int dead FROM worker_jobs WHERE kind IN ('PURCHASE','DELIVERY')`,
        ),
        this.pool.query(
          "SELECT count(*) FILTER(WHERE purchase_state='PURCHASED' AND fulfillment_state<>'DELIVERED')::int undelivered,count(*) FILTER(WHERE payment_state='PAID' AND fulfillment_state<>'DELIVERED')::int paid_undelivered,count(*) FILTER(WHERE purchase_state IN ('PURCHASE_FAILED','RECONCILING'))::int failures FROM orders WHERE payment_mode IN ('TEST','LIVE')",
        ),
        this.pool.query(
          'SELECT worker_ready_until>now() ready FROM fulfillment_runtime_control WHERE singleton',
        ),
      ]);
    const r = summaryResult.rows[0]!;
    const last = lastEventResult.rows[0]!.last;
    const queue = queueResult.rows[0]!;
    const operations = operationsResult.rows[0]!;
    return {
      mode: Number(r.live_count ?? 0) > 0 ? 'LIVE' : 'TEST',
      livePurchaseEnabled: Boolean(runtimeResult.rows[0]?.ready),
      purchaseQueued: r.queued,
      purchaseReconciling: r.reconciling,
      deliveryQueued: r.delivery,
      deliveryUncertain: r.uncertain,
      lastEventAt: last ? new Date(last).toISOString() : null,
      oldestPendingSeconds: Number(queue.oldest),
      retryAttempts: Number(queue.retries),
      deadLetterCount: Number(queue.dead),
      undeliveredCount: Number(operations.undelivered),
      paidUndeliveredCount: Number(operations.paid_undelivered),
      supplierFailureCount: Number(operations.failures),
    };
  }
  async metrics(): Promise<FulfillmentMetrics> {
    const r = (
      await this.pool.query(
        `SELECT count(*) FILTER(WHERE s.state='PURCHASED')::int purchased,count(*) FILTER(WHERE ${verifiedDeliverySql()})::int delivered,count(*) FILTER(WHERE ${FULFILLMENT_ATTENTION_SQL})::int review,count(*) FILTER(WHERE o.fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN'))::int failure,count(*) FILTER(WHERE o.payment_mode='LIVE')::int live_count ${source}`,
      )
    ).rows[0]!;
    return {
      mode: Number(r.live_count ?? 0) > 0 ? 'LIVE' : 'TEST',
      purchasedCount: r.purchased,
      deliveredCount: r.delivered,
      reviewCount: r.review,
      deliveryFailureCount: r.failure,
    };
  }
}
