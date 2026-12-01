import { z } from 'zod';
import type { PurchaseInput, PurchaseResult } from './core/supplier.contracts.js';
import {
  MAX_ENTITLEMENT_BYTES,
  MAX_SERIALIZED_ENTITLEMENT_BYTES,
  normalizeEntitlementItem,
  safeEntitlement,
} from './entitlement-codec.js';

const MAX_BASE64_CHARS = Math.ceil(MAX_ENTITLEMENT_BYTES / 3) * 4;
const money = z.number().int().safe().nonnegative();

export const purchaseRequestSchema = z
  .object({
    productId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
    quantity: z.number().int().min(1).max(100),
    partnerRef: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    unitCostVnd: money.positive(),
  })
  .strict();

const entitlement = z.string().min(1).max(MAX_SERIALIZED_ENTITLEMENT_BYTES);
const productItem = z
  .object({
    raw: z.string().max(MAX_SERIALIZED_ENTITLEMENT_BYTES).nullish(),
    key: z.string().max(MAX_SERIALIZED_ENTITLEMENT_BYTES).nullish(),
    email: z.string().max(1500).nullish(),
    password: z.string().max(1500).nullish(),
    two_factor: z.string().max(1500).nullish(),
    url: z.string().max(4096).nullish(),
    base64: z.string().max(MAX_BASE64_CHARS).nullish(),
    filename: z.string().max(160).nullish(),
    mime_type: z.string().max(120).nullish(),
    mimeType: z.string().max(120).nullish(),
    file: z
      .object({
        filename: z.string().max(160).nullish(),
        name: z.string().max(160).nullish(),
        mime_type: z.string().max(120).nullish(),
        mimeType: z.string().max(120).nullish(),
        base64: z.string().max(MAX_BASE64_CHARS).nullish(),
        content_base64: z.string().max(MAX_BASE64_CHARS).nullish(),
        data: z.string().max(MAX_BASE64_CHARS).nullish(),
      })
      .passthrough()
      .nullish(),
  })
  .passthrough();

const completed = z.object({
  success: z.literal(true),
  code: z.literal('ORDER_COMPLETED'),
  order: z.object({
    order_code: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
    partner_ref: z.string(),
    status: z.literal('completed'),
    product: z.object({ product_id: z.string() }),
    quantity: z.number().int().positive(),
    unit_price: money,
    total_amount: money,
    accounts: z.array(entitlement).max(100).optional(),
    account_items: z.array(productItem).max(100).optional(),
  }),
});

// Partner items vary by product. Only purchase identity/count/amount are common;
// raw/key and structured account fields are alternative entitlement representations.
const completedData = z.object({
  success: z.literal(true),
  code: z.literal('ORDER_COMPLETED'),
  data: z.object({
    order_code: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
    partner_ref: z.string(),
    product_id: z.string(),
    quantity: z.number().int().min(1).max(100),
    currency: z.literal('VND'),
    total_amount: money,
    plain_accounts: z.string().nullish(),
    items: z
      .array(
        productItem.extend({
          index: z.number().int().positive().optional(),
        }),
      )
      .min(1)
      .max(100),
  }),
});

/** Validate an already-normalized escrow record without treating it as a provider envelope. */
export function normalizeCanonicalPurchase(input: PurchaseInput, value: unknown): PurchaseResult {
  purchaseRequestSchema.parse(input);
  const parsed = z
    .object({
      kind: z.literal('CONFIRMED'),
      httpStatus: z.union([z.literal(200), z.literal(201)]),
      supplierOrderCode: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
      items: z.array(z.string()).max(100),
    })
    .strict()
    .safeParse(value);
  if (
    !parsed.success ||
    parsed.data.items.length !== input.quantity ||
    new Set(parsed.data.items).size !== parsed.data.items.length
  )
    return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'INVALID_CANONICAL_EVIDENCE' };
  try {
    const items = parsed.data.items.map(safeEntitlement);
    return {
      kind: 'CONFIRMED',
      httpStatus: parsed.data.httpStatus,
      supplierOrderCode: parsed.data.supplierOrderCode,
      items,
    };
  } catch {
    return { kind: 'AMBIGUOUS', httpStatus: parsed.data.httpStatus, reason: 'UNSAFE_ENTITLEMENT' };
  }
}

