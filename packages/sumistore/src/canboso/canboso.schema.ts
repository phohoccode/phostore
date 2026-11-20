import { z } from 'zod';
import { CanbosoError } from './canboso.errors.js';
import { CANBOSO_KNOWN_PRODUCT_TYPES } from './canboso.types.js';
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
export const canbosoDecimalSchema = z.union([z.number(), z.string()]).transform(decimalAmount);
const decimal = canbosoDecimalSchema;
// OpenAPI gives currency a string type, not a closed enum. Never convert currencies.
export const canbosoCurrencySchema = z.string().min(1).max(16);
const currency = canbosoCurrencySchema;
const integer = z.number().int().nonnegative().safe();
const scalar = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const date = z.string().datetime({ offset: true }).nullable();
export const canbosoRequirementsSchema = z.object({
  customerEmail: z.boolean().optional(),
  customerAccounts: z.boolean().optional(),
  slotMonths: z.boolean().optional(),
  quantityFixed: integer.positive().optional(),
  allowedMonths: z.array(integer.positive()).max(32).optional(),
});
const requirements = canbosoRequirementsSchema;

const CANBOSO_CATEGORY_LABELS: Record<string, string> = {
  apigpt: 'API GPT',
  capcut: 'CapCut',
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  deepseek: 'DeepSeek',
  elevenlabs: 'ElevenLabs',
  gmail: 'Gmail',
  higgfield: 'Higgfield',
  hma_vpn: 'HMA VPN',
  kling: 'Kling',
  microsoft_office_365: 'Microsoft Office 365',
  minimax: 'MiniMax',
  muse_ai: 'Muse AI',
  nordvpn: 'NordVPN',
  openart: 'OpenArt',
  purevpn: 'PureVPN',
  qwen: 'Qwen',
  surfshark: 'Surfshark',
  windows: 'Windows',
  zoom: 'Zoom',
};

/** CanBoSo does not publish category fields; emoji is its stable product grouping field. */
export function canbosoCategoryFromEmoji(
  value: string | undefined,
): { id: string; name: string } | null {
  const slug = value
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  if (!slug) return null;
  const name =
    CANBOSO_CATEGORY_LABELS[slug] ??
    slug
      .split('_')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  return { id: `emoji:${slug}`, name };
}

export const canbosoProductsSchema = z.object({
  success: z.literal(true).optional(),
  lang: z.string().max(16).optional(),
  walletCurrency: currency.optional(),
  products: z
    .array(
      z.object({
        productId: z.string().min(1).max(200),
        name: z.string().min(1).max(1000),
        description: z.string().max(100000).optional(),
        image: z.string().max(4096).optional(),
        emoji: z.string().max(100).optional(),
        productType: z.string().min(1).max(100),
        price: z.object({ amount: decimal, currency, text: z.string().max(200) }),
        availability: z
          .object({ available: scalar.max(2147483647).nullish(), sold: scalar.optional() })
          .optional(),
        promotions: z
          .array(
            z.object({
              type: z.string().max(100).optional(),
              minQty: scalar.optional(),
              percent: z.number().min(0).max(100).optional(),
              bonusQty: scalar.optional(),
            }),
          )
          .max(100),
        purchaseRequirements: requirements.optional(),
      }),
    )
    .max(2000)
    .optional(),
});
export const canbosoBalanceSchema = z.object({
  success: z.literal(true).optional(),
  walletCurrency: currency.optional(),
  balance: decimal.optional(),
  balanceVnd: decimal.nullable().optional(),
  balanceUsd: decimal.nullable().optional(),
  usdtBalance: decimal.optional(),
  usdRate: decimal.nullable().optional(),
  lang: z.string().max(16).optional(),
  botSource: z.string().max(100).optional(),
  balanceText: z.string().max(200).optional(),
  requester: z
    .object({ chatId: z.number().int().safe().optional(), name: z.string().max(1000).optional() })
    .optional(),
  updatedAt: date.optional(),
});
export const canbosoOrdersSchema = z.object({
  success: z.literal(true),
  orders: z
    .array(
      z.object({
        orderCode: z.string().max(200).nullable(),
        productName: z.string().max(1000).nullable(),
        status: z.string().max(100).nullable(),
        quantity: scalar.nullable(),
        payment: z.object({ amountVnd: decimal.nullable(), amountUsd: decimal.nullable() }),
        createdAt: date,
        paidAt: date,
        deliveredAt: date,
      }),
    )
    .max(10),
});

