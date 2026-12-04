import { z } from 'zod';
import { setTimeout as delay } from 'node:timers/promises';
import { beginPerformancePhase } from '@sumistore/config';

export const SUPPLIER_ORIGIN = 'https://sumistore.me';
export const SUPPLIER_PATHS = {
  products: '/api/partner/v1/products',
  categories: '/api/partner/v1/categories',
  balance: '/api/partner/v1/balance',
  orders: '/api/partner/v1/orders',
} as const;
export type SupplierEndpoint = keyof typeof SUPPLIER_PATHS;
export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;
export type SupplierReadAdapter = {
  products(): Promise<unknown>;
  categories(): Promise<unknown>;
  balance(): Promise<unknown>;
  orders(): Promise<unknown>;
};
import type { SupplierPurchaseRequest, ProductQuery } from './core/supplier.contracts.js';
export type { SupplierPurchaseRequest, ProductQuery } from './core/supplier.contracts.js';
export type SupplierAdapter = SupplierReadAdapter & {
  purchase(request: SupplierPurchaseRequest): Promise<never>;
};
export type SupplierClientOptions = {
  liveReadOnly: true;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  maxBodyBytes?: number;
  maxRetries?: number;
  minIntervalMs?: number;
};
export type ReadOnlySummary = {
  endpoint: SupplierEndpoint;
  status: 'ok' | 'error';
  elapsedMs: number;
  count?: number | null;
  errorCode?: string;
};
export class SupplierHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfterMs = 0,
  ) {
    super(`supplier_${code.toLowerCase()}`);
    this.name = 'SupplierHttpError';
  }
}

function boundedCount(value: unknown): { count: number | null } {
  // Do not mistake a provider envelope's field count for a product count.
  // The complete Partner response schema is still unverified at P01.
  return { count: Array.isArray(value) ? value.length : null };
}

async function readBounded(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const body = await response.text();
    if (Buffer.byteLength(body, 'utf8') > maxBytes)
      throw new SupplierHttpError(response.status, 'response_too_large');
    return body;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new SupplierHttpError(response.status, 'response_too_large');
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(merged);
  } catch {
    throw new SupplierHttpError(response.status, 'invalid_utf8');
  }
}