export function normalizePurchase(
  input: PurchaseInput,
  status: number,
  body: unknown,
): PurchaseResult {
  purchaseRequestSchema.parse(input);
  const unclear = (reason: string): PurchaseResult => ({
    kind: 'AMBIGUOUS',
    httpStatus: status,
    reason,
  });
  if (status !== 200 && status !== 201)
    return unclear(status === 202 ? 'UNSUPPORTED_ASYNC' : `HTTP_${status}`);
  if (typeof body === 'object' && body !== null && 'data' in body) {
    const parsed = completedData.safeParse(body);
    if (!parsed.success) return unclear('INVALID_RESPONSE');
    const d = parsed.data.data;
    if (
      d.partner_ref !== input.partnerRef ||
      d.product_id !== input.productId ||
      d.quantity !== input.quantity
    )
      return unclear('IDENTITY_MISMATCH');
    if (
      !Number.isSafeInteger(input.unitCostVnd * input.quantity) ||
      d.total_amount !== input.unitCostVnd * input.quantity
    )
      return unclear('COST_MISMATCH');
    if (d.items.length !== input.quantity) return unclear('PARTIAL_ITEMS');
    if (d.items.some((item, i) => item.index !== undefined && item.index !== i + 1))
      return unclear('CONFLICTING_ITEMS');
    try {
      const items = d.items.map((item) => normalizeEntitlementItem(item));
      if (input.quantity === 1 && d.plain_accounts && d.plain_accounts !== items[0])
        return unclear('CONFLICTING_ITEMS');
      if (new Set(items).size !== items.length) return unclear('MISSING_ITEMS');
      return { kind: 'CONFIRMED', httpStatus: status, supplierOrderCode: d.order_code, items };
    } catch {
      return unclear('UNSAFE_ENTITLEMENT');
    }
  }
  const parsed = completed.safeParse(body);
  if (!parsed.success) return unclear('INVALID_RESPONSE');
  const o = parsed.data.order;
  if (
    o.partner_ref !== input.partnerRef ||
    o.product.product_id !== input.productId ||
    o.quantity !== input.quantity
  )
    return unclear('IDENTITY_MISMATCH');
  if (
    o.unit_price !== input.unitCostVnd ||
    !Number.isSafeInteger(input.unitCostVnd * input.quantity) ||
    o.total_amount !== input.unitCostVnd * input.quantity
  )
    return unclear('COST_MISMATCH');
  try {
    const structured = o.account_items;
    if (structured && structured.length !== input.quantity) return unclear('PARTIAL_ITEMS');
    if (o.accounts && o.accounts.length !== input.quantity) return unclear('PARTIAL_ITEMS');
    if (structured && o.accounts && structured.some((a, i) => a.raw && a.raw !== o.accounts![i]))
      return unclear('CONFLICTING_ITEMS');
    const accounts = o.accounts?.map(safeEntitlement);
    const items = structured ? structured.map((a) => normalizeEntitlementItem(a)) : accounts;
    if (items && accounts && items.some((item, i) => item !== accounts[i]))
      return unclear('CONFLICTING_ITEMS');
    if (!items || items.length !== input.quantity || new Set(items).size !== items.length)
      return unclear('MISSING_ITEMS');
    return { kind: 'CONFIRMED', httpStatus: status, supplierOrderCode: o.order_code, items };
  } catch {
    return unclear('UNSAFE_ENTITLEMENT');
  }
}

export function historicalCandidates(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'object' || value === null) return [];
  const record = value as Record<string, unknown>;
  for (const key of ['data', 'orders', 'results', 'items']) {
    const nested = record[key];
    if (Array.isArray(nested)) return nested;
    if (nested && typeof nested === 'object') {
      const found = historicalCandidates(nested);
      if (found.length) return found;
    }
  }
  return [value];
}

export function historicalPartnerRef(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  for (const candidate of [record, record.order, record.data]) {
    if (typeof candidate === 'object' && candidate !== null) {
      const ref = (candidate as Record<string, unknown>).partner_ref;
      if (typeof ref === 'string') return ref;
    }
  }
  return null;
}

export function normalizeHistoricalPurchase(input: PurchaseInput, candidate: unknown): PurchaseResult {
  const options = [
    candidate,
    { success: true, code: 'ORDER_COMPLETED', order: candidate },
    { success: true, code: 'ORDER_COMPLETED', data: candidate },
  ];
  for (const body of options) {
    const result = normalizePurchase(input, 200, body);
    if (result.kind === 'CONFIRMED') return result;
  }
  return {
    kind: 'AMBIGUOUS',
    httpStatus: 200,
    reason: 'HISTORICAL_PURCHASE_NOT_CONFIRMED',
    evidence: candidate,
  };
}
