import { z } from 'zod';
import { isIP } from 'node:net';
import {
  SumistoreClient,
  SUPPLIER_ORIGIN,
  SUPPLIER_PATHS,
  SupplierHttpError,
  type SupplierPurchaseRequest,
} from './index.js';

export type PurchaseInput = SupplierPurchaseRequest & { unitCostVnd: number };
export const MAX_ENTITLEMENT_BYTES = 512 * 1024;
const MAX_BASE64_CHARS = Math.ceil(MAX_ENTITLEMENT_BYTES / 3) * 4;
const MAX_SERIALIZED_ENTITLEMENT_BYTES = MAX_BASE64_CHARS + 1024;
const ENTITLEMENT_TAG = '__delivery_entitlement_v1';
export type PurchaseResult =
  | { kind: 'CONFIRMED'; httpStatus: 200 | 201; supplierOrderCode: string; items: string[] }
  | {
      kind: 'DEFINITIVE_FAILURE' | 'AMBIGUOUS';
      httpStatus: number | null;
      reason: string;
      evidence?: unknown;
    };
export type HistoricalPurchaseResult =
  | PurchaseResult
  | { kind: 'NOT_FOUND' | 'NOT_SUPPORTED' };
export interface PartnerPurchaseProvider {
  readonly mode: 'TEST' | 'LIVE';
  purchase(input: PurchaseInput): Promise<PurchaseResult>;
  findHistoricalPurchase(value: string | PurchaseInput): Promise<HistoricalPurchaseResult>;
}
const money = z.number().int().safe().nonnegative();
const request = z
  .object({
    productId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
    quantity: z.number().int().min(1).max(100),
    partnerRef: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    unitCostVnd: money.positive(),
  })
  .strict();
const entitlement = z.string().min(1).max(MAX_SERIALIZED_ENTITLEMENT_BYTES);
const productItem = z.object({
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
}).passthrough();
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

export function isJsonEntitlement(value: string): boolean {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && Object.keys(parsed).length > 0;
  } catch {
    return false;
  }
}

export type ParsedEntitlement =
  | { kind: 'text'; value: string }
  | { kind: 'url'; value: string }
  | { kind: 'file'; filename: string; mimeType: string; bytes: Uint8Array };

function safeFilename(value: string): string {
  const filename = value.trim();
  if (
    !filename ||
    filename.length > 120 ||
    filename === '.' ||
    filename === '..' ||
    /[\\/\0\r\n]/.test(filename) ||
    filename.split('.').length > 8
  )
    throw new Error('UNSAFE_ENTITLEMENT_FILE');
  return filename;
}

function safeMimeType(value: string): string {
  const mimeType = value.trim().toLowerCase();
  if (
    !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(mimeType) ||
    ![
      'application/json',
      'application/octet-stream',
      'application/pdf',
      'application/zip',
      'image/jpeg',
      'image/png',
      'image/webp',
      'text/plain',
    ].includes(mimeType)
  )
    throw new Error('UNSAFE_ENTITLEMENT_FILE');
  return mimeType;
}

function safeEntitlementUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('UNSAFE_ENTITLEMENT_URL');
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    isIP(host.replace(/^\[|\]$/g, '')) ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.invalid') ||
    host === 'sumistore.me' ||
    host.endsWith('.sumistore.me')
  )
    throw new Error('UNSAFE_ENTITLEMENT_URL');
  return url.toString();
}

function decodeBase64(value: string): Uint8Array {
  const normalized = value.trim();
  if (!normalized || normalized.length > MAX_BASE64_CHARS || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized))
    throw new Error('UNSAFE_ENTITLEMENT_FILE');
  const bytes = Buffer.from(normalized, 'base64');
  if (!bytes.length || bytes.length > MAX_ENTITLEMENT_BYTES || bytes.toString('base64') !== normalized)
    throw new Error('UNSAFE_ENTITLEMENT_FILE');
  return new Uint8Array(bytes);
}

function tagged(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return record[ENTITLEMENT_TAG] === 'url' || record[ENTITLEMENT_TAG] === 'file' ? record : null;
}

