import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  PAYMENT_STATUSES,
  type AdminCustomerDto,
  type AdminCustomerPage,
  type AdminCustomerDetail,
  type AdminOverviewDto,
  type OverviewTimeline,
} from '@sumistore/contracts';
import { z } from 'zod';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { customerId } from '../checkout/checkout.model.js';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import {
  health,
  list,
  maskTelegramId,
  metrics,
  nativePaymentChannelSql,
} from './admin-payment-history.js';
import { orderProjection } from '../orders/order-read.sql.js';
import { adminDto, customerDto, type OrderRow } from '../orders/order-read.model.js';
import { nativeCaptureSql } from '../payments/payment.model.js';

const nativeEstimatedCost = `CASE
  WHEN jsonb_typeof(q.supplier_binding_snapshot->'costPriceVnd')='number'
    AND (q.supplier_binding_snapshot->>'costPriceVnd') ~ '^[0-9]{1,16}$'
  THEN (q.supplier_binding_snapshot->>'costPriceVnd')::numeric*q.quantity END`;
const customerProviders = ['SUPABASE', 'GOOGLE', 'TELEGRAM_OIDC', 'TELEGRAM_BOT'] as const;

const date = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const range = z
  .object({ from: date.optional(), to: date.optional() })
  .strict()
  .refine((v) => !v.from || !v.to || Date.parse(v.from) < Date.parse(v.to));
const customerPage = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().trim().max(200).optional(),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
    from: z.string().refine((value) => Number.isFinite(Date.parse(value))).optional(),
    to: z.string().refine((value) => Number.isFinite(Date.parse(value))).optional(),
  })
  .strict();
type CustomerPageFilters = z.infer<typeof customerPage> & { id?: string };

function safeInteger(value: unknown) {
  const n = Number(value);
  if (value == null || !Number.isSafeInteger(n)) throw new Error('MONEY_OUT_OF_RANGE');
  return n;
}
function safeMoney(value: unknown) {
  if (value === null || value === undefined) return null;
  const n = safeInteger(value);
  if (n < 0) throw new Error('MONEY_OUT_OF_RANGE');
  return n;
}
function iso(value: unknown) {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}
function today() {
  const now = new Date(Date.now() + 7 * 3600000);
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 7 * 3600000);
  return { from: from.toISOString(), to: new Date(from.getTime() + 86400000).toISOString() };
}
function parseRange(input: unknown) {
  const parsed = range.safeParse(input);
  if (!parsed.success) throw new BadRequestException('INVALID_QUERY');
  const fallback = today();
  const from = new Date(parsed.data.from ?? fallback.from);
  const to = new Date(parsed.data.to ?? fallback.to);
  if (from >= to || to.getTime() - from.getTime() > 366 * 86400000)
    throw new BadRequestException('INVALID_DATE_RANGE');
  return { from: from.toISOString(), to: to.toISOString() };
}

