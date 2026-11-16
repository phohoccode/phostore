import type { Pool, QueryResultRow } from 'pg';
import {
  customerOrderState,
  customerOrderPaymentState,
  customerOrderStatusLabels,
  type CustomerOrder,
  type CustomerOrderPayment,
  type CustomerOrderPaymentReason,
} from '@sumistore/contracts';
import { CustomerIdentityRepository } from '@sumistore/database';
import { decryptUtf8, fulfillmentKey, loadFulfillmentKeyring } from '@sumistore/security';
import { planZipDelivery, type DeliverySnapshot } from '@sumistore/fulfillment/zip-delivery';
import type { PaymentEngine, PaymentView } from '@sumistore/payments';

type Row = QueryResultRow & Record<string, unknown>;
type CustomerPool = Pick<Pool, 'query' | 'connect'>;

const PROVIDERS = ['SUPABASE', 'GOOGLE', 'TELEGRAM_OIDC', 'TELEGRAM_BOT'] as const;
const acknowledgedDeliveryPartSql = `(o.sales_channel='WEBSITE' AND p.message_id ~ '^WEB:[a-f0-9-]+:[1-9][0-9]*$') OR (o.sales_channel<>'WEBSITE' AND p.message_id ~ '^[1-9][0-9]*$')`;
const eligibleZipSql = `o.payment_state='PAID' AND o.purchase_state='PURCHASED' AND o.fulfillment_state='DELIVERED' AND o.refund_state='NONE' AND o.delivery_format='ZIP_V1'
 AND EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot AND f.state='DELIVERED'
 AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.part_kind='CREDENTIAL_ZIP_DOCUMENT' AND p.state='SENT' AND (${acknowledgedDeliveryPartSql}))
 AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND (p.state<>'SENT' OR p.message_id IS NULL OR NOT (${acknowledgedDeliveryPartSql}))))`;
type Channel = 'TELEGRAM_QR' | 'WEBSITE';
const RAW_STATES = new Set([
  'PENDING_PAYMENT',
  'PAID',
  'PAYMENT_EXPIRED',
  'PAYMENT_MISMATCH',
  'PAYMENT_RECONCILING',
  'PAYMENT_CANCELING',
  'PAYMENT_CANCELED',
  'NOT_QUEUED',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'PURCHASED',
  'NOT_READY',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'DELIVERY_UNCERTAIN',
]);
const PUBLIC_STATES = new Set<CustomerOrder['state']>([
  'PENDING_PAYMENT',
  'CANCELING',
  'CANCELED',
  'PAID',
  'PROCESSING',
  'DELIVERED',
  'EXPIRED',
  'ATTENTION',
]);

// Same precedence as customerOrderState/paymentState. One expression serves
// both filtering and the returned projection, including legacy canceled intents.
const PUBLIC_STATE_SQL = `CASE
  WHEN o.payment_state='PAYMENT_CANCELED' OR (o.payment_state<>'PAID' AND i.status='CANCELED') THEN 'CANCELED'
  WHEN o.payment_state='PAYMENT_CANCELING' THEN 'CANCELING'
  WHEN o.payment_state='PAYMENT_EXPIRED' THEN 'EXPIRED'
  WHEN o.payment_state NOT IN ('PAID','PENDING_PAYMENT') THEN 'ATTENTION'
  WHEN o.fulfillment_state='DELIVERED' THEN 'DELIVERED'
  WHEN o.payment_state='PENDING_PAYMENT' THEN 'PENDING_PAYMENT'
  WHEN o.purchase_state IN ('PURCHASE_FAILED','RECONCILING') OR o.fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN') THEN 'ATTENTION'
  WHEN o.purchase_state='NOT_QUEUED' THEN 'PAID'
  ELSE 'PROCESSING' END`;
export type CustomerOrderFilters = {
  page: number;
  limit: number;
  channel?: Channel;
  status?: string;
  from?: string;
  to?: string;
};

