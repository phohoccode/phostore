import { z } from 'zod';

const count = z.number().int().nonnegative().safe();
const scalarMoney = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const lehaiProductIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);

export const lehaiIdempotencyKeySchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

export const lehaiOrderCodeSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

export const LEHAI_API_ERROR_CODES = [
  'INVALID_API_KEY',
  'API_KEY_SCOPE_DENIED',
  'TELEGRAM_OWNER_REQUIRED',
  'CHANNEL_MEMBERSHIP_REQUIRED',
  'PRODUCT_NOT_FOUND',
  'PRODUCT_NOT_CHATGPT_BUSINESS',
  'CUSTOMER_EMAIL_REQUIRED',
  'INVALID_EMAILS',
  'ORDER_NOT_FOUND',
  'INVALID_REQUEST',
  'IDEMPOTENCY_KEY_REQUIRED',
  'INVALID_IDEMPOTENCY_KEY',
  'INVALID_QUANTITY',
  'INSUFFICIENT_BALANCE',
  'INVENTORY_NOT_ENOUGH',
  'PURCHASE_IN_PROGRESS',
  'IDEMPOTENCY_CONFLICT',
  'WALLET_FROZEN',
  'RATE_LIMIT_EXCEEDED',
  'DELIVERY_REQUIRES_REVIEW',
  'PURCHASE_FAILED',
  'PURCHASE_TEMPORARILY_UNAVAILABLE',
] as const;

export type LehaiApiErrorCode = (typeof LEHAI_API_ERROR_CODES)[number];

export const lehaiBuyerStatsSchema = z.object({
  available: count,
});

export const lehaiBuyerProductSchema = z.object({
  _id: lehaiProductIdSchema,
  product_name: z.string().min(1).max(2000),
  product_name_raw: z.string().max(2000).optional(),
  icon: z.string().max(500).optional(),
  pricing: count,
  description: z.string().max(50000).optional().default(''),
  description_raw: z.string().max(50000).optional(),
  walletCurrency: z.string().min(1).max(16),
  walletPricing: scalarMoney,
  walletPricingText: z.string().max(200).optional(),
  usdPricing: scalarMoney.nullish(),
  isSlotProduct: z.boolean().default(false),
  slotDurations: z.array(z.unknown()).max(64).default([]),
  requiresCustomerEmail: z.boolean().default(false),
  purchaseType: z.enum(['instant', 'chatgpt_business']).default('instant'),
  purchaseEndpoint: z.string().max(256).default('/api/telegram-buyer/purchase'),
  requiresCustomerEmails: z.boolean().default(false),
  asynchronousDelivery: z.boolean().default(false),
  requiresSlotMonths: z.boolean().default(false),
  quantityFixed: count.positive().nullish(),
  slotPricingMode: z.string().max(100).nullish(),
  promotions: z.array(z.record(z.string(), z.unknown())).max(64).default([]),
  stats: lehaiBuyerStatsSchema,
});

export const lehaiBuyerProductsResponseSchema = z.object({
  success: z.literal(true),
  lang: z.string().max(16),
  walletCurrency: z.string().min(1).max(16),
  products: z.array(lehaiBuyerProductSchema).max(2000),
});

export const lehaiBuyerBalanceResponseSchema = z.object({
  success: z.literal(true),
  lang: z.string().max(16),
  walletCurrency: z.string().min(1).max(16),
  balance: scalarMoney,
  balanceText: z.string().max(200),
  walletStatus: z.string().min(1).max(64),
  updatedAt: z.string().max(100).nullable(),
});

export const lehaiDeliveredAccountSchema = z.object({
  productItemId: z.string().max(200).nullish(),
  user: z.string().min(1).max(100000),
  password: z.string().max(100000).nullish(),
  verifyEmail: z.string().max(1000).nullish(),
  deliveredAt: z.string().min(1).max(100),
});

export const lehaiBuyerPurchaseResponseSchema = z.object({
  success: z.literal(true),
  lang: z.string().max(16),
  walletCurrency: z.string().min(1).max(16),
  orderCode: lehaiOrderCodeSchema,
  productType: z.string().min(1).max(128),
  quantity: count.positive(),
  bonusQuantity: count,
  finalQuantity: count.positive(),
  originalAmount: scalarMoney,
  discountPercent: z.number().int().min(0).max(100),
  discountAmount: scalarMoney,
  amount: scalarMoney,
  amountText: z.string().max(200),
  balance: scalarMoney,
  balanceText: z.string().max(200),
  deliveredAccounts: z.array(lehaiDeliveredAccountSchema).max(1000),
});

export const lehaiChatGptBusinessInvitationSchema = z.object({
  email: z.string().min(3).max(254),
  status: z.enum(['pending', 'invited', 'manual_review', 'failed']),
});

export const lehaiChatGptBusinessOrderResponseSchema = z.object({
  success: z.literal(true),
  orderCode: lehaiOrderCodeSchema,
  productType: z.string().min(1).max(128),
  quantity: count.positive(),
  emails: z.array(z.string().min(3).max(254)).min(1).max(1000),
  status: z.enum(['processing', 'completed', 'manual_review', 'refunded', 'failed']),
  terminal: z.boolean(),
  message: z.string().max(4000),
  walletCurrency: z.string().min(1).max(16),
  amount: scalarMoney,
  amountText: z.string().max(200),
  balance: scalarMoney,
  balanceText: z.string().max(200),
  statusUrl: z.string().min(1).max(512),
  createdAt: z.string().min(1).max(100),
  updatedAt: z.string().min(1).max(100),
  invitations: z.array(lehaiChatGptBusinessInvitationSchema).max(1000),
});

export const lehaiErrorEnvelopeSchema = z.object({
  detail: z.unknown().optional(),
  errorCode: z.string().min(1).max(120),
  errors: z.array(z.record(z.string(), z.unknown())).nullish(),
});

/** Remove Telegram custom emoji tags (`<tg-emoji ...>...</tg-emoji>`) from vendor titles/descriptions. */
export function stripTgEmojiMarkup(value: string): string {
  return value
    .replace(/<tg-emoji\b[^>]*>([\s\S]*?)<\/tg-emoji>/gi, '$1')
    .replace(/<\/?tg-emoji\b[^>]*>/gi, '')
    .trim();
}

export type LehaiBuyerProduct = z.infer<typeof lehaiBuyerProductSchema>;
export type LehaiBuyerProductsResponse = z.infer<typeof lehaiBuyerProductsResponseSchema>;
export type LehaiBuyerBalanceResponse = z.infer<typeof lehaiBuyerBalanceResponseSchema>;
export type LehaiDeliveredAccount = z.infer<typeof lehaiDeliveredAccountSchema>;
export type LehaiBuyerPurchaseResponse = z.infer<typeof lehaiBuyerPurchaseResponseSchema>;
export type LehaiChatGptBusinessOrderResponse = z.infer<
  typeof lehaiChatGptBusinessOrderResponseSchema
>;