/** Shared Partner transport. The reviewed purchase provider alone uses purchaseOnce. */
export class SumistoreClient {
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly maxBodyBytes: number;
  private gate: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;
  private consecutiveFailures = 0;
  private circuitUntil = 0;
  private recordStatus(status: number) {
    if (status === 429 || status >= 500 || status === 0) {
      if (++this.consecutiveFailures >= 3) this.circuitUntil = Date.now() + 30000;
    } else this.consecutiveFailures = 0;
  }
  constructor(private readonly options: SupplierClientOptions) {
    if (options.liveReadOnly !== true) throw new Error('live read-only consent is required');
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.maxBodyBytes = options.maxBodyBytes ?? 2_000_000;
    if (!options.apiKey) throw new Error('SUMISTORE_PARTNER_API_KEY is missing');
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > 60000)
      throw new Error('supplier timeout must be 1..60000');
    if (
      !Number.isInteger(options.maxRetries ?? 0) ||
      (options.maxRetries ?? 0) < 0 ||
      (options.maxRetries ?? 0) > 5
    )
      throw new Error('supplier retries must be 0..5');
    if (
      !Number.isInteger(options.minIntervalMs ?? 600) ||
      (options.minIntervalMs ?? 600) < 0 ||
      (options.minIntervalMs ?? 600) > 60000
    )
      throw new Error('supplier interval must be 0..60000');
  }
  private async throttle(signal?: AbortSignal): Promise<void> {
    const previous = this.gate;
    let release!: () => void;
    this.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      signal?.throwIfAborted();
      const wait = this.lastRequestAt + (this.options.minIntervalMs ?? 600) - Date.now();
      if (wait > 0) await delay(wait, undefined, signal ? { signal } : {});
      this.lastRequestAt = Date.now();
    } finally {
      release();
    }
  }
  private async get(path: string, signal?: AbortSignal): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.once(path, signal);
      } catch (error) {
        if (signal?.aborted) throw new SupplierHttpError(0, 'aborted');
        const retryable =
          error instanceof SupplierHttpError &&
          (error.status === 429 ||
            error.status >= 500 ||
            ['timeout', 'network_error'].includes(error.code));
        if (!retryable || attempt >= (this.options.maxRetries ?? 0)) throw error;
        await delay(
          Math.max(
            error instanceof SupplierHttpError ? error.retryAfterMs : 0,
            Math.min(10000, 500 * 2 ** attempt) + Math.floor(Math.random() * 250),
          ),
          undefined,
          signal ? { signal } : {},
        );
      }
    }
  }
  private async once(path: string, signal?: AbortSignal): Promise<unknown> {
    if (this.circuitUntil > Date.now()) throw new SupplierHttpError(503, 'circuit_open');
    await this.throttle(signal);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const finish = beginPerformancePhase('supplierHttp');
    try {
      const response = await this.fetchImpl(new URL(path, SUPPLIER_ORIGIN), {
        method: 'GET',
        redirect: 'error',
        signal: signal ? AbortSignal.any([controller.signal, signal]) : controller.signal,
        headers: { 'X-Partner-API-Key': this.options.apiKey, accept: 'application/json' },
      });
      const body = await readBounded(response, this.maxBodyBytes);
      this.recordStatus(response.status);
      if (!response.ok)
        throw new SupplierHttpError(
          response.status,
          response.status === 401 ? 'unauthorized' : `http_${response.status}`,
          Math.min(60000, Math.max(0, Number(response.headers.get('retry-after')) * 1000 || 0)),
        );
      try {
        const value = body ? JSON.parse(body) : null;
        finish(true);
        return value;
      } catch {
        throw new SupplierHttpError(response.status, 'invalid_json');
      }
    } catch (error) {
      if (error instanceof SupplierHttpError) throw error;
      this.recordStatus(0);
      if (error instanceof Error && error.name === 'AbortError')
        throw new SupplierHttpError(0, 'timeout');
      throw new SupplierHttpError(0, 'network_error');
    } finally {
      finish(false);
      clearTimeout(timer);
    }
  }
  products(query: ProductQuery = {}, signal?: AbortSignal): Promise<unknown> {
    const parsed = z
      .object({
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(100).default(100),
        search: z.string().max(200).optional(),
        categoryId: z.string().min(1).max(100).optional(),
        inStockOnly: z.boolean().optional(),
      })
      .parse(query);
    const params = new URLSearchParams({ page: String(parsed.page), limit: String(parsed.limit) });
    if (parsed.search) params.set('search', parsed.search);
    if (parsed.categoryId) params.set('category_id', parsed.categoryId);
    if (parsed.inStockOnly) params.set('in_stock_only', '1');
    return this.get(`${SUPPLIER_PATHS.products}?${params}`, signal);
  }
  product(id: string, signal?: AbortSignal): Promise<unknown> {
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('Invalid supplier product ID');
    return this.get(`${SUPPLIER_PATHS.products}/${encodeURIComponent(id)}`, signal);
  }
  categories(signal?: AbortSignal): Promise<unknown> {
    return this.get(SUPPLIER_PATHS.categories, signal);
  }
  balance(signal?: AbortSignal): Promise<unknown> {
    return this.get(SUPPLIER_PATHS.balance, signal);
  }
  orders(): Promise<unknown> {
    return this.get(SUPPLIER_PATHS.orders);
  }
  purchase(request: SupplierPurchaseRequest): Promise<never> {
    return purchaseDisabled(request);
  }
  /** Single dispatch only; shares GET authentication, throttling and bounded I/O. */
  async purchaseOnce(request: SupplierPurchaseRequest): Promise<{ status: number; body: unknown }> {
    if (this.circuitUntil > Date.now()) throw new SupplierHttpError(503, 'circuit_open');
    await this.throttle();
    const finish = beginPerformancePhase('supplierHttp');
    try {
      let response: Response;
      try {
        response = await this.fetchImpl(new URL(SUPPLIER_PATHS.orders, SUPPLIER_ORIGIN), {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeoutMs),
          headers: {
            'X-Partner-API-Key': this.options.apiKey,
            accept: 'application/json',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            product_id: request.productId,
            quantity: request.quantity,
            partner_ref: request.partnerRef,
          }),
        });
      } catch {
        this.recordStatus(0);
        throw new SupplierHttpError(0, 'purchase_unknown');
      }
      this.recordStatus(response.status);
      // Purchase responses may carry one bounded binary entitlement. Keep a
      // hard cap while allowing the normalized 512 KiB file payload through.
      const raw = await readBounded(response, Math.min(this.maxBodyBytes, 1_000_000));
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        body = null;
      }
      finish(response.ok);
      return { status: response.status, body };
    } finally {
      finish(false);
    }
  }
  async diagnostics(): Promise<ReadOnlySummary[]> {
    const output: ReadOnlySummary[] = [];
    for (const endpoint of Object.keys(SUPPLIER_PATHS) as SupplierEndpoint[]) {
      const started = Date.now();
      try {
        const value = await this[endpoint]();
        const summary = boundedCount(value);
        output.push({ endpoint, status: 'ok', elapsedMs: Date.now() - started, ...summary });
      } catch (error) {
        const errorCode = error instanceof SupplierHttpError ? error.code : 'unknown';
        output.push({ endpoint, status: 'error', elapsedMs: Date.now() - started, errorCode });
      }
    }
    return output;
  }
}

