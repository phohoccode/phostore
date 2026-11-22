import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CustomerOrderPayment, CustomerOrderPaymentReason, PaymentStatus, PaymentView } from '@sumistore/contracts';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { PaymentWriteDatabaseService } from '../../common/database/payment-write-database.service.js';
import { customerId } from '../checkout/checkout.model.js';
import { discountView, type CheckoutDiscountSnapshot } from '../checkout/checkout-discount.js';
import { requirePaymentOwnership } from './payment.model.js';
import { PaymentV2Service } from './payment-service.js';
import { PaymentWebhookVerifier } from './payment-verifier.js';

const tokenPattern = /^[A-Za-z0-9_-]{24}$/;
type WebsitePaymentRow = {
  token: string;
  public_code: string;
  product_id: string;
  title: string;
  unit_price_vnd: string;
  quantity: number;
  amount_vnd: string;
  discount_snapshot: CheckoutDiscountSnapshot | null;
  expires_at: Date;
  status: PaymentStatus;
  checkout_outcome: PaymentView['checkoutOutcome'] | null;
  cancellation_state: string;
  canceled_at: Date | null;
  cancellation_reason: string | null;
  mode: PaymentView['mode'];
  merchant_fingerprint: string;
  payment_id: string;
  attempt_id: string;
  attempt_no: number;
  transfer_description: string | null;
  checkout_url: string | null;
  qr_payload: string | null;
};

const v2Projection = `SELECT t.token,'V2-'||p.order_code AS public_code,c.store_product_id AS product_id,
  c.product_title_snapshot AS title,c.unit_price_vnd,c.quantity,p.amount_vnd,c.discount_snapshot,p.expires_at,
  CASE WHEN p.status='PAID' THEN 'PAID'
    WHEN p.cancellation_state='CONFIRMED' THEN 'CANCELED'
    WHEN p.needs_review OR p.status='PAYMENT_REVIEW' THEN 'PAYMENT_REVIEW'
    WHEN p.cancellation_state<>'NONE' THEN 'CANCEL_PENDING'
    WHEN p.status='RESERVED' THEN 'CREATE_PENDING' ELSE p.status END AS status,
  CASE WHEN p.status='PAID' THEN 'VERIFIED_PAYMENT_RECORDED'
    WHEN p.needs_review OR p.status='PAYMENT_REVIEW' THEN 'RECONCILE_REQUIRED'
    WHEN p.status='RESERVED' AND p.cancellation_state='NONE' THEN 'LOCAL_INTENT_CREATED'
    WHEN p.status='PENDING' AND p.cancellation_state='NONE' THEN 'PAYOS_LINK_CREATED' END AS checkout_outcome,
  p.cancellation_state,CASE WHEN p.cancellation_state='CONFIRMED' THEN p.updated_at END AS canceled_at,
  p.cancellation_reason,p.mode,p.merchant_fingerprint,p.id AS payment_id,p.id AS attempt_id,1 AS attempt_no,
  NULL::text AS transfer_description,NULL::text AS checkout_url,NULL::text AS qr_payload
  FROM api_v2_website_checkout_tokens t JOIN api_v2_payments p ON p.id=t.payment_id
  JOIN api_v2_checkout_intents c ON c.id=p.checkout_intent_id AND c.customer_id=p.customer_id
  WHERE p.customer_id=$2 AND c.owner_telegram_snapshot IS NULL AND p.owner='API_V2'`;