export function parseEntitlement(value: string): ParsedEntitlement {
  const parsed = (() => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  })();
  const tag = tagged(parsed);
  if (tag?.[ENTITLEMENT_TAG] === 'url') {
    if (typeof tag.url !== 'string') throw new Error('UNSAFE_ENTITLEMENT_URL');
    return { kind: 'url', value: safeEntitlementUrl(tag.url) };
  }
  if (tag?.[ENTITLEMENT_TAG] === 'file') {
    if (typeof tag.filename !== 'string' || typeof tag.mimeType !== 'string' || typeof tag.base64 !== 'string')
      throw new Error('UNSAFE_ENTITLEMENT_FILE');
    return {
      kind: 'file',
      filename: safeFilename(tag.filename),
      mimeType: safeMimeType(tag.mimeType),
      bytes: decodeBase64(tag.base64),
    };
  }
  return { kind: 'text', value };
}

function encodeUrl(value: string): string {
  return JSON.stringify({ [ENTITLEMENT_TAG]: 'url', url: safeEntitlementUrl(value) });
}

function encodeFile(filename: string, mimeType: string, base64: string): string {
  const bytes = decodeBase64(base64);
  return JSON.stringify({
    [ENTITLEMENT_TAG]: 'file',
    filename: safeFilename(filename),
    mimeType: safeMimeType(mimeType),
    base64: Buffer.from(bytes).toString('base64'),
  });
}

/** Preserve bounded product text/JSON; presentation chooses a message or file. */
export function safeEntitlement(value: string): string {
  const json = isJsonEntitlement(value);
  const taggedValue = (() => {
    try {
      return tagged(JSON.parse(value));
    } catch {
      return null;
    }
  })();
  const unsafe = [...value].some((char) => {
    const code = char.codePointAt(0)!;
    return (
      (code <= 0x1f && ![9, 10, 13].includes(code)) ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      (code >= 0xd800 && code <= 0xdfff) ||
      (!json && (char === '<' || char === '>'))
    );
  });
  if (
    !value.trim() ||
    Buffer.byteLength(value, 'utf8') >
      (taggedValue?.[ENTITLEMENT_TAG] === 'file' ? MAX_SERIALIZED_ENTITLEMENT_BYTES : 65536) ||
    unsafe ||
    /sumistore|supplier_source|source_sentinel/i.test(value) ||
    (!json && /https?:|www\./i.test(value))
  )
    throw new Error('UNSAFE_ENTITLEMENT');
  parseEntitlement(value);
  return value;
}
/** Reject unsafe material rather than silently altering account/password bytes. */
export function safeCredential(value: string): string {
  const unsafe = [...value].some((char) => {
    const code = char.codePointAt(0)!;
    return (
      code <= 0x1f ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      (code >= 0xd800 && code <= 0xdfff) ||
      char === '<' ||
      char === '>'
    );
  });
  if (
    !value ||
    value.length > 1500 ||
    unsafe ||
    /https?:|www\.|sumistore|supplier_source|source_sentinel/i.test(value)
  )
    throw new Error('UNSAFE_ENTITLEMENT');
  return value;
}

type EntitlementItem = Partial<
  Record<
    | 'raw'
    | 'key'
    | 'email'
    | 'password'
    | 'two_factor'
    | 'url'
    | 'base64'
    | 'filename'
    | 'mime_type'
    | 'mimeType',
    string | null | undefined
  >
> & { file?: Record<string, unknown> | null | undefined };