@Injectable()
/** Native read application service for the V1-compatible admin/customer projections. */
export class AdminReadService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AdminWriteDatabaseService) private readonly adminWriter: AdminWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  private admin<T>(subject: string, task: (db: ReadExecutor) => Promise<T>) {
    return this.database.read(async (db) => {
      await requireMembership(db, subject);
      return task(db);
    });
  }
  private customer<T>(subject: string, task: (db: ReadExecutor, id: string) => Promise<T>) {
    return this.database.read(async (db) => task(db, await customerId(db, subject)));
  }

  overview(input: unknown, subject: string) {
    const r = parseRange(input);
    return this.admin<AdminOverviewDto>(subject, async (db) => {
      const projection = orderProjection(
        'WHERE o.created_at >= $1::timestamptz AND o.created_at < $2::timestamptz',
        this.config.API_V2_PAYMENT_ENABLED
          ? 'WHERE p.created_at >= $1::timestamptz AND p.created_at < $2::timestamptz'
          : undefined,
      );
      const native = this.config.API_V2_PAYMENT_ENABLED
        ? `UNION ALL
             SELECT p.is_paid,p.fulfillment_state='DELIVERED',p.needs_attention,
               p.amount_vnd,p.mode,${nativeEstimatedCost}
             FROM projected p JOIN api_v2_payments v ON v.id=p.id
             JOIN api_v2_checkout_intents q ON q.id=v.checkout_intent_id AND q.customer_id=v.customer_id
             WHERE p.native_order`
        : '';
      const row = (
        await db.query(
          `${projection}, facts AS (
             SELECT p.is_paid AS paid,p.fulfillment_state='DELIVERED' AS delivered,
               p.needs_attention AS attention,p.amount_vnd AS amount,NULLIF(p.mode,'UNKNOWN') AS mode,
               o.cost_price_snapshot_vnd::numeric*o.quantity AS cost
             FROM projected p JOIN orders o ON o.id=p.id WHERE NOT p.native_order
             ${native}
           )
           SELECT count(*)::int AS total,
             count(*) FILTER (WHERE paid)::int AS paid,
             count(*) FILTER (WHERE delivered)::int AS delivered,
             count(*) FILTER (WHERE attention)::int AS attention,
             COALESCE(sum(amount) FILTER (WHERE paid AND mode='TEST'),0) AS test_amount,
             COALESCE(sum(amount) FILTER (WHERE paid AND mode='LIVE'),0) AS live_amount,
             CASE WHEN count(*) FILTER (WHERE paid AND mode='LIVE' AND cost IS NULL)>0 THEN NULL
               ELSE COALESCE(sum(cost) FILTER (WHERE paid AND mode='LIVE'),0) END AS live_cost,
             CASE WHEN count(*) FILTER (WHERE paid AND mode IS NULL)>0
               THEN COALESCE(sum(amount) FILTER (WHERE paid AND mode IS NULL),0) ELSE NULL END AS unknown_amount
           FROM facts`,
          [r.from, r.to],
        )
      ).rows[0]!;
      const liveAmount = safeInteger(row.live_amount);
      const liveCost = safeMoney(row.live_cost);
      const wallet = (await db.query(
        `SELECT s.amount_vnd,s.checked_at,s.threshold_vnd,s.is_low,r.status,r.error_code
         FROM supplier_balance_snapshots s LEFT JOIN catalog_sync_runs r ON r.id=s.sync_run_id
         WHERE s.source='SUMISTORE' ORDER BY s.checked_at DESC LIMIT 1`,
      )).rows[0];
      const workers = (await db.query(
        `SELECT (SELECT worker_ready_until FROM fulfillment_runtime_control WHERE singleton) AS v1_until,
           (SELECT value->>'lastHeartbeatAt' FROM settings WHERE key='catalog_sync_scheduler') AS scheduler_at,
           EXISTS(SELECT 1 FROM worker_jobs WHERE state='FAILED'
             AND updated_at > now()-interval '1 hour') AS v1_failed
           ${this.config.API_V2_WORKER_ENABLED ? `,
             (SELECT lease_until FROM api_v2_worker_leases WHERE singleton AND owner='V2') AS v2_until,
             EXISTS(SELECT 1 FROM api_v2_worker_dead_letters WHERE created_at > now()-interval '1 hour') AS v2_failed
           ` : ''}`,
      )).rows[0]!;
      const now = Date.now();
      const checkedAt = iso(wallet?.checked_at);
      const stale = checkedAt !== null && now - Date.parse(checkedAt) > this.config.API_V2_STOCK_MAX_AGE_SECONDS * 1000;
      const schedulerAt = iso(workers.scheduler_at);
      const leases = [iso(workers.v1_until), iso(workers.v2_until)].filter((at) => at !== null);
      const workerActive = leases.some((until) => Date.parse(until) > now) ||
        (schedulerAt !== null && Date.parse(schedulerAt) > now - 180000);
      const workerState = workers.v1_failed || workers.v2_failed ? 'DEGRADED'
        : workerActive ? 'ONLINE' : leases.length || schedulerAt !== null ? 'OFFLINE' : 'UNKNOWN';
      return {
        range: { ...r, timeZone: 'Asia/Ho_Chi_Minh' },
        orders: {
          total: Number(row.total),
          paid: Number(row.paid),
          delivered: Number(row.delivered),
          attention: Number(row.attention),
        },
        paidAmountVnd: {
          test: safeInteger(row.test_amount),
          live: liveAmount,
          unknown: safeMoney(row.unknown_amount),
        },
        estimatedSupplierCostVnd: liveCost,
        estimatedGrossProfitVnd: liveCost === null ? null : liveAmount - liveCost,
        supplierBalance: {
          supplierBalanceVnd: safeMoney(wallet?.amount_vnd),
          supplierBalanceCheckedAt: checkedAt,
          lowBalanceThresholdVnd: wallet ? safeInteger(wallet.threshold_vnd) : 0,
          isLowBalance: checkedAt === null || stale ? null : Boolean(wallet?.is_low),
          freshness: checkedAt === null ? 'UNKNOWN' : stale || wallet?.status === 'FAILED' ? 'STALE' : 'FRESH',
          lastErrorCode: wallet?.status === 'FAILED' && wallet.error_code ? String(wallet.error_code) : null,
          recentTransactions: [],
        },
        workerState,
        dataUpdatedAt: new Date().toISOString(),
      };
    });
  }
  revenueTimeline(input: unknown, subject: string) {
    const q = z
      .object({
        range: z.enum(['today', 'last7days', 'last30days']).default('today'),
        channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
      })
      .strict()
      .safeParse(input);
    if (!q.success) throw new BadRequestException();
    const timeZone = 'Asia/Ho_Chi_Minh';
    const now = new Date();
    const local = new Date(now.getTime() + 7 * 3600000);
    const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) -
      7 * 3600000;
    const days = { today: 1, last7days: 7, last30days: 30 }[q.data.range];
    const from = new Date(midnight - (days - 1) * 86400000).toISOString();
    const to = now.toISOString();
    const granularity = q.data.range === 'today' ? 'hour' : 'day';
    return this.admin<OverviewTimeline>(subject, async (db) => {
      const native = this.config.API_V2_PAYMENT_ENABLED
        ? `UNION ALL
             SELECT capture.received_at,v.amount_vnd,${nativeEstimatedCost}
             FROM api_v2_payments v
             JOIN api_v2_checkout_intents q ON q.id=v.checkout_intent_id AND q.customer_id=v.customer_id
             JOIN ${nativeCaptureSql('v')}
             WHERE capture.received_at >= $1::timestamptz AND capture.received_at < $2::timestamptz
               AND v.status='PAID' AND v.mode='LIVE'
               AND ($4::text IS NULL OR COALESCE((${nativePaymentChannelSql}),'UNKNOWN')=$4)`
        : '';
      const rows = (
        await db.query(
          `WITH paid AS (
             SELECT p.received_at, p.amount_vnd, o.cost_price_snapshot_vnd::numeric*o.quantity AS cost
             FROM payments p
             JOIN payment_intents i ON i.payment_id=p.id AND i.order_id=p.order_id
             JOIN orders o ON o.id=i.order_id
             WHERE p.received_at >= $1::timestamptz AND p.received_at < $2::timestamptz
               AND i.superseded_by IS NULL
               AND p.status='PAID' AND i.status='PAID' AND o.payment_state='PAID'
               AND i.mode='LIVE' AND o.payment_mode='LIVE'
               AND p.currency='VND' AND i.currency='VND' AND o.payment_currency='VND'
               AND p.provider='PAYOS' AND p.amount_vnd=o.total_snapshot_vnd
               AND ($4::text IS NULL OR CASE WHEN $4='UNKNOWN'
                 THEN COALESCE(o.sales_channel,i.sales_channel) IS NULL
                 ELSE COALESCE(o.sales_channel,i.sales_channel)=$4 END)
             ${native}
           ), buckets AS (
             SELECT date_trunc($3,received_at AT TIME ZONE 'Asia/Ho_Chi_Minh') AS bucket,
               sum(amount_vnd) AS revenue,count(*) AS orders,
               CASE WHEN count(cost)=count(*) THEN sum(cost) END AS cost
             FROM paid GROUP BY 1
           )
           SELECT s.bucket AT TIME ZONE 'Asia/Ho_Chi_Minh' AS timestamp,
             to_char(s.bucket,CASE WHEN $3='hour' THEN 'HH24:MI' ELSE 'DD/MM' END) AS time,
             COALESCE(b.revenue,0) AS revenue,COALESCE(b.orders,0) AS orders,
             CASE WHEN b.orders IS NULL THEN 0 ELSE b.cost END AS cost,
             CASE WHEN b.orders IS NULL THEN 0 ELSE b.revenue-b.cost END AS profit
           FROM generate_series($1::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh',
             date_trunc($3,$2::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh'),
             CASE WHEN $3='hour' THEN interval '1 hour' ELSE interval '1 day' END) s(bucket)
           LEFT JOIN buckets b USING(bucket) ORDER BY s.bucket`,
          [from, to, granularity, q.data.channel ?? null],
        )
      ).rows;
      return {
        range: { from, to, granularity, timeZone },
        timeline: rows.map((row) => ({
          timestamp: new Date(row.timestamp).toISOString(),
          time: String(row.time),
          revenueVnd: safeInteger(row.revenue),
          orderCount: safeInteger(row.orders),
          costVnd: row.cost === null ? null : safeInteger(row.cost),
          profitVnd: row.profit === null ? null : safeInteger(row.profit),
        })),
      };
    });
  }
  customers(input: unknown, subject: string) {
    const q = customerPage.safeParse(input);
    if (!q.success) throw new BadRequestException('INVALID_QUERY');
    return this.adminCustomerRead(subject, 'LIST', (db, owner) => this.readCustomerPage(db, q.data, owner));
  }

  customerDetail(id: string, subject: string) {
    if (!z.string().uuid().safeParse(id).success)
      throw new BadRequestException('INVALID_CUSTOMER_ID');
    return this.adminCustomerRead<AdminCustomerDetail>(subject, 'DETAIL', async (db, owner) => {
      const result = await this.readCustomerPage(db, { id, page: 1, limit: 1 }, owner);
      const customer = result.items[0];
      if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
      const projection = orderProjection(
        'WHERE o.customer_id=$1::uuid',
        this.config.API_V2_PAYMENT_ENABLED ? 'WHERE p.customer_id=$1::uuid' : undefined,
      );
      const orders = (await db.query<OrderRow>(
        `${projection} SELECT * FROM projected ORDER BY created_at DESC,id DESC LIMIT 25`,
        [id],
      )).rows;
      return { ...customer, recentOrders: orders.map(adminDto) };
    });
  }

  private async adminCustomerRead<T extends AdminCustomerPage | AdminCustomerDetail>(
    subject: string,
    scope: 'LIST' | 'DETAIL',
    read: (db: ReadExecutor, owner: boolean) => Promise<T>,
  ) {
    const { owner, data } = await this.database.read(async (db) => {
      const role = await requireMembership(db, subject);
      const owner = role === 'OWNER' && this.config.API_V2_ADMIN_WRITES_ENABLED;
      return { owner, data: await read(db, owner) };
    });
    if (owner) {
      await this.adminWriter.transaction(async (db) => {
        await requireOwner(db, subject);
        await db.query(
          `INSERT INTO audit_logs(actor_subject,action,aggregate_type,metadata)
           VALUES($1,'CUSTOMER_IDENTITY_VIEWED','customer',jsonb_build_object('scope',$2::text,'count',$3::int))`,
          [subject, scope, 'items' in data ? data.items.length : 1],
        );
      });
    }
    return data;
  }

  private async readCustomerPage(
    db: ReadExecutor,
    q: CustomerPageFilters,
    owner: boolean,
  ): Promise<AdminCustomerPage> {
    const values: unknown[] = [];
    const where: string[] = [];
    const bind = (value: unknown) => {
      values.push(value);
      return '$' + values.length;
    };
    const nativeEnabled = this.config.API_V2_PAYMENT_ENABLED;
    if (q.id) where.push(`c.id=${bind(q.id)}::uuid`);
    if (q.from) where.push(`c.created_at>=${bind(new Date(q.from).toISOString())}::timestamptz`);
    if (q.to) where.push(`c.created_at<${bind(new Date(q.to).toISOString())}::timestamptz`);
    if (q.search) {
      const term = bind(`%${q.search}%`);
      where.push(`(c.id::text ILIKE ${term} OR EXISTS(SELECT 1 FROM orders o
        WHERE o.customer_id=c.id AND o.public_code ILIKE ${term})
        ${nativeEnabled ? `OR EXISTS(SELECT 1 FROM api_v2_payments v
          WHERE v.customer_id=c.id AND ('V2-'||v.order_code) ILIKE ${term})` : ''})`);
    }
    if (q.channel) {
      const channel = bind(q.channel);
      where.push(`(EXISTS(SELECT 1 FROM orders o
        LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
        WHERE o.customer_id=c.id AND COALESCE(o.sales_channel,i.sales_channel,'UNKNOWN')=${channel})
        ${nativeEnabled ? `OR EXISTS(SELECT 1 FROM api_v2_payments v
          JOIN api_v2_checkout_intents q ON q.id=v.checkout_intent_id AND q.customer_id=v.customer_id
          WHERE v.customer_id=c.id AND COALESCE((${nativePaymentChannelSql}),'UNKNOWN')=${channel})` : ''})`);
    }
    const limit = bind(q.limit);
    const offset = bind((q.page - 1) * q.limit);
    const projection = orderProjection(
      'WHERE o.customer_id IN (SELECT id FROM page)',
      nativeEnabled ? 'WHERE p.customer_id IN (SELECT id FROM page)' : undefined,
    );
    const result = (await db.query<{ total: number; items: Record<string, unknown>[] }>(
      `WITH matched AS (
         SELECT c.id,c.created_at FROM customers c ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ), page AS (
         SELECT id,created_at FROM matched ORDER BY created_at DESC,id DESC LIMIT ${limit} OFFSET ${offset}
       ), ${projection.slice('WITH '.length)}, stats AS (
         SELECT customer_id,count(*)::int AS order_count,count(*) FILTER (WHERE is_paid)::int AS paid_order_count,
           count(*) FILTER (WHERE fulfillment_state='DELIVERED')::int AS delivered_order_count,
           count(*) FILTER (WHERE mode='TEST')::int AS test_order_count,
           count(*) FILTER (WHERE mode='LIVE')::int AS live_order_count,
           COALESCE(sum(amount_vnd) FILTER (WHERE is_paid AND mode='TEST'),0)::text AS test_spend_vnd,
           COALESCE(sum(amount_vnd) FILTER (WHERE is_paid AND mode='LIVE'),0)::text AS live_spend_vnd,
           sum(amount_vnd) FILTER (WHERE is_paid AND mode='UNKNOWN')::text AS unknown_spend_vnd,
           array_agg(DISTINCT channel) FILTER (WHERE channel IN ('TELEGRAM_QR','TELEGRAM_STARS','WEBSITE')) AS sales_channels
         FROM projected GROUP BY customer_id
       ), items AS (
         SELECT p.id,p.created_at,s.* ${owner ? `,
           c.telegram_user_id::text,c.telegram_username,c.telegram_first_name,c.telegram_last_name,c.telegram_profile_updated_at` : ''}
         FROM page p JOIN customers c ON c.id=p.id LEFT JOIN stats s ON s.customer_id=p.id
       )
       SELECT (SELECT count(*)::int FROM matched) AS total,
         COALESCE((SELECT jsonb_agg(items ORDER BY created_at DESC,id DESC) FROM items),'[]'::jsonb) AS items`,
      values,
    )).rows[0]!;
    return {
      items: result.items.map((row): AdminCustomerDto => {
        const id = String(row.id);
        const username = owner && row.telegram_username ? '@' + String(row.telegram_username) : null;
        const name = owner
          ? [row.telegram_first_name, row.telegram_last_name].map((part) => String(part ?? '').trim()).filter(Boolean).join(' ')
          : '';
        const profileUpdatedAt = iso(row.telegram_profile_updated_at);
        return {
          customerRef: id,
          displayName: name || username || `Khách hàng #${id.slice(0, 8)}`,
          username,
          telegramIdMasked: owner ? maskTelegramId(row.telegram_user_id ? String(row.telegram_user_id) : null) : null,
          identityState: owner ? (profileUpdatedAt ? 'RECORDED' : 'NOT_COLLECTED') : 'REDACTED',
          telegramProfileUpdatedAt: owner ? profileUpdatedAt : null,
          createdAt: String(row.created_at),
          orderCount: safeInteger(row.order_count ?? 0),
          paidOrderCount: safeInteger(row.paid_order_count ?? 0),
          deliveredOrderCount: safeInteger(row.delivered_order_count ?? 0),
          testOrderCount: safeInteger(row.test_order_count ?? 0),
          liveOrderCount: safeInteger(row.live_order_count ?? 0),
          testSpendVnd: safeInteger(row.test_spend_vnd ?? 0),
          liveSpendVnd: safeInteger(row.live_spend_vnd ?? 0),
          unknownSpendVnd: safeMoney(row.unknown_spend_vnd),
          salesChannels: Array.isArray(row.sales_channels) ? row.sales_channels : [],
        };
      }),
      page: q.page,
      limit: q.limit,
      total: result.total,
    };
  }
  payments(input: unknown, subject: string, attentionOnly = false) {
    const filters = z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
      search: z.string().trim().max(200).optional(),
      channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
      dateField: z.enum(['createdAt', 'paidAt']).default('createdAt'),
      status: z.enum([...PAYMENT_STATUSES, 'CANCEL_PENDING']).optional(),
    }).strict();
    const parsed = (attentionOnly ? filters.omit({ status: true }) : filters).safeParse(input);
    if (!parsed.success) throw new BadRequestException('INVALID_QUERY');
    return this.database.read(async (db) => {
      const role = await requireMembership(db, subject);
      const { status, ...query } = filters.parse(parsed.data);
      return list(
        db,
        { ...query, attentionOnly, ...(status ? { status } : {}) },
        role === 'OWNER' ? 'owner' : 'admin',
        this.config.API_V2_PAYMENT_ENABLED,
      );
    });
  }

  paymentSummary(subject: string) {
    return this.admin(subject, (db) => metrics(db, this.paymentMode()));
  }

  paymentHealth(subject: string) {
    return this.admin(subject, (db) => health(db, this.paymentMode()));
  }

  private paymentMode() {
    return this.config.API_V2_PAYMENT_LIVE_ENABLED ? 'LIVE'
      : this.config.API_V2_PAYMENT_ENABLED ? 'TEST' : 'DISABLED';
  }

  customerProfile(subject: string) {
    return this.customer(subject, async (db, id) => ({
      ...await this.readCustomerProfile(db, id),
      subject,
    }));
  }

  private async readCustomerProfile(db: ReadExecutor, id: string) {
    const row = (await db.query('SELECT email,created_at FROM customers WHERE id=$1::uuid', [id])).rows[0];
    if (!row) throw new NotFoundException('CUSTOMER_NOT_FOUND');
    return {
      customerId: id,
      email: row.email ?? null,
      createdAt: iso(row.created_at),
      linkedProviders: await this.linkedProviders(db, id),
    };
  }

  private async linkedProviders(db: ReadExecutor, id: string) {
    const providers = (await db.query<{ provider: string }>(
      'SELECT DISTINCT provider FROM customer_identities WHERE customer_id=$1::uuid AND verified_at IS NOT NULL',
      [id],
    )).rows;
    return customerProviders.map((provider) => ({
      provider,
      linked: providers.some((row) => row.provider === provider),
    }));
  }

  private async customerOrderSummary(db: ReadExecutor, id: string, withRecent: boolean) {
    const projection = orderProjection(
      'WHERE o.customer_id=$1::uuid',
      this.config.API_V2_PAYMENT_ENABLED ? 'WHERE p.customer_id=$1::uuid' : undefined,
    );
    const row = (await db.query<{ total: number; paid: number; delivered: number;
      pending: number; amount: string; recent?: OrderRow[] }>(
      `${projection} SELECT count(*)::int AS total,count(*) FILTER (WHERE is_paid)::int AS paid,
        count(*) FILTER (WHERE fulfillment_state='DELIVERED')::int AS delivered,
        count(*) FILTER (WHERE payment_status<>'CANCELED'
          AND payment_state NOT IN ('PAYMENT_EXPIRED','PAYMENT_CANCELED')
          AND NOT(is_paid AND fulfillment_state='DELIVERED'))::int AS pending,
        COALESCE(sum(amount_vnd) FILTER (WHERE is_paid),0) AS amount
        ${withRecent ? `,(SELECT COALESCE(json_agg(recent ORDER BY created_at DESC,id DESC),'[]'::json)
          FROM (SELECT * FROM projected ORDER BY created_at DESC,id DESC LIMIT 5) recent) AS recent` : ''}
        FROM projected`,
      [id],
    )).rows[0]!;
    return {
      overview: {
        orderCount: row.total,
        paidOrderCount: row.paid,
        deliveredOrderCount: row.delivered,
        pendingOrderCount: row.pending,
        paidAmountVnd: safeInteger(row.amount),
        currency: 'VND',
      },
      orders: {
        items: (row.recent ?? []).map(customerDto),
        page: 1,
        limit: 5,
        total: row.total,
        hasNext: row.total > 5,
      },
    };
  }

  customerOverview(subject: string) {
    return this.customer(subject, async (db, id) => (await this.customerOrderSummary(db, id, false)).overview);
  }

  customerDashboard(subject: string) {
    return this.customer(subject, async (db, id) => ({
      profile: await this.readCustomerProfile(db, id),
      ...await this.customerOrderSummary(db, id, true),
    }));
  }

  customerConnections(subject: string) {
    return this.customer(subject, async (db, id) => ({
      items: await this.linkedProviders(db, id),
      linkingSupported: Boolean(this.config.API_V2_TELEGRAM_BOT_USERNAME && this.config.API_V2_TELEGRAM_DATABASE_URL),
    }));
  }
}