export type CustomerDashboard = {
  profile(customerId: string): Promise<Record<string, unknown>>;
  overview(customerId: string): Promise<Record<string, unknown>>;
  listOrders(customerId: string, filters: CustomerOrderFilters): Promise<Record<string, unknown>>;
  detail(customerId: string, reference: string): Promise<Record<string, unknown> | null>;
  delivery(customerId: string, reference: string): Promise<Record<string, unknown> | null>;
  download?(customerId: string, reference: string): Promise<CustomerArtifactDownload | null>;
  connections(customerId: string): Promise<Record<string, unknown>>;
};

export type CustomerArtifactDownload = {
  filename: string;
  contentType: 'application/zip';
  content: Uint8Array;
};

/** Stable domain error for customer artifact access; route handlers never echo internals. */
export class CustomerDashboardError extends Error {
  constructor(
    readonly code: 'CUSTOMER_DELIVERY_REVIEW' | 'CUSTOMER_ARTIFACT_UNAVAILABLE',
    readonly status = 409,
  ) {
    super(code);
  }
}

function asNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function safeMoney(value: unknown): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('CUSTOMER_AMOUNT_OUT_OF_RANGE');
  return n;
}

function iso(value: unknown): string {
  return new Date(String(value)).toISOString();
}

function publicStatus(row: Row): CustomerOrder['state'] {
  if (row.public_state) return String(row.public_state) as CustomerOrder['state'];
  const paymentState = customerOrderPaymentState(
    String(row.payment_state),
    row.intent_status == null ? undefined : String(row.intent_status),
  );
  if (paymentState === 'PAYMENT_CANCELED') return 'CANCELED';
  if (paymentState === 'PAYMENT_CANCELING') return 'CANCELING';
  return customerOrderState({
    payment_state: paymentState,
    purchase_state: String(row.purchase_state),
    fulfillment_state: String(row.fulfillment_state),
  });
}

function orderDto(row: Row) {
  const state = publicStatus(row);
  const paymentState = customerOrderPaymentState(
    String(row.payment_state),
    row.intent_status == null ? undefined : String(row.intent_status),
  );
  return {
    publicCode: String(row.public_code),
    productTitle:
      row.product_title_snapshot == null ? 'Sản phẩm' : String(row.product_title_snapshot),
    quantity: asNumber(row.quantity),
    amountVnd: safeMoney(row.total_snapshot_vnd ?? row.total_amount),
    state,
    statusLabel: customerOrderStatusLabels[state],
    paymentState,
    purchaseState: String(row.purchase_state),
    fulfillmentState: String(row.fulfillment_state),
    salesChannel: row.sales_channel == null ? null : String(row.sales_channel),
    createdAt: iso(row.created_at),
  };
}

function referencePredicate(reference: string, values: unknown[]): string {
  values.push(reference);
  const param = `$${values.length}`;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reference))
    return `(o.id=${param}::uuid OR o.public_code=${param})`;
  return `o.public_code=${param}`;
}

function validateDate(value: string | undefined, name: string): string | undefined {
  if (value === undefined) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error(`CUSTOMER_${name.toUpperCase()}_INVALID`);
  return date.toISOString();
}

