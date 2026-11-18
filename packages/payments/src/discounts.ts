import { z } from 'zod';
import type { Pool, PoolClient } from 'pg';
import { PaymentError } from './payment-shared.js';

export const discountCodeSchema = z
  .string()
  .max(64)
  .refine((v) => [...v].every((ch) => ch.charCodeAt(0) <= 127))
  .transform((v) => v.trim().toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_-]{2,31}$/));
const money = z.number().int().safe().positive();
export const discountInputSchema = z
  .object({
    code: discountCodeSchema,
    discountType: z.enum(['PERCENT', 'FIXED_VND']),
    discountValue: money,
    maxDiscountVnd: money.nullable().default(null),
    minOrderVnd: z.number().int().safe().nonnegative().default(0),
    startsAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }).nullable().default(null),
    isActive: z.boolean().default(false),
    visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PRIVATE'),
    scope: z.enum(['ALL', 'PRODUCTS', 'CATEGORIES']).default('ALL'),
    scopeIds: z.array(z.string().uuid()).max(100).default([]),
    totalUsageLimit: z.number().int().positive().max(2147483647).nullable().default(null),
    perCustomerLimit: z.number().int().positive().max(2147483647).nullable().default(null),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      (v.discountType === 'PERCENT' && v.discountValue > 100) ||
      (v.discountType === 'FIXED_VND' && v.maxDiscountVnd !== null) ||
      (v.expiresAt !== null && Date.parse(v.expiresAt) <= Date.parse(v.startsAt)) ||
      (v.scope === 'ALL' ? v.scopeIds.length !== 0 : v.scopeIds.length === 0) ||
      new Set(v.scopeIds.map((id) => id.toLowerCase())).size !== v.scopeIds.length
    )
      ctx.addIssue({ code: 'custom', message: 'INVALID_DISCOUNT_RULE' });
  });
export type DiscountInput = z.infer<typeof discountInputSchema>;
export type DiscountSnapshot = {
  codeId: string;
  code: string;
  type: 'PERCENT' | 'FIXED_VND';
  value: number;
  revision: number;
  subtotalVnd: number;
  discountVnd: number;
  totalVnd: number;
};

export function normalizeDiscountCode(value: string): string {
  // Reject non-ASCII before case conversion (Unicode case folding can produce ASCII).
  if ([...value].some((ch) => ch.charCodeAt(0) > 127))
    throw new PaymentError('DISCOUNT_INVALID', 422);
  const parsed = discountCodeSchema.safeParse(value);
  if (!parsed.success) throw new PaymentError('DISCOUNT_INVALID', 422);
  return parsed.data;
}

export function discountMinimumFromEnv(value: string | undefined): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const amount = Number(text);
  if (!/^[0-9]+$/.test(text) || !Number.isSafeInteger(amount) || amount < 1)
    throw new PaymentError('DISCOUNTS_UNAVAILABLE', 503);
  return amount;
}

export function calculateDiscount(
  rule: Pick<DiscountInput, 'discountType' | 'discountValue' | 'maxDiscountVnd' | 'minOrderVnd'>,
  subtotal: number,
  minimum: number,
  cost: number,
  marginBps: number,
) {
  if (
    ![
      subtotal,
      minimum,
      cost,
      marginBps,
      rule.discountValue,
      rule.minOrderVnd,
      rule.maxDiscountVnd ?? 1,
    ].every(Number.isSafeInteger) ||
    subtotal <= 0 ||
    minimum <= 0 ||
    cost < 0 ||
    marginBps < 0 ||
    marginBps > 10000 ||
    rule.discountValue <= 0 ||
    rule.minOrderVnd < 0 ||
    (rule.maxDiscountVnd !== null && rule.maxDiscountVnd <= 0) ||
    (rule.discountType === 'PERCENT' && rule.discountValue > 100)
  )
    throw new PaymentError('DISCOUNT_INVALID');
  if (subtotal < rule.minOrderVnd) throw new PaymentError('DISCOUNT_MIN_ORDER');
  const sub = BigInt(subtotal);
  let discount =
    rule.discountType === 'PERCENT'
      ? (sub * BigInt(rule.discountValue)) / 100n
      : BigInt(rule.discountValue);
  if (rule.maxDiscountVnd !== null && discount > BigInt(rule.maxDiscountVnd))
    discount = BigInt(rule.maxDiscountVnd);
  if (discount > sub) discount = sub;
  const total = sub - discount;
  if (total < BigInt(minimum)) throw new PaymentError('DISCOUNT_PAYMENT_MINIMUM');
  if (discount <= 0n || (total - BigInt(cost)) * 10000n < total * BigInt(marginBps))
    throw new PaymentError('DISCOUNT_NOT_APPLICABLE');
  return { subtotalVnd: subtotal, discountVnd: Number(discount), totalVnd: Number(total) };
}

