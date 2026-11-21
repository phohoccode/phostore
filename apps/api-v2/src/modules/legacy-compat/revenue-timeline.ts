import type { Pool } from 'pg';
import type { OverviewTimeline, OverviewTimelineRange } from '@sumistore/contracts';

export type RevenueChannel = 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';

export const revenueTimelineSql = `
WITH paid AS (
  SELECT p.received_at, p.amount_vnd,
    o.cost_price_snapshot_vnd::numeric * o.quantity AS cost
  FROM payments p
  JOIN payment_intents i ON i.payment_id=p.id AND i.order_id=p.order_id
  JOIN orders o ON o.id=i.order_id
  WHERE p.received_at >= $1::timestamptz AND p.received_at < $2::timestamptz
    AND i.superseded_by IS NULL
    AND p.status='PAID' AND i.status='PAID' AND o.payment_state='PAID'
    AND i.mode='LIVE' AND o.payment_mode='LIVE'
    AND p.currency='VND' AND i.currency='VND' AND o.payment_currency='VND'
    AND p.provider='PAYOS' AND p.amount_vnd=o.total_snapshot_vnd
), buckets AS (
  SELECT date_trunc($3, received_at AT TIME ZONE 'Asia/Ho_Chi_Minh') AS bucket,
    sum(amount_vnd) AS revenue, count(*) AS orders,
    CASE WHEN count(*) FILTER (WHERE cost IS NULL)>0 THEN NULL ELSE sum(cost) END AS cost
  FROM paid GROUP BY 1
)
SELECT s.bucket AT TIME ZONE 'Asia/Ho_Chi_Minh' AS timestamp,
  to_char(s.bucket, CASE WHEN $3='hour' THEN 'HH24:MI' ELSE 'DD/MM' END) AS time,
  COALESCE(b.revenue,0) AS revenue, COALESCE(b.orders,0) AS orders,
  CASE WHEN b.orders IS NULL THEN 0 ELSE b.cost END AS cost,
  CASE WHEN b.orders IS NULL THEN 0 ELSE b.revenue-b.cost END AS profit
FROM generate_series($1::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh',
  date_trunc($3, $2::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh'),
  CASE WHEN $3='hour' THEN interval '1 hour' ELSE interval '1 day' END) s(bucket)
LEFT JOIN buckets b USING(bucket) ORDER BY s.bucket`;

function safe(value: unknown): number {
  const n = Number(value);
  if (value === null || !Number.isSafeInteger(n)) throw new Error('ADMIN_UNSAFE_INTEGER');
  return n;
}

export async function readRevenueTimeline(
  pool: Pool,
  range: OverviewTimelineRange,
  now = new Date(),
  channel?: RevenueChannel,
): Promise<OverviewTimeline> {
  const days = { today: 1, last7days: 7, last30days: 30 }[range];
  if (!days) throw new Error('INVALID_DATE_RANGE');
  const local = new Date(now.getTime() + 7 * 3600000);
  const midnight =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 7 * 3600000;
  const from = new Date(midnight - (days - 1) * 86400000).toISOString();
  const to = now.toISOString();
  const granularity = range === 'today' ? 'hour' : 'day';
  const channelPredicate =
    channel === 'UNKNOWN'
      ? 'AND COALESCE(o.sales_channel,i.sales_channel) IS NULL'
      : channel
        ? 'AND COALESCE(o.sales_channel,i.sales_channel) = $4::text'
        : '';
  const text = channelPredicate
    ? revenueTimelineSql.replace(
        '    AND i.superseded_by IS NULL',
        `    AND i.superseded_by IS NULL\n    ${channelPredicate}`,
      )
    : revenueTimelineSql;
  const values = channel ? [from, to, granularity, channel] : [from, to, granularity];
  const result = await pool.query({ text, values });
  return {
    range: { from, to, granularity, timeZone: 'Asia/Ho_Chi_Minh' },
    timeline: result.rows.map((row) => ({
      timestamp: new Date(row.timestamp).toISOString(),
      time: String(row.time),
      revenueVnd: safe(row.revenue),
      orderCount: safe(row.orders),
      costVnd: row.cost === null ? null : safe(row.cost),
      profitVnd: row.profit === null ? null : safe(row.profit),
    })),
  };
}