const historicalProjection = `SELECT i.callback_token AS token,o.public_code,o.store_product_id AS product_id,
  o.product_title_snapshot AS title,o.sale_price_snapshot_vnd AS unit_price_vnd,o.quantity,
  o.total_snapshot_vnd AS amount_vnd,o.discount_snapshot,o.payment_expires_at AS expires_at,i.mode,
  CASE WHEN i.status='PENDING' AND i.cancellation_state<>'NONE' THEN 'CANCEL_PENDING'
    ELSE i.status END AS status,
  CASE WHEN i.status='CREATE_UNKNOWN' THEN 'PAYMENT_UNKNOWN'
    WHEN i.status='PAYMENT_REVIEW' OR (i.status='PENDING' AND
      (i.create_outcome='UNKNOWN' OR i.cancellation_state IN ('PENDING','UNKNOWN','REJECTED')))
    THEN 'RECONCILE_REQUIRED' END AS checkout_outcome,
  i.cancellation_state,o.canceled_at,o.cancellation_reason,i.merchant_fingerprint,i.payment_id,
  i.id AS attempt_id,i.attempt_no,
  i.transfer_description,i.checkout_url,i.qr_payload
  FROM payment_intents i JOIN orders o ON o.id=i.order_id
  WHERE o.customer_id=$2 AND i.sales_channel='WEBSITE'`;

const paymentReasons: Partial<Record<PaymentStatus, CustomerOrderPaymentReason>> = {
  PAID: 'PAYMENT_ALREADY_COMPLETED',
  PAYMENT_REVIEW: 'PAYMENT_RECONCILING',
  CREATE_UNKNOWN: 'PAYMENT_RECONCILING',
  EXPIRED: 'ORDER_EXPIRED',
  CANCELED: 'PAYMENT_CANCELED',
  CANCEL_PENDING: 'PAYMENT_CANCELED',
  FAILED: 'PAYMENT_FAILED',
};

function toView(row: WebsitePaymentRow): PaymentView {
  const discount = discountView(row.discount_snapshot);
  const reconcile = row.checkout_outcome === 'RECONCILE_REQUIRED' ||
    row.checkout_outcome === 'PAYMENT_UNKNOWN';
  const showInstructions = row.status === 'PENDING' && row.expires_at > new Date() && !reconcile;
  return {
    token: row.token,
    publicCode: row.public_code,
    productId: row.product_id,
    title: row.title,
    unitPriceVnd: Number(row.unit_price_vnd),
    quantity: row.quantity,
    amountVnd: Number(row.amount_vnd),
    ...(discount ? { subtotalVnd: discount.subtotalVnd, discountVnd: discount.discountVnd, appliedCode: discount } : {}),
    expiresAt: row.expires_at.toISOString(),
    status: row.status,
    mode: row.mode,
    policy: 'NONE',
    cancellationState: row.cancellation_state,
    canceledAt: row.canceled_at?.toISOString() ?? null,
    cancellationReason: row.cancellation_reason,
    ...(row.checkout_outcome ? { checkoutOutcome: row.checkout_outcome } : {}),
    ...(showInstructions && row.checkout_url ? { checkoutUrl: row.checkout_url } : {}),
    ...(showInstructions && row.qr_payload ? { qrPayload: row.qr_payload } : {}),
    ...(!reconcile && row.transfer_description ? { transferDescription: row.transfer_description } : {}),
  };
}