function customerPaymentView(
  view: PaymentView,
  row: Row,
  serverTime: string,
): CustomerOrderPayment {
  const status = view.status;
  const hasQr = Boolean(view.qrPayload || view.checkoutUrl);
  let reason: CustomerOrderPaymentReason = 'PAYMENT_UNAVAILABLE';
  if (status === 'PENDING') reason = hasQr ? 'PAYMENT_AVAILABLE' : 'PAYMENT_QR_UNAVAILABLE';
  else if (status === 'PAID') reason = 'PAYMENT_ALREADY_COMPLETED';
  else if (status === 'PAYMENT_REVIEW' || status === 'CREATE_UNKNOWN')
    reason = 'PAYMENT_RECONCILING';
  else if (status === 'EXPIRED') reason = 'ORDER_EXPIRED';
  else if (status === 'CANCELED' || status === 'CANCEL_PENDING') reason = 'PAYMENT_CANCELED';
  else if (status === 'FAILED') reason = 'PAYMENT_FAILED';
  const orderExpired = String(row.payment_state) === 'PAYMENT_EXPIRED';
  return {
    attemptId: String(row.intent_id),
    attemptNo: Number(row.attempt_no ?? 1),
    amountVnd: safeMoney(view.amountVnd),
    currency: 'VND',
    status,
    expiresAt: view.expiresAt,
    serverTime,
    canPay: status === 'PENDING' && hasQr,
    canRefreshQr: status === 'PENDING' && !orderExpired,
    // Renewal is deliberately disabled until an explicit, separately audited
    // POST flow exists. A read/refresh must never mutate an order.
    canCreateNewAttempt: false,
    reason,
    ...(view.checkoutUrl ? { checkoutUrl: view.checkoutUrl } : {}),
    ...(view.qrPayload ? { qrPayload: view.qrPayload } : {}),
    ...(view.transferDescription ? { transferDescription: view.transferDescription } : {}),
  };
}

