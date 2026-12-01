import type { Pool } from 'pg';
import type { AdminCustomerDetail, AdminCustomerDto, AdminCustomerPage } from '@sumistore/contracts';
import {
  type AdminCustomerQuery,
  type AdminCustomerRole,
  type AdminReadRow,
  addParam,
  iso,
  nullableVnd,
  requiredInteger,
  resolveAdminCustomerIdentity,
} from './admin-read-shared.js';
import { listAdminOrders } from './admin-read-orders.js';

function mapCustomer(row: AdminReadRow, role: AdminCustomerRole = 'admin'): AdminCustomerDto {
  const customerId = String(row.id);
  const identity = resolveAdminCustomerIdentity(row, customerId, role);
  return {
    customerRef: customerId,
    displayName: identity.displayName,
    username: identity.username,
    telegramIdMasked: identity.telegramIdMasked,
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

export async function listAdminCustomers(
  pool: Pool,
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
    const p = addParam(values, `%${query.search.trim()}%`);
    where.push(
      `(c.id::text ILIKE ${p} OR EXISTS (SELECT 1 FROM orders so WHERE so.customer_id=c.id AND so.public_code ILIKE ${p}))`,
    );
  }
  const offset = (query.page - 1) * query.limit;
  const limit = addParam(values, query.limit);
  const skip = addParam(values, offset);
  const result = await pool.query({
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
          await pool.query({
            text: `SELECT count(*)::int AS total FROM customers c WHERE ${where.join(' AND ')}`,
            values: values.slice(0, -2),
          })
        ).rows[0]?.total ?? 0,
      );
  return { items, page: query.page, limit: query.limit, total };
}

export async function getAdminCustomer(
  pool: Pool,
  id: string,
  role: AdminCustomerRole = 'admin',
): Promise<AdminCustomerDetail | null> {
  const page = await listAdminCustomers(pool, { page: 1, limit: 1, customerRef: id }, role);
  const item = page.items.find((candidate) => candidate.customerRef === id);
  if (!item) return null;
  const orders = await listAdminOrders(pool, { page: 1, limit: 25, customerRef: id }, role);
  return { ...item, recentOrders: orders.items };
}

export async function auditCustomerIdentityAccess(
  pool: Pool,
  subject: string,
  scope: 'LIST' | 'DETAIL',
  count: number,
): Promise<void> {
  await pool.query(
    `INSERT INTO audit_logs(actor_subject,action,aggregate_type,metadata)
     VALUES($1,'CUSTOMER_IDENTITY_VIEWED','customer',jsonb_build_object('scope',$2::text,'count',$3::int))`,
    [subject, scope, count],
  );
}
