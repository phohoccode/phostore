import { createHash } from 'node:crypto';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { purchaseInputsSchema } from '@sumistore/payments';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { money, timestamp } from '../catalog/catalog-read.model.js';
import { CheckoutError } from '../../common/filters/http-errors.js';
import { discountView, type CheckoutDiscountSnapshot } from './checkout-discount.js';

export const quoteInput = z
  .object({
    productId: z.string().uuid(),
    quantity: z.number().int().min(1).max(100),
    purchaseInputs: purchaseInputsSchema.optional(),
    discountCode: z.string().max(64).optional(),
  })
  .strict();
export const createInput = z
  .object({
    quoteToken: z.string().min(40).max(8192),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{20,128}$/),
    purchaseInputs: purchaseInputsSchema.optional(),
  })
  .strict();
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException();
  return result.data;
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export type CheckoutCustomer = string | Readonly<{ provider: 'TELEGRAM_BOT'; subject: string }>;

export function checkoutSubject(customer: CheckoutCustomer) {
  return typeof customer === 'string' ? customer : 'telegram:' + customer.subject;
}

export async function customerId(db: ReadExecutor, customer: CheckoutCustomer) {
  const provider = typeof customer === 'string' ? 'SUPABASE' : customer.provider;
  const subject = typeof customer === 'string' ? customer : customer.subject;
  const row = (
    await db.query<{ customer_id: string }>(
      `SELECT i.customer_id FROM customer_identities i
       WHERE i.provider=$1 AND i.provider_subject=$2 AND i.verified_at IS NOT NULL
         AND ($1<>'TELEGRAM_BOT' OR EXISTS(
           SELECT 1 FROM customers c WHERE c.id=i.customer_id AND c.telegram_user_id=$2
         ))`,
      [provider, subject],
    )
  ).rows[0];
  if (!row) throw new UnauthorizedException();
  return row.customer_id;
}
export async function heldQuantity(db: ReadExecutor, productId: string, excludeIntentId?: string) {
  const row = (await db.query<{ quantity: string }>(
    `SELECT COALESCE(sum(quantity),0)::text AS quantity
     FROM api_v2_checkout_stock_reservations
     WHERE store_product_id=$1 AND expires_at>clock_timestamp() AND released_at IS NULL
       AND ($2::uuid IS NULL OR intent_id<>$2::uuid)`,
    [productId, excludeIntentId ?? null],
  )).rows[0];
  const quantity = Number(row?.quantity ?? 0);
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new CheckoutError('PRODUCT_UNAVAILABLE');
  return quantity;
}
export type CheckoutProduct = {
  id: string;
  display_name: string;
  display_description: string | null;
  usage_instructions: string | null;
  warranty_policy: string | null;
  sale_price_vnd: string | number;
  version: number;
  cost_price_vnd: string | number | null;
  supplier_id: string;
  supplier_product_id: string;
  source_id: string;
  supplier_offer_id: string | null;
  product_type: string;
  purchase_requirements: unknown;
  availability: string;
  stock_freshness: string;
  stock_quantity: number | null;
  offer_metadata: unknown;
};
export function productSnapshot(p: CheckoutProduct, quantity: number, heldQuantity = 0) {
  const unitPrice = money(p.sale_price_vnd),
    cost = money(p.cost_price_vnd);
  if (
    unitPrice === null ||
    unitPrice === 0 ||
    cost === null ||
    unitPrice < cost ||
    !Number.isSafeInteger(unitPrice * quantity) ||
    !Number.isSafeInteger(p.version) ||
    p.version < 1 ||
    !p.display_name ||
    p.display_name.length > 1000 ||
    p.availability !== 'AVAILABLE' ||
    p.stock_freshness !== 'FRESH' ||
    p.stock_quantity === null ||
    p.stock_quantity - heldQuantity < quantity
  )
    throw new CheckoutError('PRODUCT_UNAVAILABLE');
  const binding = {
    supplierId: p.supplier_id,
    sourceId: p.source_id,
    offerId: p.supplier_offer_id,
    externalProductId: p.supplier_product_id,
    costPriceVnd: cost,
    productType: p.product_type,
    purchaseRequirements: p.purchase_requirements,
    metadata: p.offer_metadata,
  };
  const fingerprint = digest(JSON.stringify([p.id, p.display_name, p.version, unitPrice, binding]));
  return {
    productId: p.id,
    title: p.display_name,
    version: p.version,
    quantity,
    unitPriceVnd: unitPrice,
    totalVnd: unitPrice * quantity,
    fingerprint,
    binding,
    deliveryMetadata: {
      description: p.display_description ?? undefined,
      instructions: p.usage_instructions ?? undefined,
      warranty: p.warranty_policy ?? undefined,
    },
  };
}
export type IntentRow = {
  id: string;
  customer_id: string;
  payload_hash: string;
  store_product_id: string;
  product_title_snapshot: string;
  product_version_snapshot: number;
  quantity: number;
  unit_price_vnd: string | number;
  total_vnd: string | number;
  discount_snapshot: CheckoutDiscountSnapshot | null;
  created_at: Date | string;
  quote_expires_at: Date | string;
};
export function intentDto(row: IntentRow, stockReserved: boolean) {
  return {
    id: row.id,
    owner: 'API_V2',
    state: 'AWAITING_PAYMENT_ACTIVATION',
    product: {
      id: row.store_product_id,
      title: row.product_title_snapshot,
      version: row.product_version_snapshot,
    },
    quantity: row.quantity,
    unitPriceVnd: money(row.unit_price_vnd),
    totalVnd: money(row.total_vnd),
    ...(row.discount_snapshot ? {
      subtotalVnd: row.discount_snapshot.subtotalVnd,
      discountVnd: row.discount_snapshot.discountVnd,
      appliedCode: discountView(row.discount_snapshot),
    } : {}),
    currency: 'VND',
    payment: { enabled: false, reason: 'PAYMENT_UNAVAILABLE' },
    stockReserved,
    createdAt: timestamp(row.created_at),
    quoteExpiresAt: timestamp(row.quote_expires_at),
  };
}
