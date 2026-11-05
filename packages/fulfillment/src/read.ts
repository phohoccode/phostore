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
  async list(
    query: {
      page?: number;
      limit?: number;
      status?: FulfillmentStatus;
      attentionOnly?: boolean;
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
    const where = ` AND ($1::text IS NULL OR ${stateSql}=$1) AND (NOT $2::boolean OR r.status='OPEN' OR ${stateSql} IN ('RECONCILING','PURCHASE_FAILED','DELIVERY_FAILED','DELIVERY_UNCERTAIN'))`;
    const values = [query.status ?? null, query.attentionOnly ?? false];
    const total = Number(
      (await this.pool.query(`SELECT count(*) ${source}${where}`, values)).rows[0]!.count,
    );
    const rows = (
      await this.pool.query(
        `${select}${where} ORDER BY o.created_at DESC,o.id LIMIT $3 OFFSET $4`,
        [...values, limit, (page - 1) * limit],
      )
    ).rows;
    return { items: rows.map(view), page, limit, total };
  }
  async detail(id: string): Promise<FulfillmentDetail> {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw new FulfillmentError('INVALID_ID', 400);
    const row = (await this.pool.query(`${select} AND o.id=$1`, [id])).rows[0];
    if (!row) throw new FulfillmentError('FULFILLMENT_NOT_FOUND', 404);
    const events = (
      await this.pool.query(
        `SELECT * FROM (SELECT id,kind,previous_state,next_state,reason_code,reference_hash,created_at FROM purchase_events WHERE order_id=$1 UNION ALL SELECT e.id,e.kind,e.previous_status,e.next_status,NULL::text,e.reference_hash,e.created_at FROM payment_events e JOIN payment_intents i ON i.id=e.intent_id WHERE i.order_id=$1) timeline ORDER BY created_at,id LIMIT 100`,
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
    return { ...view(row), events, secretsRedacted: true };
  }
  async health(): Promise<FulfillmentHealth> {
    const r = (
      await this.pool.query(
        `SELECT count(*) FILTER(WHERE EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind='PURCHASE' AND j.state='QUEUED'))::int queued,count(*) FILTER(WHERE s.state='RECONCILING')::int reconciling,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM worker_jobs j WHERE j.aggregate_id=o.id AND j.kind='DELIVERY' AND j.state='QUEUED'))::int delivery,count(*) FILTER(WHERE o.fulfillment_state='DELIVERY_UNCERTAIN')::int uncertain,count(*) FILTER(WHERE o.payment_mode='LIVE')::int live_count ${source}`,
      )
    ).rows[0]!;
    const last = (await this.pool.query('SELECT max(created_at) last FROM purchase_events'))
      .rows[0]!.last;
    return {
      mode: Number(r.live_count ?? 0) > 0 ? 'LIVE' : 'TEST',
      livePurchaseEnabled: Number(r.live_count ?? 0) > 0,
      purchaseQueued: r.queued,
      purchaseReconciling: r.reconciling,
      deliveryQueued: r.delivery,
      deliveryUncertain: r.uncertain,
      lastEventAt: last ? new Date(last).toISOString() : null,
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