export function createCustomerDashboard(
  pool: CustomerPool,
  payments?: Pick<PaymentEngine, 'websiteStatusForCustomerOrder'>,
): CustomerDashboard {
  const identities = new CustomerIdentityRepository(pool);
  return {
    async profile(customerId) {
      const row = (
        await pool.query(`SELECT id,email,created_at FROM customers WHERE id=$1::uuid`, [
          customerId,
        ])
      ).rows[0] as Row | undefined;
      if (!row) throw new Error('CUSTOMER_NOT_FOUND');
      const providers = await identities.getProvidersForCustomer(customerId);
      return {
        customerId,
        email: row.email == null ? null : String(row.email),
        createdAt: iso(row.created_at),
        linkedProviders: PROVIDERS.map((provider) => ({
          provider,
          linked: providers.includes(provider),
        })),
      };
    },

    async overview(customerId) {
      const rows = (
        await pool.query(
          `SELECT count(*)::int AS total,
             count(*) FILTER (WHERE o.payment_state='PAID')::int AS paid,
             count(*) FILTER (WHERE o.fulfillment_state='DELIVERED')::int AS delivered,
             count(*) FILTER (WHERE COALESCE(i.status,'')<>'CANCELED'
               AND o.payment_state NOT IN ('PAYMENT_EXPIRED','PAYMENT_CANCELED')
               AND NOT (o.payment_state='PAID' AND o.fulfillment_state='DELIVERED'))::int AS pending,
             COALESCE(sum(COALESCE(o.total_snapshot_vnd, o.quantity*o.sale_price_snapshot_vnd)) FILTER (WHERE o.payment_state='PAID'),0)::numeric AS paid_amount_vnd
           FROM orders o
           LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
           WHERE o.customer_id=$1::uuid`,
          [customerId],
        )
      ).rows[0] as Row;
      return {
        orderCount: asNumber(rows.total),
        paidOrderCount: asNumber(rows.paid),
        deliveredOrderCount: asNumber(rows.delivered),
        pendingOrderCount: asNumber(rows.pending),
        paidAmountVnd: safeMoney(rows.paid_amount_vnd),
        currency: 'VND',
      };
    },

    async listOrders(customerId, filters) {
      const values: unknown[] = [customerId];
      const where = ['o.customer_id=$1::uuid'];
      if (filters.channel) {
        values.push(filters.channel);
        where.push(`o.sales_channel=$${values.length}`);
      }
      const from = validateDate(filters.from, 'from');
      const to = validateDate(filters.to, 'to');
      if (from) {
        values.push(from);
        where.push(`o.created_at >= $${values.length}::timestamptz`);
      }
      if (to) {
        values.push(to);
        where.push(`o.created_at < $${values.length}::timestamptz`);
      }
      if (filters.status) {
        const status = filters.status;
        if (!RAW_STATES.has(status) && !PUBLIC_STATES.has(status as CustomerOrder['state']))
          throw new Error('CUSTOMER_STATUS_INVALID');
        if (PUBLIC_STATES.has(status as CustomerOrder['state'])) {
          values.push(status);
          where.push(`(${PUBLIC_STATE_SQL})=$${values.length}`);
        } else {
          values.push(status);
          where.push(
            `($${values.length} IN (o.payment_state,o.purchase_state,o.fulfillment_state))`,
          );
        }
      }
      const offset = (filters.page - 1) * filters.limit;
      const pageValues = [...values, filters.limit + 1, offset];
      const result = (
        await pool.query(
          `SELECT (SELECT count(*)::int FROM orders o
                    LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
                    WHERE ${where.join(' AND ')}) AS total,
           (SELECT COALESCE(json_agg(page),'[]'::json) FROM (
           SELECT o.public_code,o.product_title_snapshot,o.quantity,o.sale_price_snapshot_vnd,
                  o.total_snapshot_vnd,(o.quantity*o.sale_price_snapshot_vnd) AS total_amount,
                  o.payment_state,o.purchase_state,o.fulfillment_state,o.sales_channel,o.created_at,
                  i.status AS intent_status,(${PUBLIC_STATE_SQL}) AS public_state
           FROM orders o
           LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
           WHERE ${where.join(' AND ')}
           ORDER BY o.created_at DESC,o.id DESC LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}
           ) page) AS items`,
          pageValues,
        )
      ).rows[0] as Row;
      const rows = result.items as Row[];
      const hasNext = rows.length > filters.limit;
      return {
        items: rows.slice(0, filters.limit).map(orderDto),
        page: filters.page,
        limit: filters.limit,
        total: asNumber(result.total),
        hasNext,
      };
    },

    async detail(customerId, reference) {
      const values: unknown[] = [customerId];
      const ref = referencePredicate(reference, values);
      const row = (
        await pool.query(
          `SELECT o.public_code,o.product_title_snapshot,o.quantity,o.sale_price_snapshot_vnd,o.total_snapshot_vnd,
                  o.payment_state,o.purchase_state,o.fulfillment_state,o.sales_channel,o.created_at,o.payment_expires_at,
                  o.delivery_format,o.delivery_metadata_snapshot,o.canceled_at,o.cancellation_reason,
                  i.status AS intent_status,i.id AS intent_id,i.attempt_no,
                  EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id
                    AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot
                    AND f.state='DELIVERED') AS has_delivery
           FROM orders o
           LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL
           WHERE o.customer_id=$1::uuid AND ${ref}`,
          values,
        )
      ).rows[0] as Row | undefined;
      if (!row) return null;
      const dto = orderDto(row);
      const metadata =
        row.delivery_metadata_snapshot && typeof row.delivery_metadata_snapshot === 'object'
          ? (row.delivery_metadata_snapshot as Record<string, unknown>)
          : {};
      let payment: CustomerOrderPayment | null = null;
      if (String(row.sales_channel) === 'WEBSITE' && row.intent_id && payments) {
        try {
          const view = await payments.websiteStatusForCustomerOrder(
            String(row.public_code),
            customerId,
          );
          payment = customerPaymentView(view, row, new Date().toISOString());
        } catch (error) {
          // A missing/superseded attempt is represented as unavailable. The
          // order detail itself remains readable and no provider error leaks.
          if (!(
            error &&
            typeof error === 'object' &&
            'code' in error &&
            (error as { code?: unknown }).code === 'PAYMENT_NOT_FOUND'
          ))
            payment = {
              attemptId: String(row.intent_id),
              attemptNo: Number(row.attempt_no ?? 1),
              amountVnd: safeMoney(row.total_snapshot_vnd ?? row.total_amount),
              currency: 'VND',
              status: 'PAYMENT_REVIEW',
              expiresAt: row.payment_expires_at
                ? iso(row.payment_expires_at)
                : new Date().toISOString(),
              serverTime: new Date().toISOString(),
              canPay: false,
              canRefreshQr: false,
              canCreateNewAttempt: false,
              reason: 'PAYMENT_UNAVAILABLE',
            };
        }
      }
      return {
        ...dto,
        title: dto.productTitle,
        totalVnd: dto.amountVnd,
        unitPriceVnd: safeMoney(row.sale_price_snapshot_vnd),
        expiresAt: row.payment_expires_at ? iso(row.payment_expires_at) : null,
        canceledAt: row.canceled_at ? iso(row.canceled_at) : null,
        cancellationReason:
          row.cancellation_reason == null ? null : String(row.cancellation_reason),
        payment,
        deliveryFormat: row.delivery_format == null ? 'P08' : String(row.delivery_format),
        zipAvailable: false,
        supportText: 'Nếu cần hỗ trợ, vui lòng liên hệ Telegram của cửa hàng.',
        resolutionState: 'NONE' as const,
        refundStatus: null,
        refundConsiderationAmountVnd: null,
        canRequestRefund: false,
        canCancel: String(row.payment_state) === 'PENDING_PAYMENT' && !row.canceled_at,
        description: typeof metadata.description === 'string' ? metadata.description : null,
        usageGuide: typeof metadata.instructions === 'string' ? metadata.instructions : null,
        warranty: typeof metadata.warranty === 'string' ? metadata.warranty : null,
        delivery: {
          state: String(row.fulfillment_state),
          delivered: Boolean(row.has_delivery),
          accessEndpoint: `/customer/orders/${encodeURIComponent(String(row.public_code))}/delivery`,
        },
      };
    },

    async delivery(customerId, reference) {
      const values: unknown[] = [customerId];
      const ref = referencePredicate(reference, values);
      const row = (
        await pool.query(
          `SELECT o.public_code,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,o.delivery_format,
             (o.payment_state='PAID' AND o.purchase_state='PURCHASED' AND o.fulfillment_state='DELIVERED' AND o.refund_state='NONE' AND o.delivery_format='ZIP_V1'
              AND EXISTS(SELECT 1 FROM fulfillments f WHERE f.order_id=o.id
                AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot
                AND f.state='DELIVERED'
                AND EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND p.part_kind='CREDENTIAL_ZIP_DOCUMENT' AND p.state='SENT' AND (${acknowledgedDeliveryPartSql}))
                AND NOT EXISTS(SELECT 1 FROM fulfillment_delivery_parts p WHERE p.fulfillment_id=f.id AND (p.state<>'SENT' OR p.message_id IS NULL OR NOT (${acknowledgedDeliveryPartSql}))))
             ) AS zip_available
           FROM orders o WHERE o.customer_id=$1::uuid AND ${ref}`,
          values,
        )
      ).rows[0] as Row | undefined;
      if (!row) return null;
      const payment = String(row.payment_state ?? '');
      const purchase = String(row.purchase_state ?? '');
      const fulfillment = String(row.fulfillment_state ?? '');
      const refund = String(row.refund_state ?? 'NONE');
      const access =
        row.zip_available === true
          ? 'AVAILABLE'
          : refund !== 'NONE' ||
              ['PAYMENT_RECONCILING', 'PAYMENT_MISMATCH'].includes(payment) ||
              ['RECONCILING', 'PURCHASE_FAILED'].includes(purchase) ||
              ['DELIVERY_FAILED', 'DELIVERY_UNCERTAIN'].includes(fulfillment)
            ? 'REVIEW'
            : payment === 'PAID' &&
                fulfillment !== 'DELIVERED' &&
                !['RECONCILING', 'PURCHASE_FAILED'].includes(purchase)
              ? 'PROCESSING'
              : 'UNAVAILABLE';
      return {
        publicCode: String(row.public_code),
        paymentState: payment,
        purchaseState: purchase,
        fulfillmentState: fulfillment,
        deliveryFormat: String(row.delivery_format),
        access,
        download:
          row.zip_available === true
            ? {
                method: 'POST',
                endpoint: `/api/customer/orders/${encodeURIComponent(String(row.public_code))}/download`,
              }
            : null,
        reason: row.zip_available === true ? null : 'DELIVERY_NOT_ELIGIBLE',
      };
    },

    async download(customerId, reference) {
      const values: unknown[] = [customerId];
      const ref = referencePredicate(reference, values);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const row = (
          await client.query(
            `SELECT o.*,(${eligibleZipSql}) AS zip_available
             FROM orders o WHERE o.customer_id=$1::uuid AND ${ref}
             FOR SHARE OF o`,
            values,
          )
        ).rows[0] as Row | undefined;
        if (!row) {
          await client.query('COMMIT');
          return null;
        }
        if (row.fulfillment_state === 'DELIVERY_UNCERTAIN')
          throw new CustomerDashboardError('CUSTOMER_DELIVERY_REVIEW');
        if (row.zip_available !== true)
          throw new CustomerDashboardError('CUSTOMER_ARTIFACT_UNAVAILABLE');
        const fulfillment = (
          await client.query(
            `SELECT * FROM fulfillments
             WHERE order_id=$1 AND owner_telegram_snapshot IS NOT DISTINCT FROM $2
             FOR SHARE`,
            [row.id, row.owner_telegram_snapshot],
          )
        ).rows[0] as Row | undefined;
        if (!fulfillment) throw new CustomerDashboardError('CUSTOMER_ARTIFACT_UNAVAILABLE');
        let document: { filename: string; content: Uint8Array; mimeType: string } | undefined;
        try {
          const { keyring } = loadFulfillmentKeyring(process.env);
          const raw = decryptUtf8(
            {
              ciphertext: Buffer.from(fulfillment.ciphertext as Buffer).toString('base64'),
              nonce: Buffer.from(fulfillment.nonce as Buffer).toString('base64'),
              authTag: Buffer.from(fulfillment.auth_tag as Buffer).toString('base64'),
              keyVersion: String(fulfillment.key_version),
            },
            fulfillmentKey(keyring, String(fulfillment.key_version)),
            `${String(row.id)}:${String(row.owner_telegram_snapshot)}`,
          );
          const payload: unknown = JSON.parse(raw);
          const part = planZipDelivery(row as unknown as DeliverySnapshot, payload).find(
            (candidate) => candidate.kind === 'CREDENTIAL_ZIP_DOCUMENT',
          );
          if (part?.kind === 'CREDENTIAL_ZIP_DOCUMENT' && part.document?.mimeType === 'application/zip') {
            const content = part.document.content;
            // The delivery contract also permits text payloads. The ZIP branch is
            // binary-only, so narrow it explicitly before exposing the download.
            if (content instanceof Uint8Array) {
              document = {
                filename: part.document.filename,
                content: content as Uint8Array,
                mimeType: part.document.mimeType,
              };
            }
          }
        } catch {
          throw new CustomerDashboardError('CUSTOMER_ARTIFACT_UNAVAILABLE');
        }
        if (!document || document.mimeType !== 'application/zip')
          throw new CustomerDashboardError('CUSTOMER_ARTIFACT_UNAVAILABLE');
        await client.query(
          "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('CUSTOMER_ZIP_GENERATED','order',$1,'{}')",
          [row.id],
        );
        await client.query('COMMIT');
        return {
          filename: document.filename,
          contentType: 'application/zip',
          content: document.content,
        };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    async connections(customerId) {
      const providers = await identities.getProvidersForCustomer(customerId);
      return {
        items: PROVIDERS.map((provider) => ({ provider, linked: providers.includes(provider) })),
        linkingSupported: false,
      };
    },
  };
}