/** Local deterministic adapter used by P01 tests/UI handoff; it never opens a socket. */
export class MockSumistoreClient implements SupplierAdapter {
  async products(): Promise<unknown> {
    return { data: [], pagination: { total: 0 } };
  }
  async categories(): Promise<unknown> {
    return { data: [] };
  }
  async balance(): Promise<unknown> {
    return { balance: 0, currency: 'VND' };
  }
  async orders(): Promise<unknown> {
    return { data: [] };
  }
  purchase(request: SupplierPurchaseRequest): Promise<never> {
    return purchaseDisabled(request);
  }
  async diagnostics(): Promise<ReadOnlySummary[]> {
    return (Object.keys(SUPPLIER_PATHS) as SupplierEndpoint[]).map((endpoint) => ({
      endpoint,
      status: 'ok',
      elapsedMs: 0,
      count: 0,
    }));
  }
}
export const supplierProductShape = z.record(z.string(), z.unknown());
export type SupplierProduct = z.infer<typeof supplierProductShape>;

export type SupplierAdapterEnv = {
  LIVE_READ_ONLY_CONSENT?: string | boolean | undefined;
  SUMISTORE_PARTNER_API_KEY?: string | undefined;
  SUMISTORE_BASE_URL?: string | undefined;
  SUMISTORE_REQUEST_TIMEOUT_MS?: string | number | undefined;
  SUMISTORE_MAX_RETRIES?: string | number | undefined;
  SUMISTORE_MIN_INTERVAL_MS?: string | number | undefined;
};

export function createSupplierAdapter(
  env: SupplierAdapterEnv = process.env,
  fetchImpl?: FetchLike,
): SumistoreClient {
  if (String(env.LIVE_READ_ONLY_CONSENT ?? '').toLowerCase() !== 'true')
    throw new Error('Live read-only calls require LIVE_READ_ONLY_CONSENT=true');
  if (!env.SUMISTORE_PARTNER_API_KEY || /^replace_me/i.test(env.SUMISTORE_PARTNER_API_KEY))
    throw new Error('SUMISTORE_PARTNER_API_KEY is missing');
  if (env.SUMISTORE_BASE_URL && env.SUMISTORE_BASE_URL.replace(/\/$/, '') !== SUPPLIER_ORIGIN)
    throw new Error('Unapproved supplier origin');
  return new SumistoreClient({
    liveReadOnly: true,
    apiKey: env.SUMISTORE_PARTNER_API_KEY,
    timeoutMs: Number(env.SUMISTORE_REQUEST_TIMEOUT_MS ?? 10000),
    maxRetries: Number(env.SUMISTORE_MAX_RETRIES ?? 2),
    minIntervalMs: Number(env.SUMISTORE_MIN_INTERVAL_MS ?? 600),
    ...(fetchImpl ? { fetchImpl } : {}),
  });
}
export * from './schema.js';
export * from './purchase.js';
export * from './availability.js';
export * from './core/supplier.types.js';
export type {
  SupplierMoney,
  SupplierOfferSnapshot,
  SupplierWallet,
  SupplierOrderMetadata,
} from './core/supplier.contracts.js';
export * from './core/supplier.errors.js';
export * from './core/supplier.registry.js';
export * from './sumistore.adapter.js';
export * from './canboso/canboso.types.js';
export * from './canboso/canboso.errors.js';
export * from './canboso/canboso.client.js';
export * from './canboso/canboso.schema.js';
export * from './canboso/canboso.contract.js';
export * from './canboso/canboso.adapter.js';
export * from './canboso/canboso.purchase.js';
export * from './vuavia/vuavia.schema.js';
export * from './vuavia/vuavia.client.js';
export * from './vuavia/vuavia.adapter.js';
export * from './vuavia/vuavia.purchase.js';
export * from './nghienai/nghienai.schema.js';
export * from './nghienai/nghienai.client.js';
export * from './nghienai/nghienai.adapter.js';
export * from './nghienai/nghienai.purchase.js';
export * from './lehai/lehai.schema.js';
export * from './lehai/lehai.category.js';
export * from './lehai/lehai.client.js';
export * from './lehai/lehai.adapter.js';
export * from './lehai/lehai.purchase.js';
export async function purchaseDisabled(_request: SupplierPurchaseRequest): Promise<never> {
  throw new Error('SUPPLIER_PURCHASE_NOT_CONFIGURED');
}
