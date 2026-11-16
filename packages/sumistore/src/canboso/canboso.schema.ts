import { z } from 'zod';
import { CanbosoError } from './canboso.errors.js';
import type {
  SupplierOfferSnapshot,
  SupplierWallet,
  SupplierOrderMetadata,
} from '../core/supplier.contracts.js';

/** Expands JSON decimal lexemes without floating point arithmetic; storage budget numeric(38,18). */
export function decimalAmount(input: string | number): string {
  if (
    typeof input === 'number' &&
    (!Number.isFinite(input) || input < 0 || input > Number.MAX_SAFE_INTEGER)
  )
    throw new CanbosoError('INVALID_RESPONSE');
  const match = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,2}))?$/.exec(String(input));
  if (!match) throw new CanbosoError('INVALID_RESPONSE');
  const integer = match[1]!,
    fraction = match[2] ?? '',
    exponent = Number(match[3] ?? 0);
  const digits = integer + fraction,
    point = integer.length + exponent;
  const expanded =
    point <= 0
      ? `0.${'0'.repeat(-point)}${digits}`
      : point >= digits.length
        ? digits + '0'.repeat(point - digits.length)
        : `${digits.slice(0, point)}.${digits.slice(point)}`;
  const [whole = '0', tail = ''] = expanded.split('.');
  const normalizedWhole = whole.replace(/^0+(?=\d)/, ''),
    normalizedTail = tail.replace(/0+$/, '');
  if (normalizedWhole.length > 20 || normalizedTail.length > 18)
    throw new CanbosoError('INVALID_RESPONSE');
  return normalizedTail ? `${normalizedWhole}.${normalizedTail}` : normalizedWhole;
}
const decimal = z.union([z.number(), z.string()]).transform(decimalAmount);
const currency = z.enum(['VND', 'USD']);
const integer = z.number().int().nonnegative().safe();
const date = z.string().datetime({ offset: true }).nullable();
const requirements = z.object({
  customerEmail: z.boolean().optional(),
  customerAccounts: z.boolean().optional(),
  slotMonths: z.boolean().optional(),
  quantityFixed: integer.positive().optional(),
  allowedMonths: z.array(integer.positive()).max(32).optional(),
});
export const canbosoProductsSchema = z.object({
  success: z.literal(true),
  walletCurrency: currency.optional(),
  products: z
    .array(
      z.object({
        productId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
        name: z.string().min(1).max(1000),
        description: z.string().max(100000).optional(),
        image: z.string().max(4096).optional(),
        emoji: z.string().max(100).optional(),
        productType: z.enum(['account', 'slot', 'upgrade_account']),
        price: z.object({ amount: decimal, currency, text: z.string().max(200) }),
        availability: z
          .object({ available: integer.max(2147483647).nullish(), sold: integer.optional() })
          .optional(),
        promotions: z
          .array(
            z.object({
              type: z.string().max(100).optional(),
              minQty: integer.optional(),
              percent: z.number().min(0).max(100).optional(),
              bonusQty: integer.optional(),
            }),
          )
          .max(100),
        purchaseRequirements: requirements.optional(),
      }),
    )
    .max(2000),
});
const walletSchema = z.object({
  success: z.literal(true),
  walletCurrency: currency,
  balance: decimal,
  updatedAt: date.optional(),
});
const historySchema = z.object({
  success: z.literal(true),
  orders: z
    .array(
      z.object({
        orderCode: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,200}$/)
          .nullable(),
        productName: z.string().max(1000).nullable(),
        status: z.string().max(100).nullable(),
        quantity: integer.nullable(),
        payment: z.object({ amountVnd: decimal.nullable(), amountUsd: decimal.nullable() }),
        createdAt: date,
        paidAt: date,
        deliveredAt: date,
      }),
    )
    .max(10),
});
export function parseCanboso<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new CanbosoError('INVALID_RESPONSE');
  return result.data;
}
export function normalizeCanbosoProducts(value: unknown): SupplierOfferSnapshot[] {
  const p = parseCanboso(canbosoProductsSchema, value);
  if (new Set(p.products.map((x) => x.productId)).size !== p.products.length)
    throw new CanbosoError('INVALID_RESPONSE', 'canboso_duplicate_product_id');
  return p.products.map((x) => ({
    supplierId: 'canboso',
    externalId: x.productId,
    title: x.name,
    description: x.description ?? null,
    productType: x.productType,
    price: { amount: x.price.amount, currency: x.price.currency },
    stockCount: x.availability?.available ?? null,
    stockStatus:
      x.availability?.available == null
        ? 'UNKNOWN'
        : x.availability.available === 0
          ? 'OUT_OF_STOCK'
          : 'IN_STOCK',
    metadata: {
      ...(x.image ? { image: x.image } : {}),
      ...(x.emoji ? { emoji: x.emoji } : {}),
      ...(x.availability?.sold !== undefined ? { sold: x.availability.sold } : {}),
      promotions: x.promotions,
      ...(x.purchaseRequirements ? { purchaseRequirements: x.purchaseRequirements } : {}),
    },
  }));
}
export function normalizeCanbosoWallet(value: unknown): SupplierWallet {
  const p = parseCanboso(walletSchema, value);
  if (p.walletCurrency === 'VND' && p.balance.includes('.'))
    throw new CanbosoError('INVALID_RESPONSE');
  return {
    supplierId: 'canboso',
    money: { currency: p.walletCurrency, amount: p.balance },
    updatedAt: p.updatedAt ?? null,
  };
}
export function normalizeCanbosoHistory(value: unknown): SupplierOrderMetadata[] {
  return parseCanboso(historySchema, value).orders.map((x) => ({
    supplierId: 'canboso',
    supplierOrderId: x.orderCode,
    productName: x.productName,
    status: ['completed', 'paid', 'processing', 'failed'].includes(x.status ?? '')
      ? (x.status as SupplierOrderMetadata['status'])
      : 'unknown',
    quantity: x.quantity,
    amountVnd: x.payment.amountVnd,
    amountUsd: x.payment.amountUsd,
    createdAt: x.createdAt,
    paidAt: x.paidAt,
    deliveredAt: x.deliveredAt,
  }));
}

/** Node 22 JSON reviver retains exact monetary number lexemes before any conversion. */
export function parseCanbosoJson(text: string): unknown {
  const moneyFields = new Set([
    'amount',
    'balance',
    'amountVnd',
    'amountUsd',
    'balanceVnd',
    'balanceUsd',
  ]);
  return JSON.parse(text, ((key: string, value: unknown, context?: { source?: string }) => {
    if (typeof value === 'number' && moneyFields.has(key)) {
      if (!context?.source)
        throw new CanbosoError('INVALID_RESPONSE', 'canboso_exact_decimal_parser_required');
      return decimalAmount(context.source);
    }
    return value;
  }) as (key: string, value: unknown) => unknown);
}