export async function checkDiscount(
  c: Pick<Pool, 'query'>,
  input: {
    code: string;
    customerId: string;
    productId: string;
    subtotal: number;
    cost: number;
    minMarginBps: number;
    now: Date;
    reserve?: boolean;
    ownOrderId?: string | null;
  },
): Promise<DiscountSnapshot> {
  const code = normalizeDiscountCode(input.code);
  const row = (
    await c.query(
      `SELECT * FROM discount_codes WHERE code=$1${input.reserve ? ' FOR UPDATE' : ''}`,
      [code],
    )
  ).rows[0];
  if (
    !row ||
    !row.is_active ||
    new Date(row.starts_at) > input.now ||
    (row.expires_at && new Date(row.expires_at) <= input.now)
  )
    throw new PaymentError('DISCOUNT_UNAVAILABLE');
  const product = (
    await c.query(
      'SELECT s.margin_floor_bps,p.category_id FROM store_products s LEFT JOIN supplier_products p ON p.id=s.supplier_product_id WHERE s.id=$1',
      [input.productId],
    )
  ).rows[0];
  if (!product) throw new PaymentError('DISCOUNT_NOT_APPLICABLE');
  if (row.scope !== 'ALL') {
    const scope = await c.query(
      "SELECT 1 FROM discount_code_scopes WHERE code_id=$1 AND (($2='PRODUCTS' AND product_id=$3) OR ($2='CATEGORIES' AND category_id=$4))",
      [row.id, row.scope, input.productId, product.category_id],
    );
    if (!scope.rowCount) throw new PaymentError('DISCOUNT_NOT_APPLICABLE');
  }
  if (input.reserve) await releaseCanceledDiscounts(c, input.now, row.id);
  const usage = (
    await c.query(
      `SELECT count(*)::int AS total,count(*) FILTER(WHERE customer_id=$2)::int AS customer FROM discount_reservations r WHERE code_id=$1 AND state IN ('RESERVED','REDEEMED') AND NOT(state='RESERVED' AND customer_id=$2 AND order_id=COALESCE($3::uuid,'00000000-0000-0000-0000-000000000000'::uuid))`,
      [row.id, input.customerId, input.reserve ? null : (input.ownOrderId ?? null)],
    )
  ).rows[0]!;
  if (
    (row.total_usage_limit !== null && usage.total >= row.total_usage_limit) ||
    (row.per_customer_limit !== null && usage.customer >= row.per_customer_limit)
  )
    throw new PaymentError('DISCOUNT_LIMIT_REACHED');
  let minimumPaymentVnd = discountMinimumFromEnv(process.env.DISCOUNT_MINIMUM_PAYMENT_VND);
  if (minimumPaymentVnd === undefined) {
    const policy = (await c.query("SELECT value FROM settings WHERE key='discount_payment_policy'"))
      .rows[0]?.value;
    minimumPaymentVnd = policy?.minimumPaymentVnd;
  }
  if (
    !Number.isSafeInteger(minimumPaymentVnd) ||
    minimumPaymentVnd === undefined ||
    minimumPaymentVnd < 1
  )
    throw new PaymentError('DISCOUNTS_UNAVAILABLE', 503);
  const amounts = calculateDiscount(
    {
      discountType: row.discount_type,
      discountValue: Number(row.discount_value),
      maxDiscountVnd: row.max_discount_vnd === null ? null : Number(row.max_discount_vnd),
      minOrderVnd: Number(row.min_order_vnd),
    },
    input.subtotal,
    minimumPaymentVnd,
    input.cost,
    Math.max(Number(product.margin_floor_bps), input.minMarginBps),
  );
  return {
    codeId: row.id,
    code: row.code,
    type: row.discount_type,
    value: Number(row.discount_value),
    revision: row.revision,
    ...amounts,
  };
}

export async function releaseCanceledDiscounts(c: Pick<Pool, 'query'>, now: Date, codeId?: string) {
  // Lock the payment decision before releasing: an on-time receipt may win cancellation.
  await c.query(
    `WITH terminal AS (SELECT o.id FROM orders o JOIN payment_intents i ON i.order_id=o.id JOIN discount_reservations r ON r.order_id=o.id WHERE r.state='RESERVED' AND ($2::uuid IS NULL OR r.code_id=$2) AND o.payment_expires_at<=$1 AND i.superseded_by IS NULL AND i.status='CANCELED' FOR UPDATE OF o,i SKIP LOCKED) UPDATE discount_reservations r SET state='RELEASED',updated_at=now() FROM terminal t WHERE t.id=r.order_id AND r.state='RESERVED'`,
    [now, codeId ?? null],
  );
}

export async function rateLimitDiscount(pool: Pool, customerId: string, now: Date) {
  const bucket = new Date(Math.floor(now.getTime() / 60000) * 60000);
  const r = await pool.query(
    `INSERT INTO discount_rate_limits(customer_id,bucket_start,request_count) VALUES($1,$2,1) ON CONFLICT(customer_id,bucket_start) DO UPDATE SET request_count=LEAST(discount_rate_limits.request_count+1,21) RETURNING request_count`,
    [customerId, bucket],
  );
  if (r.rows[0]!.request_count === 1)
    await pool.query(
      "DELETE FROM discount_rate_limits WHERE bucket_start<$1::timestamptz-interval '2 minutes'",
      [bucket],
    );
  if (r.rows[0]!.request_count > 20) throw new PaymentError('DISCOUNT_RATE_LIMITED', 429);
}

export async function reserveDiscount(
  c: PoolClient,
  snapshot: DiscountSnapshot,
  orderId: string,
  customerId: string,
) {
  await c.query(
    'INSERT INTO discount_reservations(order_id,code_id,customer_id) VALUES($1,$2,$3)',
    [orderId, snapshot.codeId, customerId],
  );
}
