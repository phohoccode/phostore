import type { Pool } from 'pg';
import type { AdminOverviewDto, CatalogWalletDto } from '@sumistore/contracts';
import {
  type AdminOverviewQuery,
  type AdminReadRow,
  iso,
  nullableVnd,
  orderAttentionSql,
  requiredInteger,
} from './admin-read-shared.js';

export async function readAdminWallet(pool: Pool, maxAgeSeconds: number): Promise<CatalogWalletDto> {
  const result = await pool.query({
    text: `SELECT s.amount_vnd,s.checked_at,s.threshold_vnd,s.is_low,r.status,r.error_code
      FROM supplier_balance_snapshots s LEFT JOIN catalog_sync_runs r ON r.id=s.sync_run_id
      WHERE s.source='SUMISTORE'
      ORDER BY s.checked_at DESC LIMIT 1`,
  });
  const row = result.rows[0] as AdminReadRow | undefined;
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
  const stale = Date.now() - checkedAt.getTime() > maxAgeSeconds * 1000;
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

export async function readAdminOverview(
  pool: Pool,
  maxAgeSeconds: number,
  query: AdminOverviewQuery,
): Promise<AdminOverviewDto> {
  // KPI aggregation and the latest supplier snapshot are independent reads.
  // Running them together keeps the overview latency bounded by the slower query.
  const [result, supplierBalance] = await Promise.all([
    pool.query({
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
    readAdminWallet(pool, maxAgeSeconds),
  ]);
  const liveAmount = requiredInteger(result.rows[0].live_amount);
  const estimatedCost = nullableVnd(result.rows[0].estimated_live_cost);
  const row0 = result.rows[0] as
    | (AdminReadRow & {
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
