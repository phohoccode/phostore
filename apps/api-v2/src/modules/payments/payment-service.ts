import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { PaymentWriteDatabaseService } from '../../common/database/payment-write-database.service.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { PaymentV2Error } from '../../common/filters/http-errors.js';
import {
  checkoutSubject,
  customerId,
  parse,
  productSnapshot,
  heldQuantity,
  type CheckoutProduct,
  type CheckoutCustomer,
  type IntentRow,
} from '../checkout/checkout.model.js';
import { evaluateDiscount } from '../checkout/checkout-discount.js';
import { checkoutProductSql } from '../checkout/checkout-product.sql.js';
import { detail as adminPaymentDetail } from '../admin-read/admin-payment-history.js';
import { requireLiveSupplier } from '../fulfillment/live-supplier-approval.js';
import { assertFunding } from '../fulfillment/supplier-funding.js';
import { readPurchaseInputs, validateCheckoutPurchaseInputs } from '../checkout/checkout-purchase-inputs.js';
import { idParam } from '../orders/order-read.model.js';
import { PaymentWebhookVerifier } from './payment-verifier.js';
import {
  emptyPaymentBody,
  paymentColumns,
  paymentDto,
  paymentAudit,
  paymentOutbox,
  requirePaymentOwnership,
  requireLivePaymentApproval,
  type PaymentRow,
} from './payment.model.js';