/** Prefer exact supplier bytes, validating any redundant nonempty representation. */
function normalizeEntitlementItem(item: EntitlementItem): string {
  if (item.raw && item.key && item.raw !== item.key) throw new Error('INCONSISTENT_ENTITLEMENT');
  const raw = item.raw || item.key || undefined;
  const file = item.file;
  const fileBase64 =
    typeof file?.base64 === 'string'
      ? file.base64
      : typeof file?.content_base64 === 'string'
        ? file.content_base64
        : typeof file?.data === 'string'
          ? file.data
          : item.base64;
  if (item.url) {
    if (raw || fileBase64 || item.email || item.password || item.two_factor)
      throw new Error('INCONSISTENT_ENTITLEMENT');
    return safeEntitlement(encodeUrl(item.url));
  }
  if (fileBase64) {
    if (raw || item.email || item.password || item.two_factor)
      throw new Error('INCONSISTENT_ENTITLEMENT');
    const filename =
      (typeof file?.filename === 'string' ? file.filename : undefined) ||
      (typeof file?.name === 'string' ? file.name : undefined) ||
      item.filename ||
      'attachment.bin';
    const mimeType =
      (typeof file?.mimeType === 'string' ? file.mimeType : undefined) ||
      (typeof file?.mime_type === 'string' ? file.mime_type : undefined) ||
      item.mimeType ||
      item.mime_type ||
      'application/octet-stream';
    return safeEntitlement(encodeFile(filename, mimeType, fileBase64));
  }
  if (!item.email && !item.password && !item.two_factor) return safeEntitlement(raw ?? '');
  if (!item.email || !item.password) throw new Error('INCONSISTENT_ENTITLEMENT');
  const fields = [item.email, item.password, ...(item.two_factor ? [item.two_factor] : [])].map(
    safeCredential,
  );
  const structured = fields.join('|');
  if (raw !== undefined && raw !== structured) throw new Error('INCONSISTENT_ENTITLEMENT');
  return safeEntitlement(raw ?? structured);
}
/** Validate an already-normalized escrow record without treating it as a provider envelope. */
export function normalizeCanonicalPurchase(input: PurchaseInput, value: unknown): PurchaseResult {
  request.parse(input);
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
  request.parse(input);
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

function historicalCandidates(value: unknown): unknown[] {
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

function historicalPartnerRef(value: unknown): string | null {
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

function normalizeHistoricalPurchase(input: PurchaseInput, candidate: unknown): PurchaseResult {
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

/** Compile-ready Partner request specification. This does not perform I/O. */
export function partnerPurchaseRequest(
  input: PurchaseInput,
  apiKey: string,
  origin = SUPPLIER_ORIGIN,
) {
  request.parse(input);
  if (origin !== SUPPLIER_ORIGIN || !apiKey || /[\r\n]/.test(apiKey))
    throw new Error('INVALID_PARTNER_CONFIGURATION');
  return {
    url: `${origin}${SUPPLIER_PATHS.orders}`,
    init: {
      method: 'POST',
      redirect: 'error',
      headers: {
        'X-Partner-API-Key': apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        product_id: input.productId,
        quantity: input.quantity,
        partner_ref: input.partnerRef,
      }),
    } satisfies RequestInit,
  };
}
export class LivePartnerPurchaseProvider implements PartnerPurchaseProvider {
  readonly mode = 'LIVE' as const;
  constructor(
    private readonly config: {
      apiKey: string;
      origin?: string;
      timeoutMs?: number;
      maxBodyBytes?: number;
      client?: SumistoreClient;
    } = { apiKey: '' },
  ) {}
  async purchase(input: PurchaseInput): Promise<PurchaseResult> {
    return this.#once(input);
  }
  async #once(input: PurchaseInput): Promise<PurchaseResult> {
    if (this.config.client) {
      request.parse(input);
      try {
        const response = await this.config.client.purchaseOnce(input);
        const result = normalizePurchase(input, response.status, response.body);
        if (result.kind === 'CONFIRMED') return result;
        return {
          ...result,
          reason: supplierReason(result.reason, response.status, response.body),
          evidence: response.body,
        };
      } catch (error) {
        // Keep the bounded, provider-independent classification from the shared
        // transport. Do not expose response bodies, headers or credentials.
        if (error instanceof SupplierHttpError) {
          return {
            kind: 'AMBIGUOUS',
            httpStatus: error.status || null,
            reason: purchaseTransportReason(error.code),
          };
        }
        return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'PURCHASE_TIMEOUT_UNKNOWN' };
      }
    }
    const { url, init } = partnerPurchaseRequest(
      input,
      this.config.apiKey,
      this.config.origin ?? SUPPLIER_ORIGIN,
    );
    const timeout = this.config.timeoutMs ?? 10000,
      max = this.config.maxBodyBytes ?? 1_000_000;
    if (
      !Number.isInteger(timeout) ||
      timeout < 1 ||
      timeout > 30000 ||
      !Number.isInteger(max) ||
      max < 1 ||
      max > 1000000
    )
      throw new Error('INVALID_PARTNER_LIMITS');
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
      if (response.status !== 200 && response.status !== 201)
        return {
          kind: 'AMBIGUOUS',
          httpStatus: response.status,
          reason: `HTTP_${response.status}`,
        };
      if (!response.body)
        return { kind: 'AMBIGUOUS', httpStatus: response.status, reason: 'EMPTY_RESPONSE' };
      const reader = response.body.getReader();
      let size = 0;
      const chunks: Uint8Array[] = [];
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > max) {
            await reader.cancel();
            return { kind: 'AMBIGUOUS', httpStatus: response.status, reason: 'RESPONSE_TOO_LARGE' };
          }
          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
      const body: unknown = JSON.parse(raw);
      const result = normalizePurchase(input, response.status, body);
      return result.kind === 'CONFIRMED' ? result : { ...result, evidence: body };
    } catch {
      return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'TRANSPORT_OR_SCHEMA_UNKNOWN' };
    }
  }
  async findHistoricalPurchase(value: string | PurchaseInput): Promise<HistoricalPurchaseResult> {
    if (typeof value === 'string' || !this.config.client) return { kind: 'NOT_SUPPORTED' };
    request.parse(value);
    let body: unknown;
    try {
      body = await this.config.client.orders();
    } catch {
      return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'SUPPLIER_HISTORY_UNAVAILABLE' };
    }
    const matches = historicalCandidates(body).filter(
      (candidate) => historicalPartnerRef(candidate) === value.partnerRef,
    );
    if (!matches.length) return { kind: 'NOT_FOUND' };
    if (matches.length !== 1)
      return { kind: 'AMBIGUOUS', httpStatus: 200, reason: 'SUPPLIER_HISTORY_DUPLICATE' };
    return normalizeHistoricalPurchase(value, matches[0]);
  }
}

