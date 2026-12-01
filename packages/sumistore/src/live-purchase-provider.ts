import { SumistoreClient, SUPPLIER_ORIGIN, SUPPLIER_PATHS, SupplierHttpError } from './index.js';
import type {
  HistoricalPurchaseResult,
  PartnerPurchaseProvider,
  PurchaseInput,
  PurchaseResult,
} from './core/supplier.contracts.js';
import {
  historicalCandidates,
  historicalPartnerRef,
  normalizeHistoricalPurchase,
  normalizePurchase,
  purchaseRequestSchema,
} from './purchase-normalizer.js';

/** Compile-ready Partner request specification. This does not perform I/O. */
export function partnerPurchaseRequest(
  input: PurchaseInput,
  apiKey: string,
  origin = SUPPLIER_ORIGIN,
) {
  purchaseRequestSchema.parse(input);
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

export class LivePartnerPurchaseProvider implements PartnerPurchaseProvider {
  readonly mode = 'LIVE' as const;
  normalizeEvidence = normalizePurchase;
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
      purchaseRequestSchema.parse(input);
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
    const timeout = this.config.timeoutMs ?? 10000;
    const max = this.config.maxBodyBytes ?? 1_000_000;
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
    purchaseRequestSchema.parse(value);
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
    purchaseRequestSchema.parse(input);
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
