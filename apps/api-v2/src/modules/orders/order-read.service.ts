import { HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../common/database/database.service.js';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { customerId } from '../checkout/checkout.model.js';
import {
  orderQuery,
  customerOrderQuery,
  customerPublicStates,
  parse,
  adminDto,
  customerDto,
  timelineDto,
  type OrderQuery,
  type OrderRow,
  type TimelineRow,
} from './order-read.model.js';
import { orderProjection, timelineSql, nativeTimelineSql } from './order-read.sql.js';
import { historicalArtifactSql } from './order-delivery.sql.js';
import { WebsitePaymentService } from '../payments/website-payment.service.js';

type Audience = 'ADMIN' | 'CUSTOMER';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function filters(q: OrderQuery, owner: string | null, includeNative: boolean) {
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const where: string[] = [];
  const native: string[] = [];
  if (owner) {
    const parameter = bind(owner);
    where.push(`o.customer_id=${parameter}::uuid`);
    native.push(`p.customer_id=${parameter}::uuid`);
  }
  if (q.search) {
    const search = owner ? q.search.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_') : q.search;
    const parameter = bind(`%${search}%`);
    const historical = [
      `o.public_code ILIKE ${parameter}`,
      `COALESCE(o.product_title_snapshot,sp.display_name) ILIKE ${parameter}`,
    ];
    const current = [
      `('V2-'||p.order_code) ILIKE ${parameter}`,
      `c.product_title_snapshot ILIKE ${parameter}`,
    ];
    if (!owner) {
      historical.push(
        `COALESCE(receipt.payos_order_code,i.order_code)::text ILIKE ${parameter}`,
        `receipt.payos_payment_link_id ILIKE ${parameter}`,
        `left(encode(sha256(convert_to(receipt.provider_transaction_id,'UTF8')),'hex'),16) ILIKE ${parameter}`,
      );
      current.push(
        `p.order_code::text ILIKE ${parameter}`, `p.provider_link_id ILIKE ${parameter}`,
        `left(encode(sha256(convert_to(capture.receipt_hash,'UTF8')),'hex'),16) ILIKE ${parameter}`,
      );
      if (uuid.test(q.search)) {
        const id = bind(q.search);
        historical.push(`o.id=${id}::uuid`, `o.customer_id=${id}::uuid`);
        current.push(`p.id=${id}::uuid`, `p.customer_id=${id}::uuid`);
      }
    }
    where.push(`(${historical.join(' OR ')})`);
    native.push(`(${current.join(' OR ')})`);
  }
  if (q.publicCode) {
    const parameter = bind(q.publicCode);
    where.push(`lower(o.public_code)=lower(${parameter})`);
    native.push(`lower('V2-'||p.order_code)=lower(${parameter})`);
  }
  if (q.channel) {
    const parameter = bind(q.channel);
    where.push(`COALESCE(o.sales_channel,i.sales_channel,'UNKNOWN')=${parameter}`);
    native.push(`channel.value=${parameter}`);
  }
  if (q.from) {
    const date = bind(q.from);
    where.push(`${q.dateField === 'paidAt' ? 'receipt.received_at' : 'o.created_at'}>=${date}::timestamptz`);
    native.push(`${q.dateField === 'paidAt' ? 'capture.received_at' : 'p.created_at'}>=${date}::timestamptz`);
  }
  if (q.to) {
    const date = bind(q.to);
    where.push(`${q.dateField === 'paidAt' ? 'receipt.received_at' : 'o.created_at'}<${date}::timestamptz`);
    native.push(`${q.dateField === 'paidAt' ? 'capture.received_at' : 'p.created_at'}<${date}::timestamptz`);
  }
  const clause = (conditions: string[]) => conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const projection = orderProjection(clause(where), includeNative ? clause(native) : undefined);
  const status = orderStatusFilter(q.status, owner !== null, bind);
  return { projection, status, values, bind };
}

function orderStatusFilter(
  status: OrderQuery['status'], customer: boolean, bind: (value: string) => string,
) {
  if (!status) return '';
  if (customer) {
    const parameter = bind(status);
    return customerPublicStates.some((value) => value === status)
      ? `WHERE customer_state=${parameter}`
      : `WHERE ${parameter} IN (payment_state,purchase_state,fulfillment_state,status)`;
  }
  if (status === 'ATTENTION') return 'WHERE needs_attention';
  return `WHERE ${adminStatusField(status)}=${bind(status === 'PENDING_PAYMENT' ? 'PENDING' : status)}`;
}

function adminStatusField(status: NonNullable<OrderQuery['status']>) {
  if (['PENDING_PAYMENT', 'CREATE_PENDING', 'CREATE_UNKNOWN', 'CANCEL_PENDING', 'PAID',
    'PAYMENT_REVIEW', 'EXPIRED', 'CANCELED', 'FAILED'].includes(status)) return 'payment_status';
  if (['QUEUED', 'PURCHASING', 'RECONCILING', 'PURCHASE_FAILED', 'PURCHASED'].includes(status)) return 'purchase_state';
  if (['DELIVERING', 'DELIVERED', 'DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(status)) return 'fulfillment_state';
  if (['REFUND_PENDING', 'REFUNDED'].includes(status)) return 'refund_state';
  return 'status';
}

@Injectable()
export class OrderReadService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(WebsitePaymentService) private readonly websitePayments: WebsitePaymentService,
  ) {}
  list(input: unknown, subject: string, audience: Audience) {
    const q: OrderQuery = audience === 'ADMIN'
      ? parse(orderQuery, input, 'INVALID_QUERY')
      : parse(customerOrderQuery, input);
    return this.database.read(async (reader) => {
      const owner = audience === 'CUSTOMER' ? await customerId(reader, subject) : null;
      if (audience === 'ADMIN') await requireMembership(reader, subject);
      const f = filters(q, owner, this.config.API_V2_PAYMENT_ENABLED);
      const limit = f.bind(q.limit),
        offset = f.bind((q.page - 1) * q.limit);
      const direction = q.direction === 'asc' ? 'ASC' : 'DESC';
      const orderBy = q.sort === 'amountVnd'
        ? `amount_vnd ${direction} NULLS LAST,created_at ${direction},id ${direction},native_order`
        : `created_at ${direction},id ${direction},native_order`;
      const result = await reader.query<{ total: number; items: OrderRow[] }>(
        `${f.projection}, filtered AS NOT MATERIALIZED (
        SELECT * FROM projected ${f.status}
      ), page AS (SELECT * FROM filtered ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset})
      SELECT (SELECT count(*)::int FROM filtered) AS total,
        COALESCE((SELECT json_agg(page ORDER BY ${orderBy}) FROM page),'[]'::json) AS items`,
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
  async detail(id: string, subject: string, audience: Audience) {
    const { row, events, ownerRole } = await this.database.read(async (reader) => {
      const owner = audience === 'CUSTOMER' ? await customerId(reader, subject) : null;
      const ownerRole = audience === 'ADMIN' ? (await requireMembership(reader, subject)) === 'OWNER' : false;
      const values = owner ? [uuid.test(id) ? id : null, owner, id] : [id];
      const query = orderProjection(
        owner ? 'WHERE o.customer_id=$2::uuid AND (o.id=$1::uuid OR o.public_code=$3::text)'
          : 'WHERE o.id=$1::uuid',
        this.config.API_V2_PAYMENT_ENABLED
          ? owner ? "WHERE p.customer_id=$2::uuid AND (p.id=$1::uuid OR 'V2-'||p.order_code=$3::text)"
            : 'WHERE p.id=$1::uuid'
          : undefined,
      );
      const row = (await reader.query<OrderRow>(`${query}
        SELECT * FROM projected ORDER BY (id=$1::uuid) DESC NULLS LAST,native_order,id LIMIT 1`, values))
        .rows[0];
      // No events query is allowed until the owned order has been resolved.
      if (!row) throw new NotFoundException(audience === 'CUSTOMER' ? 'CUSTOMER_ORDER_NOT_FOUND' : 'ORDER_NOT_FOUND');
      const events = (await reader.query<TimelineRow>(row.native_order ? nativeTimelineSql : timelineSql, [row.id])).rows;
      return { row, events, ownerRole };
    });
    const timeline = events.slice(0, 100).map(timelineDto);
    const timelineHasMore = events.length > 100;
    if (audience === 'ADMIN') {
      const order = adminDto(row);
      return {
        ...order,
        safeReasonCode: row.safe_reason_code,
        deliveredAt: row.delivered_at ? new Date(row.delivered_at).toISOString() : null,
        allowedActions: {
          canRetryDelivery: ownerRole && this.config.API_V2_ADMIN_WRITES_ENABLED && Boolean(row.can_retry_delivery),
          canManualReview: ownerRole && this.config.API_V2_ADMIN_WRITES_ENABLED && Boolean(row.can_manual_review),
        },
        timeline,
        timelineHasMore,
      };
    }

    const order = customerDto(row);
    const payment = row.channel === 'WEBSITE'
      ? await this.websitePayments.orderPayment(row.id, subject).catch((error: unknown) => {
          if (error instanceof HttpException && error.getStatus() === 503) return null;
          throw error;
        })
      : null;
    const metadata = row.delivery_metadata_snapshot;
    const canceledAt = row.canceled_at ? new Date(row.canceled_at).toISOString() : null;
    const expiresAt = row.expires_at ? new Date(row.expires_at).toISOString() : null;
    const artifactAvailable = this.config.API_V2_FULFILLMENT_ENABLED && row.artifact_available;
    const refundState = row.refund_state === 'REFUND_PENDING' || row.refund_state === 'REFUNDED'
      ? row.refund_state : 'NONE';
    const refundStatus = ['REQUESTED', 'REVIEW', 'PENDING_CONFIRMATION', 'REFUNDED', 'REJECTED']
      .includes(row.refund_status) ? row.refund_status : null;
    const resolutionState = refundStatus === 'REFUNDED' ? 'REFUNDED'
      : refundStatus === 'PENDING_CONFIRMATION' ? 'REFUND_PENDING_CONFIRMATION'
        : refundStatus === 'REVIEW' ? 'REFUND_REVIEW'
          : refundStatus === 'REQUESTED' ? 'REFUND_REQUESTED'
            : refundStatus === 'REJECTED' ? 'NEEDS_REVIEW'
              : refundState === 'REFUNDED' ? 'REFUNDED'
                : refundState === 'REFUND_PENDING' ? 'REFUND_PENDING_CONFIRMATION' : 'NONE';
    const canRequestRefund = row.payment_status === 'PAID' && refundStatus === null &&
      row.fulfillment_state !== 'DELIVERED';
    return {
      ...order,
      title: row.product_title ?? 'Sản phẩm',
      totalVnd: order.amountVnd,
      unitPriceVnd: Number(row.unit_price_vnd),
      expiresAt,
      canceledAt,
      cancellationReason: row.cancellation_reason,
      payment,
      resolutionState,
      refundStatus,
      canRequestRefund,
      refundConsiderationAmountVnd: row.captured_amount_vnd == null ? null : Number(row.captured_amount_vnd),
      canCancel: row.payment_status === 'PENDING' && row.payment_state === 'PENDING_PAYMENT' &&
        row.fulfillment_state === 'NOT_READY' && row.purchase_state === 'NOT_QUEUED' &&
        refundStatus === null && !row.canceled_at,
      deliveryFormat: row.delivery_format ?? 'P08',
      artifactAvailable,
      zipAvailable: artifactAvailable,
      description: typeof metadata?.description === 'string' ? metadata.description : null,
      usageGuide: typeof metadata?.instructions === 'string' ? metadata.instructions : null,
      warranty: typeof metadata?.warranty === 'string' ? metadata.warranty : null,
      delivery: {
        state: order.fulfillmentState,
        delivered: row.delivery_verified,
        accessEndpoint: `/api/v2/customer/orders/${encodeURIComponent(row.public_code)}/delivery`,
      },
      timeline,
      timelineHasMore,
    };
  }

  delivery(id: string, subject: string) {
    return this.database.read(async (reader) => {
      const owner = await customerId(reader, subject);
      const values = [uuid.test(id) ? id : null, owner, id];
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
             (${historicalArtifactSql}) AS artifact_available
           FROM orders o WHERE o.customer_id=$2::uuid AND (o.id=$1::uuid OR o.public_code=$3::text)
           ORDER BY (o.id=$1::uuid) DESC NULLS LAST,o.id LIMIT 1`,
          values,
        )
      ).rows[0];
      if (!row) {
        if (!this.config.API_V2_PAYMENT_ENABLED) throw new NotFoundException('CUSTOMER_ORDER_NOT_FOUND');
        const order = (await reader.query<OrderRow>(
          `${orderProjection('WHERE false', "WHERE p.customer_id=$2::uuid AND (p.id=$1::uuid OR 'V2-'||p.order_code=$3::text)")}
           SELECT * FROM projected ORDER BY (id=$1::uuid) DESC NULLS LAST,id LIMIT 1`, values,
        )).rows[0];
        if (!order) throw new NotFoundException('CUSTOMER_ORDER_NOT_FOUND');
        const available = order.artifact_available && this.config.API_V2_FULFILLMENT_ENABLED;
        return {
          publicCode: order.public_code,
          paymentState: order.payment_state,
          purchaseState: order.purchase_state,
          fulfillmentState: order.fulfillment_state,
          deliveryFormat: available ? 'ZIP_V2' : null,
          access: available ? 'AVAILABLE' : order.needs_attention ? 'REVIEW' : order.payment_status === 'PAID' ? 'PROCESSING' : 'UNAVAILABLE',
          download: available ? { method: 'POST', endpoint: `/api/v2/customer/orders/${encodeURIComponent(order.public_code)}/download` } : null,
          reason: available ? null : 'DELIVERY_NOT_ELIGIBLE',
        };
      }
      const payment = String(row.payment_state);
      const purchase = String(row.purchase_state);
      const fulfillment = String(row.fulfillment_state);
      const refund = String(row.refund_state);
      const available = row.artifact_available && this.config.API_V2_FULFILLMENT_ENABLED;
      const access = available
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
        download: available
          ? { method: 'POST', endpoint: `/api/v2/customer/orders/${encodeURIComponent(row.public_code)}/download` }
          : null,
        reason: available ? null : 'DELIVERY_NOT_ELIGIBLE',
      };
    });
  }
}