@Injectable()
export class PaymentV2Service {
  constructor(
    @Inject(PaymentWriteDatabaseService) private readonly writer: PaymentWriteDatabaseService,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(PaymentWebhookVerifier) private readonly verifier: PaymentWebhookVerifier,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  adminDetail(id: string, subject: string) {
    return this.reader.read(async (db) => {
      const role = await requireMembership(db, subject);
      return adminPaymentDetail(db, id, role === 'OWNER' ? 'owner' : 'admin', this.config.API_V2_PAYMENT_ENABLED);
    });
  }
  async reserve(intentId: string, body: unknown, subject: CheckoutCustomer) {
    parse(emptyPaymentBody, body);
    const reserved = await this.reservePayment(intentId, subject, false);
    return paymentDto(reserved.row);
  }
  async reserveWebsite(intentId: string, subject: string) {
    const reserved = await this.reservePayment(intentId, subject, true);
    if (!reserved.token) throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
    return reserved.token;
  }
  private reservePayment(intentId: string, subject: CheckoutCustomer, website: boolean) {
    return this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      await requirePaymentOwnership(db, this.verifier.merchant);
      if (this.config.API_V2_PAYMENT_LIVE_ENABLED)
        await requireLivePaymentApproval(db, this.verifier.merchant);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        'v2-payment-intent:' + intentId,
      ]);
      const intent = (
        await db.query<IntentRow & {
          quote_expired: boolean;
          supplier_binding_snapshot: unknown;
          owner_telegram_snapshot: string | null;
        }>(
          `SELECT *,quote_expires_at<=clock_timestamp() AS quote_expired FROM api_v2_checkout_intents WHERE id=$1 AND customer_id=$2 AND owner='API_V2'`,
          [intentId, owner],
        )
      ).rows[0];
      if (!intent || (website && intent.owner_telegram_snapshot !== null) ||
          (typeof subject !== 'string' && intent.owner_telegram_snapshot !== subject.subject))
        throw new NotFoundException();
      if (this.config.API_V2_PAYMENT_LIVE_ENABLED &&
          intent.owner_telegram_snapshot !== null && !this.config.API_V2_TELEGRAM_DELIVERY_ENABLED)
        throw new PaymentV2Error('PAYMENT_DISABLED');
      const existing = (
        await db.query<PaymentRow>(
          `SELECT ${paymentColumns} FROM api_v2_payments WHERE checkout_intent_id=$1`,
          [intentId],
        )
      ).rows[0];
      if (existing) {
        if (
          existing.customer_id !== owner ||
          existing.merchant_fingerprint !== this.verifier.merchant
        )
          throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
        return { row: existing, token: website ? await this.websiteToken(db, existing.id) : null };
      }
      if (intent.quote_expired) throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      await db.query('SELECT id FROM store_products WHERE id=$1 FOR UPDATE', [
        intent.store_product_id,
      ]);
      const product = (
        await db.query<CheckoutProduct>(checkoutProductSql, [
          intent.store_product_id,
          Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS),
        ])
      ).rows[0];
      if (!product) throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      const held = await heldQuantity(db, intent.store_product_id, intentId);
      const snapshot = productSnapshot(product, Number(intent.quantity), held);
      validateCheckoutPurchaseInputs(this.config, snapshot.binding, snapshot.quantity,
        await readPurchaseInputs(db, this.config, intentId, owner));
      if (this.config.API_V2_PAYMENT_LIVE_ENABLED) {
        const credentialFingerprint = await requireLiveSupplier(db, this.config, snapshot.binding.supplierId);
        await assertFunding(db, snapshot.binding.supplierId, snapshot.binding.costPriceVnd * snapshot.quantity, {
          maxAgeSeconds: this.config.API_V2_STOCK_MAX_AGE_SECONDS,
          bufferVnd: this.config.API_V2_FUNDING_BUFFER_VND,
          credentialFingerprint,
        });
      }
      const binding = (
        await db.query<{ equal: boolean }>('SELECT $1::jsonb=$2::jsonb AS equal', [
          JSON.stringify(snapshot.binding),
          JSON.stringify(intent.supplier_binding_snapshot),
        ])
      ).rows[0];
      if (
        snapshot.totalVnd !== (intent.discount_snapshot?.subtotalVnd ?? Number(intent.total_vnd)) ||
        snapshot.unitPriceVnd !== Number(intent.unit_price_vnd) ||
        snapshot.title !== intent.product_title_snapshot ||
        snapshot.version !== intent.product_version_snapshot ||
        binding?.equal !== true
      )
        throw new PaymentV2Error('PAYMENT_AMOUNT_MISMATCH');
      const discount = intent.discount_snapshot
        ? await evaluateDiscount(db, this.config, intent.discount_snapshot.code, owner, snapshot, true)
        : null;
      if (discount) {
        const match = (await db.query<{ equal: boolean }>(
          'SELECT discount_snapshot=$2::jsonb AS equal FROM api_v2_checkout_intents WHERE id=$1',
          [intentId, JSON.stringify(discount)],
        )).rows[0];
        if (match?.equal !== true || discount.totalVnd !== Number(intent.total_vnd))
          throw new PaymentV2Error('PAYMENT_AMOUNT_MISMATCH');
      }
      const id = randomUUID(),
        orderCode = randomInt(1000000000000, 9000000000000);
      if (
        (await db.query('SELECT 1 FROM payment_intents WHERE order_code=$1 LIMIT 1', [orderCode]))
          .rows.length
      )
        throw new PaymentV2Error('PAYMENT_RETRY_REQUIRED');
      const row = (
        await db.query<PaymentRow>(
          `INSERT INTO api_v2_payments
        (id,checkout_intent_id,customer_id,amount_vnd,merchant_fingerprint,order_code,description,expires_at,mode)
        VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '15 minutes',$8) RETURNING ${paymentColumns}`,
          [
            id,
            intentId,
            owner,
            discount?.totalVnd ?? snapshot.totalVnd,
            this.verifier.merchant,
            orderCode,
            'V2' + id.replaceAll('-', '').slice(0, 16).toUpperCase(),
            this.config.API_V2_PAYMENT_LIVE_ENABLED ? 'LIVE' : 'TEST',
          ],
        )
      ).rows[0]!;
      const extended = await db.query(
        `UPDATE api_v2_checkout_stock_reservations
         SET expires_at=GREATEST(expires_at,$2::timestamptz)
         WHERE intent_id=$1 AND released_at IS NULL AND expires_at>clock_timestamp()
         RETURNING intent_id`, [intentId, row.expires_at],
      );
      if (!extended.rows.length) throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      if (discount) {
        await db.query(
          `INSERT INTO api_v2_checkout_discount_reservations(intent_id,code_id,customer_id,snapshot)
           VALUES($1,$2,$3,$4::jsonb)`,
          [intentId, discount.codeId, owner, JSON.stringify(discount)],
        );
      }
      await paymentOutbox(db, id, 'CREATE_LINK');
      await paymentAudit(db, id, 'API_V2_PAYMENT_RESERVED', checkoutSubject(subject));
      return { row, token: website ? await this.websiteToken(db, row.id) : null };
    });
  }

  private async websiteToken(db: ReadExecutor, paymentId: string) {
    await db.query(
      `INSERT INTO api_v2_website_checkout_tokens(payment_id,token)
       VALUES($1,$2) ON CONFLICT(payment_id) DO NOTHING`,
      [paymentId, randomBytes(18).toString('base64url')],
    );
    const row = (await db.query<{ token: string }>(
      'SELECT token FROM api_v2_website_checkout_tokens WHERE payment_id=$1',
      [paymentId],
    )).rows[0];
    if (!row) throw new PaymentV2Error('PAYMENT_RETRY_REQUIRED');
    return row.token;
  }
  async detail(id: string, subject: CheckoutCustomer, audience: 'ADMIN' | 'CUSTOMER') {
    const row = await this.reader.read(async (db) => {
      const owner = audience === 'CUSTOMER' ? await customerId(db, subject) : null;
      if (audience === 'ADMIN') {
        if (typeof subject !== 'string') throw new UnauthorizedException();
        await requireMembership(db, subject);
      }
      const row = (
        await db.query<PaymentRow>(
          `SELECT ${paymentColumns} FROM api_v2_payments p WHERE id=$1 AND ($2::uuid IS NULL OR customer_id=$2)
           AND ($3::text IS NULL OR EXISTS (
             SELECT 1 FROM api_v2_checkout_intents q WHERE q.id=p.checkout_intent_id AND q.owner_telegram_snapshot=$3
           ))`,
          [id, owner, typeof subject === 'string' ? null : subject.subject],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      return row;
    });
    const view = paymentDto(row);
    if (audience !== 'CUSTOMER' || !this.config.API_V2_PAYMENT_LIVE_ENABLED || row.status !== 'PENDING')
      return view;
    const instructions = await this.writer.transaction(async (db) => {
      await requirePaymentOwnership(db, this.verifier.merchant);
      await requireLivePaymentApproval(db, this.verifier.merchant);
      return (await db.query<{ qr_payload: string; checkout_url: string }>(
        `SELECT i.qr_payload,i.checkout_url
         FROM api_v2_payments p JOIN api_v2_payment_instructions i ON i.payment_id=p.id
         WHERE p.id=$1 AND p.customer_id=$2 AND p.merchant_fingerprint=$3 AND p.status='PENDING'
           AND p.mode='LIVE' AND p.expires_at>clock_timestamp() AND NOT p.needs_review AND p.cancellation_state='NONE'
           AND ($4::text IS NULL OR EXISTS (
             SELECT 1 FROM api_v2_checkout_intents q WHERE q.id=p.checkout_intent_id AND q.owner_telegram_snapshot=$4
           ))`,
        [id, await customerId(db, subject), this.verifier.merchant, typeof subject === 'string' ? null : subject.subject],
      )).rows[0];
    });
    if (!instructions) return view;
    return { ...view, paymentInstructionsAvailable: true, qrPayload: instructions.qr_payload,
      checkoutUrl: instructions.checkout_url };
  }

  cancel(id: string, body: unknown, subject: CheckoutCustomer) {
    parse(emptyPaymentBody, body);
    return this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<PaymentRow>(
          `SELECT ${paymentColumns} FROM api_v2_payments p WHERE id=$1 AND customer_id=$2
           AND ($3::text IS NULL OR EXISTS (
             SELECT 1 FROM api_v2_checkout_intents q WHERE q.id=p.checkout_intent_id AND q.owner_telegram_snapshot=$3
           )) FOR UPDATE`,
          [id, owner, typeof subject === 'string' ? null : subject.subject],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      if (row.status === 'PAID') return { ...paymentDto(row), outcome: 'PAID' as const };
      if (row.cancellation_state === 'CONFIRMED')
        return { ...paymentDto(row), outcome: 'CANCELED' as const };
      if (row.cancellation_state === 'REQUESTED')
        return { ...paymentDto(row), outcome: 'RECONCILE' as const };
      if (row.status === 'PAYMENT_REVIEW' || row.needs_review)
        throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      if (row.status !== 'RESERVED' && row.status !== 'PENDING')
        throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      if (row.expires_at <= new Date()) throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      const blocked = await db.query(
        `SELECT 1 WHERE EXISTS(
           SELECT 1 FROM api_v2_supplier_purchases s WHERE s.payment_id=$1
         ) OR EXISTS(
           SELECT 1 FROM api_v2_refund_requests r WHERE r.payment_id=$1
         ) OR EXISTS(
           SELECT 1 FROM api_v2_delivery_records d
           JOIN api_v2_supplier_purchases s ON s.id=d.purchase_id
           WHERE s.payment_id=$1
         )`,
        [id],
      );
      if (blocked.rows.length) throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      await requirePaymentOwnership(db, this.verifier.merchant);
      if (row.merchant_fingerprint !== this.verifier.merchant)
        throw new PaymentV2Error('PAYMENT_REVIEW_REQUIRED');
      await db.query(
        `UPDATE api_v2_payments SET cancellation_state='REQUESTED',cancellation_requested_at=now(),cancellation_reason='CUSTOMER_REQUEST',updated_at=now() WHERE id=$1 AND cancellation_state='NONE'`,
        [id],
      );
      const closed = await db.query(
        `UPDATE api_v2_payments p SET cancellation_state='CONFIRMED',updated_at=now()
         WHERE p.id=$1 AND p.status='RESERVED' AND p.cancellation_state='REQUESTED'
           AND p.provider_link_id IS NULL AND p.receipt_hash IS NULL AND NOT p.needs_review
           AND NOT EXISTS(SELECT 1 FROM api_v2_payment_dispatches d WHERE d.payment_id=p.id)
           AND NOT EXISTS(SELECT 1 FROM api_v2_payment_inbox e
             WHERE e.order_code=p.order_code AND e.merchant_fingerprint=p.merchant_fingerprint)
         RETURNING p.id`, [id],
      );
      if (closed.rows.length) {
        await db.query(
          `UPDATE api_v2_checkout_stock_reservations SET released_at=clock_timestamp()
           WHERE intent_id=$1 AND released_at IS NULL`, [row.checkout_intent_id],
        );
        await paymentAudit(db, id, 'API_V2_PAYMENT_CANCEL_CONFIRMED', checkoutSubject(subject));
        return {
          ...paymentDto({ ...row, cancellation_state: 'CONFIRMED', cancellation_reason: 'CUSTOMER_REQUEST' }),
          outcome: 'CANCELED' as const,
        };
      }
      await paymentOutbox(db, id, 'RECONCILE_REQUIRED', 'customer-cancel');
      await paymentAudit(db, id, 'API_V2_PAYMENT_CANCEL_REQUESTED', checkoutSubject(subject));
      const updated = (
        await db.query<PaymentRow>(`SELECT ${paymentColumns} FROM api_v2_payments WHERE id=$1`, [
          id,
        ])
      ).rows[0]!;
      return { ...paymentDto(updated), outcome: 'RECONCILE' as const };
    });
  }

  async cancelOrder(reference: string, body: unknown, subject: CheckoutCustomer) {
    parse(emptyPaymentBody, body);
    const id = await this.reader.read(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<{ id: string }>(
          `SELECT p.id
           FROM api_v2_payments p
           JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id AND q.customer_id=p.customer_id
           WHERE p.customer_id=$1 AND (p.id=$2::uuid OR 'V2-'||p.order_code=$3)
             AND ($4::text IS NULL OR q.owner_telegram_snapshot=$4)
           ORDER BY (p.id=$2::uuid) DESC,p.created_at DESC,p.id DESC LIMIT 1`,
          [owner, idParam.safeParse({ id: reference }).success ? reference : null, reference,
            typeof subject === 'string' ? null : subject.subject],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      return row.id;
    });
    return this.cancel(id, body, subject);
  }
}