@Injectable()
export class WebsitePaymentService {
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(PaymentWriteDatabaseService) private readonly writer: PaymentWriteDatabaseService,
    @Inject(PaymentV2Service) private readonly payments: PaymentV2Service,
    @Inject(PaymentWebhookVerifier) private readonly verifier: PaymentWebhookVerifier,
  ) {}

  async create(intentId: string, subject: string) {
    const token = await this.payments.reserveWebsite(intentId, subject);
    return this.status(token, subject);
  }

  async status(token: string, subject: string) {
    if (!tokenPattern.test(token)) throw new BadRequestException('INVALID_CHECKOUT_TOKEN');
    const row = await this.find(token, subject, 'token');
    if (!row) throw new NotFoundException('PAYMENT_NOT_FOUND');
    return toView(row);
  }

  async cancel(token: string, body: unknown, subject: string) {
    if (!tokenPattern.test(token)) throw new BadRequestException('INVALID_CHECKOUT_TOKEN');
    const paymentId = await this.reader.read(async (db) => {
      const owner = await customerId(db, subject);
      return (await db.query<{ id: string }>(
        `SELECT p.id FROM api_v2_website_checkout_tokens t
         JOIN api_v2_payments p ON p.id=t.payment_id
         JOIN api_v2_checkout_intents c ON c.id=p.checkout_intent_id AND c.customer_id=p.customer_id
         WHERE t.token=$1 AND p.customer_id=$2 AND c.owner_telegram_snapshot IS NULL
           AND p.owner='API_V2'`,
        [token, owner],
      )).rows[0]?.id ?? null;
    });
    if (!paymentId) throw new NotFoundException('PAYMENT_NOT_FOUND');
    await this.payments.cancel(paymentId, body, subject);
    return this.status(token, subject);
  }

  async orderPayment(orderId: string, subject: string): Promise<CustomerOrderPayment | null> {
    const row = await this.find(orderId, subject, 'orderId');
    if (!row) return null;
    const view = toView(row);
    const canPay = view.status === 'PENDING' && Boolean(view.qrPayload || view.checkoutUrl);
    const reason = view.status === 'PENDING'
      ? (canPay ? 'PAYMENT_AVAILABLE' : 'PAYMENT_QR_UNAVAILABLE')
      : paymentReasons[view.status] ?? 'PAYMENT_UNAVAILABLE';
    return {
      attemptId: row.attempt_id,
      attemptNo: row.attempt_no,
      amountVnd: view.amountVnd,
      currency: 'VND',
      status: view.status,
      expiresAt: view.expiresAt,
      serverTime: new Date().toISOString(),
      canPay,
      canRefreshQr: view.status === 'PENDING' && row.expires_at > new Date(),
      canCreateNewAttempt: false,
      reason,
      ...(view.checkoutUrl ? { checkoutUrl: view.checkoutUrl } : {}),
      ...(view.qrPayload ? { qrPayload: view.qrPayload } : {}),
      ...(view.transferDescription ? { transferDescription: view.transferDescription } : {}),
    };
  }

  private async find(reference: string, subject: string, kind: 'token' | 'orderId') {
    const nativeSql = v2Projection + (kind === 'token' ? ' AND t.token=$1' : ' AND p.id=$1::uuid');
    const historicalSql = historicalProjection + (kind === 'token' ? ' AND i.callback_token=$1'
      : ' AND o.id=$1::uuid AND i.superseded_by IS NULL');
    const result = await this.reader.read(async (db) => {
      const owner = await customerId(db, subject);
      const values = [reference, owner];
      const native = this.config.API_V2_PAYMENT_ENABLED
        ? (await db.query<WebsitePaymentRow>(nativeSql, values)).rows[0] : undefined;
      if (native) return { row: native, native: true };
      const row = (await db.query<WebsitePaymentRow>(historicalSql, values)).rows[0];
      return row ? { row, native: false } : null;
    });
    if (!result) return null;
    const { row, native } = result;
    if (!native || !this.config.API_V2_PAYMENT_LIVE_ENABLED || row.mode !== 'LIVE' || row.status !== 'PENDING')
      return row;
    return this.writer.transaction(async (db) => {
      await requirePaymentOwnership(db, this.verifier.merchant);
      const current = (await db.query<WebsitePaymentRow>(nativeSql, [reference, await customerId(db, subject)])).rows[0];
      if (!current || current.status !== 'PENDING' || current.merchant_fingerprint !== this.verifier.merchant)
        return current ?? null;
      const instructions = await this.instructions(db, current.payment_id);
      return { ...current, ...instructions };
    });
  }

  private async instructions(db: ReadExecutor, paymentId: string) {
    return (await db.query<Pick<WebsitePaymentRow, 'qr_payload' | 'checkout_url' | 'transfer_description'>>(
      `SELECT i.qr_payload,i.checkout_url,p.description AS transfer_description
       FROM api_v2_payments p JOIN api_v2_payment_instructions i ON i.payment_id=p.id
       WHERE p.id=$1 AND p.status='PENDING' AND p.cancellation_state='NONE'
         AND NOT p.needs_review AND p.expires_at>clock_timestamp()`,
      [paymentId],
    )).rows[0];
  }
}
