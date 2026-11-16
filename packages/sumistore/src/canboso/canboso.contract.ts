import { createHash } from 'node:crypto';
import { z } from 'zod';
import { CanbosoError } from './canboso.errors.js';
import type {
  CanbosoPurchaseContract,
  CanbosoPurchaseOutcome,
  CanbosoPurchaseRequest,
  CanbosoProductType,
  CanbosoPurchaseRequirements,
} from './canboso.types.js';
import {
  canbosoDecimalSchema,
  canbosoCurrencySchema,
  canbosoStatus,
  parseCanboso,
} from './canboso.schema.js';
import { CANBOSO_KNOWN_PRODUCT_TYPES } from './canboso.types.js';

const key = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._~-]+$/);
const purchaseRequest = z
  .object({
    key: z.string().min(1).max(512),
    product_id: z.string().min(1).max(200),
    quantity: z.number().int().min(1).max(100).optional(),
    customer_email: z.string().email().max(320).optional(),
    customer_accounts: z.array(z.string().min(1).max(500)).max(100).optional(),
    slot_months: z.number().int().min(1).max(120).optional(),
  })
  .strict();
export const canbosoPurchaseResponseSchema = z.object({
  success: z.literal(true),
  lang: z.string().max(16),
  order: z.object({
    orderCode: z.string().max(200),
    status: z.string().max(100),
    productId: z.string().max(200).optional(),
    productName: z.string().max(1000),
    productType: z.string().min(1).max(100),
    quantity: z.number().int().positive().safe(),
    bonusQuantity: z.number().int().nonnegative().safe(),
    finalQuantity: z.number().int().positive().safe(),
    slotMonths: z.number().int().positive().optional(),
    customerEmail: z.string().email().max(320).optional(),
    fulfillmentStatus: z.string().max(100).optional(),
    autoCompleted: z.boolean().optional(),
  }),
  payment: z.object({
    amount: canbosoDecimalSchema,
    currency: canbosoCurrencySchema,
    amountText: z.string().max(200),
    originalAmount: canbosoDecimalSchema,
    originalAmountText: z.string().max(200),
    discountPercent: z.number().min(0).max(100),
    discountAmount: canbosoDecimalSchema,
    discountAmountText: z.string().max(200),
    balance: canbosoDecimalSchema,
    balanceText: z.string().max(200),
  }),
  delivery: z
    .object({
      accounts: z
        .array(
          z.object({
            user: z.string().max(1000).optional(),
            password: z.string().max(1000).optional(),
            verifyEmail: z.string().max(1000).nullish(),
            expiryText: z.string().max(1000).nullish(),
            otherInfo: z.string().max(10000).nullish(),
          }),
        )
        .max(1000)
        .optional(),
    })
    .optional(),
});
export type CanBoSoRawPurchaseResponse = z.infer<typeof canbosoPurchaseResponseSchema>;

export function buildCanbosoPurchaseContract(
  idempotencyKey: string,
  payload: CanbosoPurchaseRequest,
  product?: { productType: CanbosoProductType; requirements?: CanbosoPurchaseRequirements },
): CanbosoPurchaseContract {
  const parsedKey = key.safeParse(idempotencyKey);
  if (!parsedKey.success)
    throw new CanbosoError('INVALID_INPUT', 'canboso_idempotency_key_invalid');
  const parsed = purchaseRequest.safeParse(payload);
  if (!parsed.success) throw new CanbosoError('INVALID_INPUT', 'canboso_purchase_payload_invalid');
  if (product && !CANBOSO_KNOWN_PRODUCT_TYPES.some((type) => type === product.productType))
    throw new CanbosoError('NOT_SUPPORTED', 'canboso_product_type_unsupported');
  if (
    parsed.data.customer_accounts &&
    (parsed.data.quantity ?? 1) !== parsed.data.customer_accounts.length
  )
    throw new CanbosoError('INVALID_INPUT', 'canboso_customer_accounts_quantity_mismatch');
  const business = payload.product_id === 'slot_chatgpt_business';
  const slot = business || product?.productType === 'slot';
  const quantity = payload.quantity ?? 1;
  if (slot && (!payload.customer_email || quantity !== 1 || payload.customer_accounts))
    throw new CanbosoError('INVALID_INPUT');
  if (
    business &&
    (!payload.slot_months || !product?.requirements?.allowedMonths?.includes(payload.slot_months))
  )
    throw new CanbosoError('INVALID_INPUT', 'canboso_slot_months_unverified');
  if (!business && payload.slot_months !== undefined) throw new CanbosoError('INVALID_INPUT');
  if (
    product?.requirements?.quantityFixed !== undefined &&
    quantity !== product.requirements.quantityFixed
  )
    throw new CanbosoError('INVALID_INPUT');
  if (product?.productType === 'upgrade_account' || product?.requirements?.customerAccounts) {
    if (!payload.customer_accounts && !(quantity === 1 && payload.customer_email))
      throw new CanbosoError('INVALID_INPUT');
    if (quantity > 1 && !payload.customer_accounts)
      throw new CanbosoError('INVALID_INPUT', 'canboso_customer_accounts_required');
  }
  if (product?.requirements?.customerEmail && !payload.customer_email)
    throw new CanbosoError('INVALID_INPUT');
  if (
    payload.customer_accounts &&
    (new Set(payload.customer_accounts).size !== payload.customer_accounts.length ||
      payload.customer_accounts.some((x) => x !== x.trim() || !x.trim()))
  )
    throw new CanbosoError('INVALID_INPUT');
  const source = parsed.data;
  return {
    idempotencyKey: parsedKey.data,
    payload: {
      key: source.key,
      product_id: source.product_id,
      ...(source.quantity === undefined ? {} : { quantity: source.quantity }),
      ...(source.customer_email === undefined ? {} : { customer_email: source.customer_email }),
      ...(source.customer_accounts === undefined
        ? {}
        : { customer_accounts: source.customer_accounts }),
      ...(source.slot_months === undefined ? {} : { slot_months: source.slot_months }),
    },
  };
}

