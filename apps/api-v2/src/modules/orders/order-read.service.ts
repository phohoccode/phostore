import { Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import {
  orderQuery,
  customerOrderQuery,
  parse,
  adminDto,
  customerDto,
  timelineDto,
  type OrderQuery,
  type OrderRow,
  type TimelineRow,
} from './order-read.model.js';
import { orderProjection, timelineSql } from './order-read.sql.js';
import { verifiedDeliverySql } from './order-delivery.sql.js';

type Audience = 'ADMIN' | 'CUSTOMER';
async function customerId(reader: ReadExecutor, subject: string): Promise<string> {
  const row = (
    await reader.query<{ customer_id: string }>(
      "SELECT customer_id FROM customer_identities WHERE provider='SUPABASE' AND provider_subject=$1 AND verified_at IS NOT NULL",
      [subject],
    )
  ).rows[0];
  if (!row) throw new UnauthorizedException();
  return row.customer_id;
}

function filters(q: OrderQuery, owner: string | null) {
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const where: string[] = [];
  if (owner) where.push(`o.customer_id=${bind(owner)}::uuid`);
  if (q.search) {
    const text = q.search.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
    const parameter = bind(`%${text}%`);
    where.push(
      `(o.public_code ILIKE ${parameter} ESCAPE '\\' OR COALESCE(o.product_title_snapshot,sp.display_name) ILIKE ${parameter} ESCAPE '\\')`,
    );
  }
  if (q.channel)
    where.push(`COALESCE(o.sales_channel,i.sales_channel,'UNKNOWN')=${bind(q.channel)}`);
  if (q.from) where.push(`o.created_at>=${bind(q.from)}::timestamptz`);
  if (q.to) where.push(`o.created_at<${bind(q.to)}::timestamptz`);
  const projection = orderProjection(where.length ? `WHERE ${where.join(' AND ')}` : '');
  const status =
    q.status === 'ATTENTION'
      ? 'WHERE needs_attention=true'
      : q.status
        ? `WHERE status=${bind(q.status)}`
        : '';
  return { projection, status, values, bind };
}

@Injectable()
export class OrderReadService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  list(input: unknown, subject: string, audience: Audience) {
    const q = parse(audience === 'ADMIN' ? orderQuery : customerOrderQuery, input);
    return this.database.read(async (reader) => {
      const owner = audience === 'CUSTOMER' ? await customerId(reader, subject) : null;
      if (audience === 'ADMIN') await requireMembership(reader, subject);
      const f = filters(q, owner);
      const limit = f.bind(q.limit),
        offset = f.bind((q.page - 1) * q.limit);
      const result = await reader.query<{ total: number; items: OrderRow[] }>(
        `${f.projection}, filtered AS NOT MATERIALIZED (
        SELECT * FROM projected ${f.status}
      ), page AS (SELECT * FROM filtered ORDER BY created_at DESC,id DESC LIMIT ${limit} OFFSET ${offset})
      SELECT (SELECT count(*)::int FROM filtered) AS total,
        COALESCE((SELECT json_agg(page ORDER BY created_at DESC,id DESC) FROM page),'[]'::json) AS items`,
        f.values,
      );
      const row = result.rows[0]!;
      return {
        items: row.items.map(audience === 'ADMIN' ? adminDto : customerDto),
        page: q.page,
        limit: q.limit,
        total: row.total,
        hasNext: q.page * q.limit < row.total,
      };
    });
  }
  detail(id: string, subject: string, audience: Audience) {
    return this.database.read(async (reader) => {
      const owner = audience === 'CUSTOMER' ? await customerId(reader, subject) : null;
      if (audience === 'ADMIN') await requireMembership(reader, subject);
      const values: unknown[] = [id];
      if (owner) values.push(owner);
      const query = orderProjection(
        `WHERE o.id=$1::uuid${owner ? ' AND o.customer_id=$2::uuid' : ''}`,
      );
      const row = (await reader.query<OrderRow>(`${query} SELECT * FROM projected`, values))
        .rows[0];
      // No events query is allowed until the owned order has been resolved.
      if (!row) throw new NotFoundException();
      const events = (await reader.query<TimelineRow>(timelineSql, [id])).rows;
      return {
        ...(audience === 'ADMIN' ? adminDto(row) : customerDto(row)),
        timeline: events.slice(0, 100).map(timelineDto),
        timelineHasMore: events.length > 100,
      };
    });
  }

  delivery(id: string, subject: string) {
    return this.database.read(async (reader) => {
      const owner = await customerId(reader, subject);
      const row = (
        await reader.query<{
          public_code: string;
          payment_state: string;
          purchase_state: string;
          fulfillment_state: string;
          refund_state: string;
          delivery_format: string | null;
          artifact_available: boolean;
        }>(
          `SELECT o.public_code,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,o.delivery_format,
             (${verifiedDeliverySql}) AS artifact_available
           FROM orders o WHERE o.id=$1::uuid AND o.customer_id=$2::uuid`,
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      const payment = String(row.payment_state);
      const purchase = String(row.purchase_state);
      const fulfillment = String(row.fulfillment_state);
      const refund = String(row.refund_state);
      const access = row.artifact_available
        ? 'AVAILABLE'
        : refund !== 'NONE' ||
            ['PAYMENT_RECONCILING', 'PAYMENT_MISMATCH'].includes(payment) ||
            ['RECONCILING', 'PURCHASE_FAILED'].includes(purchase) ||
            ['DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(fulfillment)
          ? 'REVIEW'
          : payment === 'PAID' && fulfillment !== 'DELIVERED'
            ? 'PROCESSING'
            : 'UNAVAILABLE';
      return {
        publicCode: row.public_code,
        paymentState: payment,
        purchaseState: purchase,
        fulfillmentState: fulfillment,
        deliveryFormat: row.delivery_format ?? 'P08',
        access,
        download: null,
        reason: row.artifact_available ? null : 'DELIVERY_NOT_ELIGIBLE',
      };
    });
  }
}
