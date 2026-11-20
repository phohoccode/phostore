import { createHash } from 'node:crypto';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { money, timestamp } from '../catalog/catalog-read.model.js';
import { CheckoutError } from '../../common/filters/http-errors.js';

export const quoteInput = z
  .object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(100) })
  .strict();
export const createInput = z
  .object({
    quoteToken: z.string().min(40).max(8192),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{20,128}$/),
  })
  .strict();
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException();
  return result.data;
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export async function customerId(db: ReadExecutor, subject: string) {
  const row = (
    await db.query<{ customer_id: string }>(
      `SELECT customer_id FROM customer_identities
    WHERE provider='SUPABASE' AND provider_subject=$1 AND verified_at IS NOT NULL`,
      [subject],
    )
  ).rows[0];
  if (!row) throw new UnauthorizedException();
  return row.customer_id;
}
export type CheckoutProduct = {
  id: string;
  display_name: string;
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
export function productSnapshot(p: CheckoutProduct, quantity: number) {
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
    p.stock_quantity < quantity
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
  created_at: Date | string;
  quote_expires_at: Date | string;
};
export function intentDto(row: IntentRow) {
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
    currency: 'VND',
    payment: { enabled: false, reason: 'PAYMENT_UNAVAILABLE' },
    stockReserved: false,
    createdAt: timestamp(row.created_at),
    quoteExpiresAt: timestamp(row.quote_expires_at),
  };
}