function purchaseTransportReason(code: string): string {
  switch (code) {
    case 'circuit_open':
      return 'SUPPLIER_CIRCUIT_OPEN';
    case 'response_too_large':
      return 'SUPPLIER_RESPONSE_TOO_LARGE';
    case 'invalid_utf8':
      return 'SUPPLIER_INVALID_ENCODING';
    case 'purchase_unknown':
      return 'PURCHASE_TIMEOUT_UNKNOWN';
    default:
      return 'SUPPLIER_TRANSPORT_UNKNOWN';
  }
}

function supplierReason(reason: string, status: number, body?: unknown): string {
  const code =
    typeof body === 'object' && body !== null && 'code' in body
      ? String((body as { code?: unknown }).code).toUpperCase()
      : '';
  if (code.includes('BALANCE')) return 'INSUFFICIENT_SUPPLIER_BALANCE';
  if (code.includes('STOCK') || code.includes('SOLD_OUT')) return 'SUPPLIER_STOCK_UNAVAILABLE';
  if (status === 429) return 'SUPPLIER_RATE_LIMIT';
  if (status === 401 || status === 403) return 'SUPPLIER_AUTH_ERROR';
  if (status === 202) return 'SUPPLIER_PENDING';
  if (reason === 'MISSING_ITEMS') return 'FULFILLMENT_PAYLOAD_MISSING';
  if (reason === 'PARTIAL_ITEMS' || reason === 'IDENTITY_MISMATCH')
    return 'SUPPLIER_QUANTITY_OR_IDENTITY';
  return 'SUPPLIER_INVALID_RESPONSE';
}

