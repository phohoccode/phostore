import { createHash } from 'node:crypto';
import type { Pool, QueryResultRow } from 'pg';
import type {
  FulfillmentStatus,
  FulfillmentView,
  FulfillmentPage,
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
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
const stateSql = `CASE WHEN o.fulfillment_state='DELIVERY_UNCERTAIN' THEN 'DELIVERY_UNCERTAIN' WHEN o.fulfillment_state='DELIVERED' THEN 'DELIVERED' WHEN o.fulfillment_state='DELIVERY_FAILED' THEN 'DELIVERY_FAILED' WHEN o.fulfillment_state='DELIVERING' THEN 'DELIVERING' WHEN s.state='PURCHASED' THEN 'READY_TO_DELIVER' WHEN s.state='FAILED' THEN 'PURCHASE_FAILED' WHEN s.state='RECONCILING' THEN 'RECONCILING' WHEN s.state='PURCHASING' THEN 'PURCHASING' WHEN s.state='QUEUED' THEN 'QUEUED' ELSE 'NOT_STARTED' END`;
const source = `FROM orders o LEFT JOIN supplier_purchases s ON s.order_id=o.id LEFT JOIN reconciliation_cases r ON r.order_id=o.id WHERE o.payment_mode IN ('TEST','LIVE')`;
const select = `SELECT o.id,o.public_code,o.product_title_snapshot,o.quantity,o.payment_state,o.payment_mode,o.created_at,GREATEST(o.updated_at,s.updated_at) updated_at,s.supplier_order_code,s.attempt_count,COALESCE((SELECT max(d.attempt_no) FROM delivery_attempts d JOIN fulfillments f ON f.id=d.fulfillment_id WHERE f.order_id=o.id),0)::int delivery_count,r.reason_code,${stateSql} status ${source}`;
const listSelect = select.replace('SELECT ', 'SELECT count(*) OVER()::int total_count, ');
function view(r: QueryResultRow): FulfillmentView {
  const status = r.status as FulfillmentStatus;
  return {
    orderId: String(r.id),
    publicCode: String(r.public_code),
    productTitle: String(r.product_title_snapshot),
    quantity: Number(r.quantity),
    paymentStatus: String(r.payment_state),
    purchaseStatus: status,
    safeReasonCode: r.reason_code ?? null,
    supplierOrderRefRedacted: r.supplier_order_code
      ? digest(String(r.supplier_order_code)).slice(0, 16)
      : null,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    purchaseAttemptCount: Number(r.attempt_count ?? 0),
    deliveryAttemptCount: r.delivery_count,
    needsAttention:
      r.reason_code != null ||
      ['RECONCILING', 'PURCHASE_FAILED', 'DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(status),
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
    } = {},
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
    const values = [query.status ?? null, query.attentionOnly ?? false, search ? `%${search}%` : null];
    const where = ` AND ($1::text IS NULL OR ${stateSql}=$1) AND (NOT $2::boolean OR r.status='OPEN' OR ${stateSql} IN ('RECONCILING','PURCHASE_FAILED','DELIVERY_FAILED','DELIVERY_UNCERTAIN')) AND ($3::text IS NULL OR o.public_code ILIKE $3 OR COALESCE(o.product_title_snapshot,'') ILIKE $3 OR COALESCE(s.supplier_order_code,'') ILIKE $3)`;
    const rows = (
      await this.pool.query(
        `${listSelect}${where} ORDER BY o.created_at DESC,o.id LIMIT $4 OFFSET $5`,
        [...values, limit, (page - 1) * limit],
      )
    ).rows;
    const total = rows[0]
      ? Number(rows[0].total_count)
      : Number(
          (await this.pool.query(`SELECT count(*) ${source}${where}`, values)).rows[0]?.count ?? 0,
        );
    return { items: rows.map(view), page, limit, total };
  }
  async detail(id: string): Promise<FulfillmentDetail> {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw new FulfillmentError('INVALID_ID', 400);
    const row = (await this.pool.query(`${select} AND o.id=$1`, [id])).rows[0];
    if (!row) throw new FulfillmentError('FULFILLMENT_NOT_FOUND', 404);
    const events = (
      await this.pool.query(
        `SELECT * FROM (SELECT id,kind,previous_state,next_state,reason_code,reference_hash,created_at FROM purchase_events WHERE order_id=$1
         UNION ALL SELECT e.id,e.kind,e.previous_status,e.next_status,NULL::text,e.reference_hash,e.created_at FROM payment_events e JOIN payment_intents i ON i.id=e.intent_id WHERE i.order_id=$1
         UNION ALL SELECT id,action,NULL::text,metadata->>'state',metadata->>'failureCode',NULL::text,created_at
           FROM audit_logs WHERE aggregate_id=$1 AND aggregate_type='order' AND action='RECOVERY_NOTIFICATION_STATE'
         ) timeline ORDER BY created_at,id LIMIT 100`,
        [id],
      )
    ).rows.map((r) => ({
      id: String(r.id),
      kind: String(r.kind),
      previousState: r.previous_state,
      nextState: r.next_state,
      reasonCode: r.reason_code,
      referenceHash: r.reference_hash,
      createdAt: new Date(r.created_at).toISOString(),
    }));
    const notice = (
      await this.pool.query(
        'SELECT state,attempts,sent_at,last_error_code,telegram_message_id FROM recovery_notifications WHERE order_id=$1',
        [id],
      )
    ).rows[0];
    return {
      ...view(row),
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
    const r = (
      await this.pool.query(
        `SELECT count(*) FILTER(WHERE EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind='PURCHASE' AND j.state='QUEUED'))::int queued,count(*) FILTER(WHERE s.state='RECONCILING')::int reconciling,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind='DELIVERY' AND j.state='QUEUED'))::int delivery,count(*) FILTER(WHERE o.fulfillment_state='DELIVERY_UNCERTAIN')::int uncertain,count(*) FILTER(WHERE o.payment_mode='LIVE')::int live_count ${source}`,
      )
    ).rows[0]!;
    const last = (await this.pool.query('SELECT max(created_at) last FROM purchase_events'))
      .rows[0]!.last;
    const queue = (
      await this.pool.query(
        `SELECT COALESCE(extract(epoch FROM now()-min(created_at) FILTER(WHERE state IN ('QUEUED','RUNNING'))),0)::int oldest,COALESCE(sum(GREATEST(attempts-1,0)),0)::int retries,count(*) FILTER(WHERE state='FAILED')::int dead FROM worker_jobs WHERE kind IN ('PURCHASE','DELIVERY')`,
      )
    ).rows[0]!;
    const operations = (
      await this.pool.query(
        "SELECT count(*) FILTER(WHERE purchase_state='PURCHASED' AND fulfillment_state<>'DELIVERED')::int undelivered,count(*) FILTER(WHERE payment_state='PAID' AND fulfillment_state<>'DELIVERED')::int paid_undelivered,count(*) FILTER(WHERE purchase_state IN ('PURCHASE_FAILED','RECONCILING'))::int failures FROM orders",
      )
    ).rows[0]!;
    return {
      mode: Number(r.live_count ?? 0) > 0 ? 'LIVE' : 'TEST',
      livePurchaseEnabled: Boolean(
        (
          await this.pool.query(
            'SELECT worker_ready_until>now() ready FROM fulfillment_runtime_control WHERE singleton',
          )
        ).rows[0]?.ready,
      ),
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
        `SELECT count(*) FILTER(WHERE s.state='PURCHASED')::int purchased,count(*) FILTER(WHERE o.fulfillment_state='DELIVERED')::int delivered,count(*) FILTER(WHERE r.status='OPEN')::int review,count(*) FILTER(WHERE o.fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN'))::int failure,count(*) FILTER(WHERE o.payment_mode='LIVE')::int live_count ${source}`,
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
