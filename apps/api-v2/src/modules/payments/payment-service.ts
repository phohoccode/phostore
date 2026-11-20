import { randomInt, randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { PaymentWriteDatabaseService } from '../../common/database/payment-write-database.service.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { PaymentV2Error } from '../../common/filters/http-errors.js';
import {
  customerId,
  parse,
  productSnapshot,
  type CheckoutProduct,
} from '../checkout/checkout.model.js';
import { checkoutProductSql } from '../checkout/checkout-product.sql.js';
import { PaymentWebhookVerifier } from './payment-verifier.js';
import {
  emptyPaymentBody,
  paymentColumns,
  paymentDto,
  paymentAudit,
  paymentOutbox,
  requirePaymentOwnership,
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
  reserve(intentId: string, body: unknown, subject: string) {
    parse(emptyPaymentBody, body);
    return this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      await requirePaymentOwnership(db, this.verifier.merchant);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        'v2-payment-intent:' + intentId,
      ]);
      const intent = (
        await db.query(
          `SELECT *,quote_expires_at<=clock_timestamp() AS quote_expired FROM api_v2_checkout_intents WHERE id=$1 AND customer_id=$2 AND owner='API_V2'`,
          [intentId, owner],
        )
      ).rows[0];
      if (!intent) throw new NotFoundException();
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
        return paymentDto(existing);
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
      const snapshot = productSnapshot(product, Number(intent.quantity));
      const binding = (
        await db.query<{ equal: boolean }>('SELECT $1::jsonb=$2::jsonb AS equal', [
          JSON.stringify(snapshot.binding),
          JSON.stringify(intent.supplier_binding_snapshot),
        ])
      ).rows[0];
      if (
        snapshot.totalVnd !== Number(intent.total_vnd) ||
        snapshot.unitPriceVnd !== Number(intent.unit_price_vnd) ||
        snapshot.title !== intent.product_title_snapshot ||
        snapshot.version !== intent.product_version_snapshot ||
        binding?.equal !== true
      )
        throw new PaymentV2Error('PAYMENT_AMOUNT_MISMATCH');
      const id = randomUUID(),
        orderCode = randomInt(1000000000000, 9000000000000);
      // No shared allocator claim is made while issuance is blocked. Never reassign collisions.
      if (
        (await db.query('SELECT 1 FROM payment_intents WHERE order_code=$1 LIMIT 1', [orderCode]))
          .rows.length
      )
        throw new PaymentV2Error('PAYMENT_RETRY_REQUIRED');
      const row = (
        await db.query<PaymentRow>(
          `INSERT INTO api_v2_payments
        (id,checkout_intent_id,customer_id,amount_vnd,merchant_fingerprint,order_code,description,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '15 minutes') RETURNING ${paymentColumns}`,
          [
            id,
            intentId,
            owner,
            snapshot.totalVnd,
            this.verifier.merchant,
            orderCode,
            'V2' + id.replaceAll('-', '').slice(0, 16).toUpperCase(),
          ],
        )
      ).rows[0]!;
      await paymentOutbox(db, id, 'CREATE_LINK');
      await paymentAudit(db, id, 'API_V2_PAYMENT_RESERVED', subject);
      return paymentDto(row);
    });
  }
  detail(id: string, subject: string, audience: 'ADMIN' | 'CUSTOMER') {
    return this.reader.read(async (db) => {
      const owner = audience === 'CUSTOMER' ? await customerId(db, subject) : null;
      if (audience === 'ADMIN') await requireMembership(db, subject);
      const row = (
        await db.query<PaymentRow>(
          `SELECT ${paymentColumns} FROM api_v2_payments WHERE id=$1 AND ($2::uuid IS NULL OR customer_id=$2)`,
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      return paymentDto(row);
    });
  }
}