export function purchaseRequestFingerprint(contract: CanbosoPurchaseContract): string {
  // Credential rotation is not a new business purchase. Dynamic inputs are included; plaintext is never stored.
  const { key: _credential, ...operation } = contract.payload;
  return createHash('sha256').update(JSON.stringify(operation)).digest('hex');
}

/** Parses a mocked/documented response while intentionally discarding delivery secrets. */
export function normalizeCanbosoPurchaseResponse(value: unknown): CanbosoPurchaseOutcome {
  const data = parseCanboso(canbosoPurchaseResponseSchema, value);
  if (data.order.finalQuantity !== data.order.quantity + data.order.bonusQuantity)
    throw new CanbosoError('INVALID_RESPONSE', 'canboso_purchase_response_invalid');
  const knownType = CANBOSO_KNOWN_PRODUCT_TYPES.find((type) => type === data.order.productType);
  return {
    supplierOrderId: data.order.orderCode,
    status: canbosoStatus(data.order.status),
    productId: data.order.productId ?? null,
    productType: knownType ?? null,
    rawProductType: data.order.productType,
    purchaseSupported: !!knownType,
    supplierPurchaseAccepted: true,
    quantity: data.order.quantity,
    bonusQuantity: data.order.bonusQuantity,
    finalQuantity: data.order.finalQuantity,
    paymentCurrency: data.payment.currency,
    paymentAmount: data.payment.amount,
    payment: {
      amount: data.payment.amount,
      currency: data.payment.currency,
      originalAmount: data.payment.originalAmount,
      discountAmount: data.payment.discountAmount,
      discountPercent: data.payment.discountPercent,
      balance: data.payment.balance,
    },
    ...(data.order.slotMonths === undefined ? {} : { slotMonths: data.order.slotMonths }),
    fulfillmentStatus: data.order.fulfillmentStatus ?? null,
    autoCompleted: data.order.autoCompleted ?? null,
    deliveryPresent: Boolean(data.delivery?.accounts?.length),
    deliverableHandoff:
      data.order.status === 'completed' && !!data.delivery?.accounts?.length
        ? {
            source: 'purchase_response',
            credentialCount: data.delivery.accounts.length,
            requiresEncryption: true,
          }
        : null,
    delivery: null,
    customerDeliveryCompleted: false,
  };
}

export function assertNoCanbosoPurchaseTransport(): never {
  throw new CanbosoError('NOT_SUPPORTED', 'canboso_live_purchase_disabled_in_p02');
}

/** Pure classification for test fixtures/P03; never dispatches or retries a purchase. */
export function classifyCanbosoPurchaseFailure(status: number | null): {
  outcome: 'unknown' | 'rejected';
  code: string;
  retryPurchase: false;
} {
  if (status === 400)
    return { outcome: 'rejected', code: 'INVALID_INPUT_OR_BALANCE', retryPurchase: false };
  if (status === 401 || status === 403)
    return { outcome: 'rejected', code: 'AUTH_FAILED', retryPurchase: false };
  if (status === 404)
    return { outcome: 'rejected', code: 'PRODUCT_NOT_FOUND', retryPurchase: false };
  if (status === 409)
    return { outcome: 'unknown', code: 'RECONCILIATION_REQUIRED', retryPurchase: false };
  if (status === 429) return { outcome: 'unknown', code: 'RATE_LIMITED', retryPurchase: false };
  return {
    outcome: 'unknown',
    code: status === 503 ? 'PROTECTION_UNAVAILABLE' : 'TIMEOUT_UNKNOWN',
    retryPurchase: false,
  };
}
