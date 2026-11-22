import type { ReadExecutor } from '../../common/database/database.service.js';
import type { ApiV2Config } from '../../common/config/config.js';
import { CheckoutError } from '../../common/filters/http-errors.js';
import type { productSnapshot } from './checkout.model.js';

export const normalizedDiscountCode = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

export type CheckoutDiscountSnapshot = {
  codeId: string;
  code: string;
  type: 'PERCENT' | 'FIXED_VND';
  value: number;
  revision: number;
  subtotalVnd: number;
  discountVnd: number;
  totalVnd: number;
};

export function normalizeDiscountCode(code: string) {
  if ([...code].some((character) => character.charCodeAt(0) > 127))
    throw new CheckoutError('DISCOUNT_INVALID');
  const normalized = code.trim().toUpperCase();
  if (!normalizedDiscountCode.test(normalized)) throw new CheckoutError('DISCOUNT_INVALID');
  return normalized;
}

export async function evaluateDiscount(
  db: ReadExecutor,
  config: ApiV2Config,
  code: string,
  customerId: string,
  product: ReturnType<typeof productSnapshot>,
  lock = false,
): Promise<CheckoutDiscountSnapshot> {
  const rule = (await db.query<{
    id: string;
    code: string;
    discount_type: CheckoutDiscountSnapshot['type'];
    discount_value: string;
    max_discount_vnd: string | null;
    min_order_vnd: string;
    revision: number;
    total_usage_limit: number | null;
    per_customer_limit: number | null;
    scope: 'ALL' | 'PRODUCTS' | 'CATEGORIES';
  }>(
    `SELECT id,code,discount_type,discount_value,max_discount_vnd,min_order_vnd,
            revision,total_usage_limit,per_customer_limit,scope
     FROM discount_codes WHERE code=$1 AND is_active AND starts_at<=clock_timestamp()
       AND (expires_at IS NULL OR expires_at>clock_timestamp())${lock ? ' FOR UPDATE' : ''}`,
    [normalizeDiscountCode(code)],
  )).rows[0];
  if (!rule) throw new CheckoutError('DISCOUNT_UNAVAILABLE');
  const terms = (await db.query<{ margin_floor_bps: number; in_scope: boolean }>(
    `SELECT s.margin_floor_bps, ($2='ALL' OR EXISTS(
       SELECT 1 FROM discount_code_scopes scope WHERE scope.code_id=$3 AND (
         ($2='PRODUCTS' AND scope.product_id=s.id) OR
         ($2='CATEGORIES' AND scope.category_id=p.category_id)
       )
     )) AS in_scope
     FROM store_products s LEFT JOIN supplier_products p ON p.id=s.supplier_product_id
     WHERE s.id=$1`,
    [product.productId, rule.scope, rule.id],
  )).rows[0];
  if (!terms?.in_scope) throw new CheckoutError('DISCOUNT_NOT_APPLICABLE');
  const usage = (await db.query<{ total: string; customer: string }>(
    `SELECT count(*) AS total,count(*) FILTER(WHERE customer_id=$2) AS customer
     FROM (
       SELECT customer_id FROM discount_reservations
       WHERE code_id=$1 AND state IN ('RESERVED','REDEEMED')
       UNION ALL
       SELECT customer_id FROM api_v2_checkout_discount_reservations
       WHERE code_id=$1 AND state IN ('RESERVED','REDEEMED')
     ) active`,
    [rule.id, customerId],
  )).rows[0]!;
  if ((rule.total_usage_limit !== null && Number(usage.total) >= rule.total_usage_limit) ||
      (rule.per_customer_limit !== null && Number(usage.customer) >= rule.per_customer_limit))
    throw new CheckoutError('DISCOUNT_LIMIT_REACHED');
  const minimum = config.DISCOUNT_MINIMUM_PAYMENT_VND ??
    (await db.query<{ value: { minimumPaymentVnd?: number } }>(
      `SELECT value FROM settings WHERE key='discount_payment_policy'`,
    )).rows[0]?.value?.minimumPaymentVnd;
  if (minimum === undefined || !Number.isSafeInteger(minimum) || minimum < 1)
    throw new CheckoutError('DISCOUNTS_UNAVAILABLE');
  const subtotal = BigInt(product.totalVnd);
  if (subtotal < BigInt(rule.min_order_vnd)) throw new CheckoutError('DISCOUNT_MIN_ORDER');
  const value = BigInt(rule.discount_value);
  let applied = rule.discount_type === 'PERCENT' ? subtotal * value / 100n : value;
  const cap = BigInt(rule.max_discount_vnd ?? subtotal);
  if (applied > cap) applied = cap;
  if (applied > subtotal) applied = subtotal;
  const total = subtotal - applied;
  if (total < BigInt(minimum)) throw new CheckoutError('DISCOUNT_PAYMENT_MINIMUM');
  const cost = BigInt(product.binding.costPriceVnd) * BigInt(product.quantity);
  const margin = BigInt(Math.max(terms.margin_floor_bps, config.API_V2_CATALOG_MIN_MARGIN_BPS));
  if (applied <= 0n || (total - cost) * 10000n < total * margin)
    throw new CheckoutError('DISCOUNT_NOT_APPLICABLE');
  return {
    codeId: rule.id,
    code: rule.code,
    type: rule.discount_type,
    value: Number(value),
    revision: rule.revision,
    subtotalVnd: product.totalVnd,
    discountVnd: Number(applied),
    totalVnd: Number(total),
  };
}

export function discountView(snapshot: CheckoutDiscountSnapshot | null) {
  if (!snapshot) return null;
  return {
    code: snapshot.code,
    type: snapshot.type,
    value: snapshot.value,
    subtotalVnd: snapshot.subtotalVnd,
    discountVnd: snapshot.discountVnd,
    totalVnd: snapshot.totalVnd,
  };
}
