import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { customerId } from '../checkout/checkout.model.js';

const date = z.string().datetime({ offset: true });
const range = z
  .object({ from: date.optional(), to: date.optional() })
  .strict()
  .refine((v) => !v.from || !v.to || Date.parse(v.from) < Date.parse(v.to));
const page = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().trim().max(200).optional(),
  })
  .strict();

function safeMoney(value: unknown) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('MONEY_OUT_OF_RANGE');
  return n;
}
function iso(value: unknown) {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}
function today() {
  const now = new Date();
  const from = new Date(
    now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }) + 'T00:00:00+07:00',
  );
  return { from: from.toISOString(), to: new Date(from.getTime() + 86400000).toISOString() };
}
function parseRange(input: unknown) {
  const parsed = range.safeParse(input);
  if (!parsed.success) throw new BadRequestException();
  const fallback = today();
  return { from: parsed.data.from ?? fallback.from, to: parsed.data.to ?? fallback.to };
}

@Injectable()
export class LegacyParityService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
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
    return this.admin(subject, async (db) => {
      const row = (
        await db.query(
          `SELECT count(*)::int AS total,count(*) FILTER (WHERE payment_state='PAID')::int AS paid,count(*) FILTER (WHERE fulfillment_state='DELIVERED')::int AS delivered,count(*) FILTER (WHERE payment_state IN ('PAYMENT_REVIEW','PAYMENT_MISMATCH') OR purchase_state IN ('RECONCILING','PURCHASE_FAILED') OR fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN'))::int AS attention,COALESCE(sum(CASE WHEN payment_state='PAID' THEN COALESCE(total_snapshot_vnd,sale_price_snapshot_vnd::numeric*quantity) ELSE 0 END),0) AS paid_amount FROM orders WHERE created_at >= $1::timestamptz AND created_at < $2::timestamptz`,
          [r.from, r.to],
        )
      ).rows[0]!;
      return {
        range: { ...r, timeZone: 'Asia/Ho_Chi_Minh' },
        orders: {
          total: Number(row.total),
          paid: Number(row.paid),
          delivered: Number(row.delivered),
          attention: Number(row.attention),
        },
        paidAmountVnd: { test: safeMoney(row.paid_amount), live: 0, unknown: null },
        estimatedSupplierCostVnd: null,
        estimatedGrossProfitVnd: null,
        supplierBalance: null,
        workerState: 'UNKNOWN',
        dataUpdatedAt: new Date().toISOString(),
      };
    });
  }
  revenueTimeline(input: unknown, subject: string) {
    const q = z
      .object({
        range: z.enum(['today', 'last7days', 'last30days']).default('today'),
        channel: z.string().optional(),
      })
      .strict()
      .safeParse(input);
    if (!q.success) throw new BadRequestException();
    const end = new Date();
    const start = new Date(
      end.getTime() -
        (q.data.range === 'last30days' ? 30 : q.data.range === 'last7days' ? 7 : 1) * 86400000,
    );
    return this.admin(subject, async (db) => {
      const rows = (
        await db.query(
          `SELECT date_trunc('day',created_at) AS day,count(*)::int AS orders,COALESCE(sum(CASE WHEN payment_state='PAID' THEN COALESCE(total_snapshot_vnd,sale_price_snapshot_vnd::numeric*quantity) ELSE 0 END),0) AS amount FROM orders WHERE created_at >= $1 AND created_at < $2 AND ($3::text IS NULL OR sales_channel=$3) GROUP BY 1 ORDER BY 1`,
          [start.toISOString(), end.toISOString(), q.data.channel ?? null],
        )
      ).rows;
      return {
        range: q.data.range,
        items: rows.map((row) => ({
          date: iso(row.day),
          orders: Number(row.orders),
          amountVnd: safeMoney(row.amount),
        })),
      };
    });
  }
  customers(input: unknown, subject: string) {
    const q = page.safeParse(input);
    if (!q.success) throw new BadRequestException();
    return this.admin(subject, async (db) => {
      const term = q.data.search ? `%${q.data.search}%` : null;
      const rows = (
        await db.query(
          `SELECT c.id,c.created_at,count(o.id)::int AS order_count,count(o.id) FILTER (WHERE o.payment_state='PAID')::int AS paid_order_count,count(o.id) FILTER (WHERE o.fulfillment_state='DELIVERED')::int AS delivered_order_count,COALESCE(sum(CASE WHEN o.payment_state='PAID' THEN COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) ELSE 0 END),0) AS spend FROM customers c LEFT JOIN orders o ON o.customer_id=c.id WHERE ($1::text IS NULL OR c.id::text ILIKE $1 OR EXISTS(SELECT 1 FROM orders so WHERE so.customer_id=c.id AND so.public_code ILIKE $1)) GROUP BY c.id,c.created_at ORDER BY c.created_at DESC,c.id DESC LIMIT $2 OFFSET $3`,
          [term, q.data.limit, (q.data.page - 1) * q.data.limit],
        )
      ).rows;
      const total =
        (
          await db.query(
            `SELECT count(*)::int AS total FROM customers c WHERE ($1::text IS NULL OR c.id::text ILIKE $1)`,
            [term],
          )
        ).rows[0]?.total ?? 0;
      return {
        items: rows.map((row) => ({
          customerRef: String(row.id),
          createdAt: iso(row.created_at),
          orderCount: Number(row.order_count),
          paidOrderCount: Number(row.paid_order_count),
          deliveredOrderCount: Number(row.delivered_order_count),
          spendVnd: safeMoney(row.spend),
        })),
        page: q.data.page,
        limit: q.data.limit,
        total: Number(total),
      };
    });
  }
  customerDetail(id: string, subject: string) {
    return this.admin(subject, async (db) => {
      const row = (
        await db.query(`SELECT c.id,c.created_at,c.email FROM customers c WHERE c.id=$1::uuid`, [
          id,
        ])
      ).rows[0];
      if (!row) throw new NotFoundException();
      const orders = (
        await db.query(
          `SELECT id,public_code,product_title_snapshot,quantity,total_snapshot_vnd,payment_state,purchase_state,fulfillment_state,created_at FROM orders WHERE customer_id=$1::uuid ORDER BY created_at DESC,id DESC LIMIT 25`,
          [id],
        )
      ).rows;
      return {
        customerRef: String(row.id),
        email: row.email ?? null,
        createdAt: iso(row.created_at),
        recentOrders: orders.map((o) => ({
          id: o.id,
          publicCode: o.public_code,
          productTitle: o.product_title_snapshot,
          quantity: Number(o.quantity),
          amountVnd: safeMoney(o.total_snapshot_vnd),
          paymentState: o.payment_state,
          purchaseState: o.purchase_state,
          fulfillmentState: o.fulfillment_state,
          createdAt: iso(o.created_at),
        })),
      };
    });
  }
  payments(input: unknown, subject: string) {
    const q = page.safeParse(input);
    if (!q.success) throw new BadRequestException();
    return this.admin(subject, async (db) => {
      const rows = (
        await db.query(
          `SELECT i.id,i.order_code,i.status,i.mode,i.sales_channel,i.currency,i.created_at,o.public_code,o.customer_id,COALESCE(o.total_snapshot_vnd,o.sale_price_snapshot_vnd::numeric*o.quantity) AS amount FROM payment_intents i JOIN orders o ON o.id=i.order_id ORDER BY i.created_at DESC,i.id DESC LIMIT $1 OFFSET $2`,
          [q.data.limit, (q.data.page - 1) * q.data.limit],
        )
      ).rows;
      const total =
        (await db.query('SELECT count(*)::int AS total FROM payment_intents')).rows[0]?.total ?? 0;
      return {
        items: rows.map((r) => ({
          id: r.id,
          orderCode: String(r.order_code),
          status: r.status,
          mode: r.mode,
          channel: r.sales_channel,
          currency: r.currency,
          amountVnd: safeMoney(r.amount),
          orderCodePublic: r.public_code,
          customerRef: `customer-${String(r.customer_id).slice(0, 8)}`,
          createdAt: iso(r.created_at),
        })),
        page: q.data.page,
        limit: q.data.limit,
        total: Number(total),
      };
    });
  }
  paymentSummary(subject: string) {
    return this.admin(subject, async (db) => {
      const rows = (
        await db.query(`SELECT status,count(*)::int AS count FROM payment_intents GROUP BY status`)
      ).rows;
      return {
        byStatus: Object.fromEntries(rows.map((r) => [r.status, Number(r.count)])),
        currency: 'VND',
      };
    });
  }
  paymentHealth(subject: string) {
    return this.admin(subject, async (db) => ({
      owner: 'V1',
      live: false,
      pending: Number(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM payment_intents WHERE status IN ('CREATE_PENDING','PENDING','PAYMENT_REVIEW')",
          )
        ).rows[0]?.n ?? 0,
      ),
      webhookInboxPending: Number(
        (
          await db.query(
            'SELECT count(*)::int AS n FROM payment_event_inbox WHERE processed_at IS NULL',
          )
        ).rows[0]?.n ?? 0,
      ),
    }));
  }
  fulfillment(input: unknown, subject: string) {
    const q = page.safeParse(input);
    if (!q.success) throw new BadRequestException();
    return this.admin(subject, async (db) => {
      const rows = (
        await db.query(
          `SELECT o.id,o.public_code,o.product_title_snapshot,o.quantity,o.payment_state,o.purchase_state,o.fulfillment_state,o.created_at,o.updated_at FROM orders o ORDER BY o.created_at DESC,o.id DESC LIMIT $1 OFFSET $2`,
          [q.data.limit, (q.data.page - 1) * q.data.limit],
        )
      ).rows;
      const total =
        (await db.query('SELECT count(*)::int AS total FROM orders')).rows[0]?.total ?? 0;
      return {
        items: rows.map((r) => ({
          id: r.id,
          publicCode: r.public_code,
          productTitle: r.product_title_snapshot,
          quantity: Number(r.quantity),
          paymentState: r.payment_state,
          purchaseState: r.purchase_state,
          fulfillmentState: r.fulfillment_state,
          createdAt: iso(r.created_at),
          updatedAt: iso(r.updated_at),
        })),
        page: q.data.page,
        limit: q.data.limit,
        total: Number(total),
      };
    });
  }
  fulfillmentHealth(subject: string) {
    return this.admin(subject, async (db) => ({
      owner: 'V1',
      workerState: 'V1_OWNER_ACTIVE',
      pending: Number(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM orders WHERE fulfillment_state IN ('DELIVERING','DELIVERY_UNCERTAIN','DELIVERY_FAILED')",
          )
        ).rows[0]?.n ?? 0,
      ),
    }));
  }
  fulfillmentMetrics(subject: string) {
    return this.admin(subject, async (db) => {
      const rows = (
        await db.query(
          `SELECT fulfillment_state,count(*)::int AS count FROM orders GROUP BY fulfillment_state`,
        )
      ).rows;
      return {
        owner: 'V1',
        byState: Object.fromEntries(rows.map((r) => [r.fulfillment_state, Number(r.count)])),
      };
    });
  }
  customerProfile(subject: string) {
    return this.customer(subject, async (db, id) => {
      const row = (
        await db.query('SELECT id,email,created_at FROM customers WHERE id=$1::uuid', [id])
      ).rows[0];
      if (!row) throw new NotFoundException();
      const providers = (
        await db.query(
          'SELECT DISTINCT provider FROM customer_identities WHERE customer_id=$1::uuid AND verified_at IS NOT NULL',
          [id],
        )
      ).rows.map((r) => r.provider);
      return {
        customerId: id,
        email: row.email ?? null,
        createdAt: iso(row.created_at),
        linkedProviders: ['SUPABASE', 'TELEGRAM'].map((provider) => ({
          provider,
          linked: providers.includes(provider),
        })),
      };
    });
  }
  customerOverview(subject: string) {
    return this.customer(subject, async (db, id) => {
      const r = (
        await db.query(
          `SELECT count(*)::int AS total,count(*) FILTER (WHERE payment_state='PAID')::int AS paid,count(*) FILTER (WHERE fulfillment_state='DELIVERED')::int AS delivered,count(*) FILTER (WHERE payment_state NOT IN ('PAYMENT_EXPIRED','PAYMENT_CANCELED') AND NOT(payment_state='PAID' AND fulfillment_state='DELIVERED'))::int AS pending,COALESCE(sum(CASE WHEN payment_state='PAID' THEN COALESCE(total_snapshot_vnd,sale_price_snapshot_vnd::numeric*quantity) ELSE 0 END),0) AS amount FROM orders WHERE customer_id=$1::uuid`,
          [id],
        )
      ).rows[0]!;
      return {
        orderCount: Number(r.total),
        paidOrderCount: Number(r.paid),
        deliveredOrderCount: Number(r.delivered),
        pendingOrderCount: Number(r.pending),
        paidAmountVnd: safeMoney(r.amount),
        currency: 'VND',
      };
    });
  }
  customerConnections(subject: string) {
    return this.customer(subject, async (db, id) => {
      const providers = (
        await db.query(
          'SELECT DISTINCT provider FROM customer_identities WHERE customer_id=$1::uuid AND verified_at IS NOT NULL',
          [id],
        )
      ).rows.map((r) => r.provider);
      return {
        items: ['SUPABASE', 'TELEGRAM'].map((provider) => ({
          provider,
          linked: providers.includes(provider),
        })),
        linkingSupported: false,
      };
    });
  }
  publicPromotions() {
    return this.database.read(async (db) => {
      const rows = (
        await db.query(
          `SELECT id,code,discount_type,discount_value,max_discount_vnd,min_order_vnd,starts_at,expires_at FROM discount_codes WHERE is_active=true AND visibility='PUBLIC' AND (starts_at IS NULL OR starts_at<=now()) AND (expires_at IS NULL OR expires_at>now()) ORDER BY starts_at DESC NULLS LAST,id DESC`,
        )
      ).rows;
      return {
        items: rows.map((r) => ({
          id: r.id,
          code: r.code,
          discountType: r.discount_type,
          discountValue: Number(r.discount_value),
          maxDiscountVnd: safeMoney(r.max_discount_vnd),
          minOrderVnd: safeMoney(r.min_order_vnd),
          startsAt: iso(r.starts_at),
          expiresAt: iso(r.expires_at),
        })),
      };
    });
  }
  publicAnnouncements() {
    return this.database.read(async (db) => {
      const rows = (
        await db.query(
          `SELECT id,title,body,kind,placements,priority,starts_at,ends_at,cta_label,cta_url FROM announcements WHERE status='PUBLISHED' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now()) ORDER BY priority DESC,published_at DESC NULLS LAST,starts_at DESC,id DESC`,
        )
      ).rows;
      return {
        items: rows.map((r) => ({
          id: r.id,
          title: r.title,
          body: r.body,
          kind: r.kind,
          placements: r.placements,
          priority: Number(r.priority),
          startsAt: iso(r.starts_at),
          endsAt: iso(r.ends_at),
          ctaLabel: r.cta_label,
          ctaUrl: r.cta_url,
        })),
      };
    });
  }
}