/** Backward-compatible name for callers that still import the old provider. */
export const BlockedLivePartnerPurchaseProvider = LivePartnerPurchaseProvider;
export type FakePurchaseScenario =
  | 'completed'
  | 'malformed'
  | 'missing'
  | 'partial'
  | 'wrong_ref'
  | 'wrong_product'
  | 'wrong_cost'
  | 'insufficient_balance'
  | 'out_of_stock'
  | '401'
  | '403'
  | '429'
  | '500'
  | 'timeout'
  | 'socket_after_commit'
  | 'crash';
export function syntheticPurchaseBody(input: PurchaseInput) {
  const accounts = Array.from(
    { length: input.quantity },
    (_, i) => `test-user-${i}@example.invalid|TEST_PASSWORD_${i}`,
  );
  return {
    success: true,
    code: 'ORDER_COMPLETED',
    order: {
      order_code: `TEST-${input.partnerRef}`,
      partner_ref: input.partnerRef,
      status: 'completed',
      product: { product_id: input.productId, name: 'SUPPLIER_SOURCE_SENTINEL' },
      quantity: input.quantity,
      unit_price: input.unitCostVnd,
      total_amount: input.unitCostVnd * input.quantity,
      accounts,
      account_items: accounts.map((raw, i) => ({
        raw,
        email: `test-user-${i}@example.invalid`,
        password: `TEST_PASSWORD_${i}`,
        supplier_url: 'https://sumistore.me/PRIVATE',
      })),
      remaining_balance: 999999,
    },
  };
}
/** Deterministic provider with no fetch, API key or sockets. Fault scenarios are TEST-only. */
export class FakePartnerPurchaseProvider implements PartnerPurchaseProvider {
  readonly mode = 'TEST' as const;
  calls = 0;
  commits = 0;
  private refs = new Set<string>();
  constructor(
    readonly scenario: FakePurchaseScenario = 'completed',
    private readonly bodyOverride?: (input: PurchaseInput) => unknown,
  ) {}
  async purchase(input: PurchaseInput): Promise<PurchaseResult> {
    request.parse(input);
    this.calls++;
    if (this.refs.has(input.partnerRef))
      return { kind: 'AMBIGUOUS', httpStatus: 409, reason: 'DUPLICATE_REF' };
    this.refs.add(input.partnerRef);
    if (this.scenario === 'crash') throw new Error('SIMULATED_PROCESS_CRASH');
    if (['timeout', 'socket_after_commit'].includes(this.scenario)) {
      if (this.scenario === 'socket_after_commit') this.commits++;
      return { kind: 'AMBIGUOUS', httpStatus: null, reason: 'TRANSPORT_UNKNOWN' };
    }
    if (['insufficient_balance', 'out_of_stock', '401', '403', '429'].includes(this.scenario))
      return {
        kind: 'DEFINITIVE_FAILURE',
        httpStatus:
          this.scenario === '429'
            ? 429
            : ['401', '403'].includes(this.scenario)
              ? Number(this.scenario)
              : 422,
        reason:
          this.scenario === 'insufficient_balance'
            ? 'INSUFFICIENT_BALANCE'
            : this.scenario === 'out_of_stock'
              ? 'OUT_OF_STOCK'
              : `HTTP_${this.scenario}`,
      };
    if (this.scenario === '500') return { kind: 'AMBIGUOUS', httpStatus: 500, reason: 'HTTP_500' };
    const body = syntheticPurchaseBody(input);
    if (this.scenario === 'missing') {
      body.order.accounts = [];
      body.order.account_items = [];
    }
    if (this.scenario === 'partial') body.order.quantity++;
    if (this.scenario === 'wrong_ref') body.order.partner_ref = 'WRONG';
    if (this.scenario === 'wrong_product') body.order.product.product_id = 'WRONG';
    if (this.scenario === 'wrong_cost') body.order.total_amount++;
    this.commits++;
    return normalizePurchase(
      input,
      201,
      this.bodyOverride
        ? this.bodyOverride(input)
        : this.scenario === 'malformed'
          ? { malformed: true }
          : body,
    );
  }
  async findHistoricalPurchase(_value: string | PurchaseInput) {
    return { kind: 'NOT_SUPPORTED' as const };
  }
}
