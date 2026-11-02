import { z } from 'zod';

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
export type SupplierPurchaseRequest = { productId: string; quantity: number; partnerRef: string };
export type SupplierAdapter = SupplierReadAdapter & {
  purchase(request: SupplierPurchaseRequest): Promise<never>;
};
export type SupplierClientOptions = {
  liveReadOnly: true;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  maxBodyBytes?: number;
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
  return new TextDecoder().decode(merged);
}

/** Partner v1 GET client. It deliberately has no POST method. */
export class SumistoreClient {
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly maxBodyBytes: number;
  constructor(private readonly options: SupplierClientOptions) {
    if (options.liveReadOnly !== true) throw new Error('live read-only consent is required');
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.maxBodyBytes = options.maxBodyBytes ?? 2_000_000;
    if (!options.apiKey) throw new Error('SUMISTORE_PARTNER_API_KEY is missing');
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > 60000)
      throw new Error('supplier timeout must be 1..60000');
  }
  private async get(endpoint: SupplierEndpoint): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(new URL(SUPPLIER_PATHS[endpoint], SUPPLIER_ORIGIN), {
        method: 'GET',
        redirect: 'error',
        signal: controller.signal,
        headers: { 'X-Partner-API-Key': this.options.apiKey, accept: 'application/json' },
      });
      const body = await readBounded(response, this.maxBodyBytes);
      if (!response.ok)
        throw new SupplierHttpError(
          response.status,
          response.status === 401 ? 'unauthorized' : `http_${response.status}`,
        );
      try {
        return body ? JSON.parse(body) : null;
      } catch {
        throw new SupplierHttpError(response.status, 'invalid_json');
      }
    } catch (error) {
      if (error instanceof SupplierHttpError) throw error;
      if (error instanceof Error && error.name === 'AbortError')
        throw new SupplierHttpError(0, 'timeout');
      throw new SupplierHttpError(0, 'network_error');
    } finally {
      clearTimeout(timer);
    }
  }
  products(): Promise<unknown> {
    return this.get('products');
  }
  categories(): Promise<unknown> {
    return this.get('categories');
  }
  balance(): Promise<unknown> {
    return this.get('balance');
  }
  orders(): Promise<unknown> {
    return this.get('orders');
  }
  purchase(request: SupplierPurchaseRequest): Promise<never> {
    return purchaseDisabled(request);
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
export const supplierProductShape = z.record(z.unknown());
export type SupplierProduct = z.infer<typeof supplierProductShape>;

export function createSupplierAdapter(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: FetchLike,
): SupplierAdapter {
  if (env.LIVE_READ_ONLY_CONSENT !== 'true')
    throw new Error('Live read-only calls require LIVE_READ_ONLY_CONSENT=true');
  if (!env.SUMISTORE_PARTNER_API_KEY || /^replace_me/i.test(env.SUMISTORE_PARTNER_API_KEY))
    throw new Error('SUMISTORE_PARTNER_API_KEY is missing');
  if (env.SUMISTORE_BASE_URL && env.SUMISTORE_BASE_URL.replace(/\/$/, '') !== SUPPLIER_ORIGIN)
    throw new Error('Unapproved supplier origin');
  return new SumistoreClient({
    liveReadOnly: true,
    apiKey: env.SUMISTORE_PARTNER_API_KEY,
    timeoutMs: Number(env.SUMISTORE_REQUEST_TIMEOUT_MS ?? 10000),
    ...(fetchImpl ? { fetchImpl } : {}),
  });
}
export async function purchaseDisabled(_request: SupplierPurchaseRequest): Promise<never> {
  throw new Error('P01_LIVE_PURCHASE_DISABLED');
}