export type CanBoSoRawProductsResponse = z.infer<typeof canbosoProductsSchema>;
export type CanBoSoRawBalanceResponse = z.infer<typeof canbosoBalanceSchema>;
export type CanBoSoRawOrdersResponse = z.infer<typeof canbosoOrdersSchema>;

/** URLs remain supplier metadata. This never fetches or replaces an Admin image. */
export function safeCanbosoImage(value: string | undefined): string | null {
  const unsafe = (input: string) =>
    [...input].some(
      (char) =>
        char === '\\' || /\s/.test(char) || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    );
  if (!value || unsafe(value) || value.startsWith('//')) return null;
  try {
    const decoded = decodeURIComponent(value);
    if (decoded.split(/[/?#]/).some((part) => part === '..' || part === '.') || unsafe(decoded))
      return null;
    const url = new URL(value, 'https://canboso.com');
    if (
      url.origin !== 'https://canboso.com' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export function canbosoStatus(value: string | null | undefined): SupplierOrderMetadata['status'] {
  switch (value) {
    case 'completed':
    case 'paid':
    case 'processing':
    case 'failed':
      return value;
    default:
      return 'unknown';
  }
}
export function parseCanboso<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new CanbosoError('INVALID_RESPONSE');
  return result.data;
}
export function normalizeCanbosoProducts(value: unknown): SupplierOfferSnapshot[] {
  const p = parseCanboso(canbosoProductsSchema, value);
  if (!p.products) throw new CanbosoError('INVALID_RESPONSE', 'canboso_products_missing');
  if (p.products.some((x) => !/^[A-Za-z0-9_-]{1,200}$/.test(x.productId)))
    throw new CanbosoError('INVALID_RESPONSE', 'canboso_external_product_id_unsupported');
  if (p.products.some((x) => !['VND', 'USD'].includes(x.price.currency)))
    throw new CanbosoError('NOT_SUPPORTED', 'canboso_offer_currency_storage_unsupported');
  if (new Set(p.products.map((x) => x.productId)).size !== p.products.length)
    throw new CanbosoError('INVALID_RESPONSE', 'canboso_duplicate_product_id');
  return p.products.map((x) => {
    const available = x.availability?.available;
    const category = canbosoCategoryFromEmoji(x.emoji);
    return {
      supplierId: 'canboso',
      externalId: x.productId,
      title: x.name,
      description: x.description ?? null,
      productType: x.productType,
      price: { amount: x.price.amount, currency: x.price.currency },
      stockCount: Number.isInteger(available) ? Number(available) : null,
      stockStatus: !Number.isInteger(available)
        ? 'UNKNOWN'
        : available === 0
          ? 'OUT_OF_STOCK'
          : 'IN_STOCK',
      metadata: {
        ...(safeCanbosoImage(x.image) ? { image: safeCanbosoImage(x.image) } : {}),
        purchaseSupported: CANBOSO_KNOWN_PRODUCT_TYPES.some((type) => type === x.productType),
        ...(x.emoji ? { emoji: x.emoji } : {}),
        ...(category ? { categoryId: category.id, categoryName: category.name } : {}),
        ...(x.availability?.sold !== undefined ? { sold: x.availability.sold } : {}),
        promotions: x.promotions,
        ...(x.purchaseRequirements ? { purchaseRequirements: x.purchaseRequirements } : {}),
      },
    };
  });
}
export function normalizeCanbosoWallet(value: unknown): SupplierWallet {
  const p = parseCanboso(canbosoBalanceSchema, value);
  if (!p.walletCurrency || p.balance === undefined)
    throw new CanbosoError('INVALID_RESPONSE', 'canboso_balance_fields_missing');
  return {
    supplierId: 'canboso',
    money: { currency: p.walletCurrency, amount: p.balance },
    ...(p.balanceVnd === undefined ? {} : { balanceVnd: p.balanceVnd }),
    ...(p.balanceUsd === undefined ? {} : { balanceUsd: p.balanceUsd }),
    ...(p.usdtBalance === undefined ? {} : { usdtBalance: p.usdtBalance }),
    ...(p.usdRate === undefined ? {} : { usdRate: p.usdRate }),
    updatedAt: p.updatedAt ?? null,
  };
}
export function normalizeCanbosoHistory(value: unknown): SupplierOrderMetadata[] {
  return parseCanboso(canbosoOrdersSchema, value).orders.map((x) => ({
    supplierId: 'canboso',
    supplierOrderId: x.orderCode,
    productName: x.productName,
    status: canbosoStatus(x.status),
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
    'usdtBalance',
    'usdRate',
    'originalAmount',
    'discountAmount',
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
