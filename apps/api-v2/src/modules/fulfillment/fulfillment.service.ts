import { randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import {
  customerId,
  parse,
  productSnapshot,
  type CheckoutProduct,
} from '../checkout/checkout.model.js';
import { checkoutProductSql } from '../checkout/checkout-product.sql.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import {
  bindingSchema,
  empty,
  gate,
  dto,
  audit,
  outbox,
  type PurchaseRow,
} from './fulfillment.model.js';
import { FulfillmentCapabilities } from './fulfillment-registry.js';
import { requirePaid } from './fulfillment-eligibility.js';
import { assertFunding, reserveFunding } from './supplier-funding.js';

@Injectable()
export class FulfillmentV2Service {
  constructor(
    @Inject(FulfillmentWriteDatabaseService)
    private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(FulfillmentCapabilities) private readonly capabilities: FulfillmentCapabilities,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  reserve(paymentId: string, body: unknown, subject: string) {
    parse(empty, body);
    return this.writer.transaction(async (db) => {
      await gate(db);
      const owner = await customerId(db, subject);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        'v2-purchase:' + paymentId,
      ]);
      const payment = (
        await db.query<{ checkout_intent_id: string }>(
          `SELECT checkout_intent_id FROM api_v2_payments
        WHERE id=$1 AND customer_id=$2 FOR SHARE`,
          [paymentId, owner],
        )
      ).rows[0];
      if (!payment) throw new NotFoundException();
      await requirePaid(db, paymentId, owner);
      const existing = (
        await db.query<PurchaseRow>('SELECT * FROM api_v2_supplier_purchases WHERE payment_id=$1', [
          paymentId,
        ])
      ).rows[0];
      if (existing) return dto(existing);
      const intent = (
        await db.query<{
          supplier_binding_snapshot: unknown;
          quantity: number;
          store_product_id: string;
        }>(
          'SELECT supplier_binding_snapshot,quantity,store_product_id FROM api_v2_checkout_intents WHERE id=$1 AND customer_id=$2',
          [payment.checkout_intent_id, owner],
        )
      ).rows[0];
      if (!intent) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      const parsed = bindingSchema.safeParse(intent.supplier_binding_snapshot);
      if (!parsed.success || Object.keys(parsed.data.purchaseRequirements).length)
        throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      const binding = parsed.data;
      this.capabilities.require(binding.supplierId);
      await gate(db, binding.supplierId);
      const cost = binding.costPriceVnd * intent.quantity;
      if (!Number.isSafeInteger(cost)) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      const balanceCheckedAt = this.config.API_V2_FUNDING_GATE_ENABLED
        ? await assertFunding(db, binding.supplierId, cost, {
            maxAgeSeconds: this.config.API_V2_STOCK_MAX_AGE_SECONDS,
            bufferVnd: this.config.API_V2_FUNDING_BUFFER_VND,
          })
        : null;
      const product = (
        await db.query<CheckoutProduct>(checkoutProductSql, [
          intent.store_product_id,
          Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS),
        ])
      ).rows[0];
      if (!product) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      const current = productSnapshot(product, intent.quantity);
      const same = (
        await db.query<{ same: boolean }>('SELECT $1::jsonb=$2::jsonb AS same', [
          JSON.stringify(current.binding),
          JSON.stringify(binding),
        ])
      ).rows[0];
      if (!same?.same) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      const id = randomUUID();
      const row = (
        await db.query<PurchaseRow>(
          `INSERT INTO api_v2_supplier_purchases
        (id,payment_id,checkout_intent_id,customer_id,supplier_id,operation_key,quantity,unit_cost_vnd,total_cost_vnd,source_snapshot)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) RETURNING *`,
          [
            id,
            paymentId,
            payment.checkout_intent_id,
            owner,
            binding.supplierId,
            'purchase:v2:' + paymentId,
            intent.quantity,
            binding.costPriceVnd,
            cost,
            JSON.stringify(binding),
          ],
        )
      ).rows[0]!;
      if (balanceCheckedAt)
        await reserveFunding(db, row.id, binding.supplierId, cost, balanceCheckedAt);
      await outbox(db, id, 'DISPATCH');
      await audit(db, id, 'API_V2_PURCHASE_RESERVED', subject);
      return dto(row);
    });
  }
  detail(id: string, subject: string, audience: 'CUSTOMER' | 'ADMIN') {
    return this.reader.read(async (db) => {
      const owner = audience === 'CUSTOMER' ? await customerId(db, subject) : null;
      if (audience === 'ADMIN') await requireMembership(db, subject);
      const row = (
        await db.query<PurchaseRow>(
          'SELECT * FROM api_v2_supplier_purchases WHERE id=$1 AND ($2::uuid IS NULL OR customer_id=$2)',
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      const delivery = await db.query(
        `SELECT 1 FROM api_v2_delivery_records WHERE purchase_id=$1 AND state='SEALED'`,
        [id],
      );
      return dto(row, row.state === 'CONFIRMED' && !row.needs_review && delivery.rows.length > 0);
    });
  }

  deliveryStatus(id: string, subject: string) {
    return this.reader.read(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<PurchaseRow & { has_delivery: boolean }>(
          `SELECT p.*, EXISTS(
             SELECT 1 FROM api_v2_delivery_records d
             WHERE d.purchase_id=p.id AND d.state='SEALED'
           ) AS has_delivery
           FROM api_v2_supplier_purchases p
           WHERE p.id=$1 AND p.customer_id=$2`,
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      const available = row.state === 'CONFIRMED' && !row.needs_review && row.has_delivery;
      const access = available
        ? 'AVAILABLE'
        : row.needs_review || ['FAILED', 'REVIEW'].includes(row.state)
          ? 'REVIEW'
          : 'PROCESSING';
      return {
        purchaseId: row.id,
        state: row.state,
        access,
        deliveryFormat: available ? 'ZIP_V2_SANDBOX' : null,
        download: available ? `/api/v2/customer/purchases/${row.id}/download` : null,
      };
    });
  }
}
