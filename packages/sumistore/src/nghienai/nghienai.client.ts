import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import {
  nghienaiErrorEnvelopeSchema,
  nghienaiId,
  nghienaiMeSchema,
  nghienaiOrderCode,
  nghienaiOrderSchema,
  nghienaiOrdersQuerySchema,
  nghienaiPaginationMetaSchema,
  nghienaiProductSchema,
  nghienaiProductsQuerySchema,
} from './nghienai.schema.js';

const BASE = 'https://nghienai.site/api/v1/partner';
const knownCodes = [
  'INVALID_API_KEY',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'PRODUCT_NOT_FOUND',
  'ORDER_NOT_FOUND',
  'INSUFFICIENT_BALANCE',
  'OUT_OF_STOCK',
  'IDEMPOTENCY_CONFLICT',
  'RATE_LIMITED',
  'BAD_REQUEST',
] as const;

export type NghienaiErrorCode =
  | (typeof knownCodes)[number]
  | 'NOT_CONFIGURED'
  | 'INVALID_INPUT'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'HTTP_ERROR'
  | 'INVALID_JSON'
  | 'INVALID_SCHEMA'
  | 'API_FAILURE'
  | 'RESPONSE_TOO_LARGE'
  | 'PAGINATION_INVALID'
  | 'BUSY';

export class NghienaiError extends Error {
  constructor(
    readonly code: NghienaiErrorCode,
    readonly httpStatus: number | null = null,
    readonly supplierOrderCode?: string,
  ) {
    super(`NGHIENAI_${code}`);
    this.name = 'NghienaiError';
  }
}

export type NghienaiClientOptions = {
  apiKey?: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  concurrency?: number;
  log?: (entry: {
    supplierId: 'nghienai';
    method: string;
    endpoint: string;
    status: number | null;
    code: string;
  }) => void;
};

/** Fixed NghienAI partner origin; no redirects, credential URLs, or vendor message leaks. */
export class NghienaiClient {
  private active = 0;
  private waiting = 0;
  private readonly slots: Array<() => void> = [];
  readonly configured: boolean;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly concurrency: number;

  constructor(private readonly options: NghienaiClientOptions = {}) {
    this.configured = Boolean(options.apiKey && !/[\r\n]/.test(options.apiKey));
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.retries = options.maxRetries ?? 2;
    this.concurrency = options.concurrency ?? 2;
    if (
      !Number.isInteger(this.timeoutMs) ||
      this.timeoutMs < 1 ||
      this.timeoutMs > 30000 ||
      !Number.isInteger(this.retries) ||
      this.retries < 0 ||
      this.retries > 3 ||
      !Number.isInteger(this.concurrency) ||
      this.concurrency < 1 ||
      this.concurrency > 4
    )
      throw new NghienaiError('INVALID_INPUT');
  }

  private async bounded<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T> {
    if (this.active >= this.concurrency) {
      if (this.waiting >= 32) throw new NghienaiError('BUSY');
      this.waiting++;
      try {
        await new Promise<void>((resolve, reject) => {
          const ready = () => {
            signal.removeEventListener('abort', abort);
            resolve();
          };
          const abort = () => {
            const index = this.slots.indexOf(ready);
            if (index >= 0) this.slots.splice(index, 1);
            reject(new NghienaiError('TIMEOUT'));
          };
          this.slots.push(ready);
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
        });
      } finally {
        this.waiting--;
      }
    } else this.active++;
    try {
      signal.throwIfAborted();
      return await call();
    } finally {
      const next = this.slots.shift();
      if (next) next();
      else this.active--;
    }
  }

  private async body(response: Response): Promise<unknown> {
    const reader = response.body?.getReader();
    if (!reader) throw new NghienaiError('INVALID_JSON', response.status);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 2_000_000) {
          await reader.cancel();
          throw new NghienaiError('RESPONSE_TOO_LARGE', response.status);
        }
        chunks.push(part.value);
      }
    } finally {
      reader.releaseLock();
    }
    try {
      return JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
      ) as unknown;
    } catch {
      throw new NghienaiError('INVALID_JSON', response.status);
    }
  }

  async request<T>(
    method: 'GET' | 'POST',
    path: '/me' | '/products' | `/products/${number}` | '/orders' | `/orders/${string}`,
    schema: z.ZodType<T>,
    query: Record<string, unknown> = {},
    payload?: unknown,
    headers: Record<string, string> = {},
    signal?: AbortSignal,
    observeStatus?: (status: number) => void,
  ): Promise<T> {
    if (!this.configured) throw new NghienaiError('NOT_CONFIGURED');
    if (
      !/^\/(me|products(?:\/[1-9][0-9]*)?|orders(?:\/MP[A-F0-9]{12})?)$/.test(path) ||
      (method === 'POST' && path !== '/orders')
    )
      throw new NghienaiError('INVALID_INPUT');
    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
      : AbortSignal.timeout(this.timeoutMs);
    return this.bounded(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const url = new URL(`${BASE}${path}`);
          for (const [key, value] of Object.entries(query))
            if (value !== undefined) url.searchParams.set(key, String(value));
          const response = await (this.options.fetchImpl ?? fetch)(url, {
            method,
            redirect: 'error',
            signal: deadline,
            headers: {
              Authorization: `Bearer ${this.options.apiKey!}`,
              accept: 'application/json',
              ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
              ...headers,
            },
            ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
          });
          let rawBody: unknown;
          try {
            rawBody = await this.body(response);
          } catch (error) {
            if (!response.ok && error instanceof NghienaiError && error.code === 'INVALID_JSON')
              throw new NghienaiError('HTTP_ERROR', response.status);
            throw error;
          }
          const errEnv = nghienaiErrorEnvelopeSchema.safeParse(rawBody);
          const identity =
            method === 'POST'
              ? z.object({ data: z.object({ order_code: nghienaiOrderCode }) }).safeParse(rawBody)
              : null;
          const supplierOrderCode = identity?.success ? identity.data.data.order_code : undefined;

          if (!response.ok || errEnv.success) {
            const rawCode = errEnv.success ? errEnv.data.error.code : undefined;
            const mapped =
              knownCodes.find((c) => c === rawCode) ??
              (response.status === 401
                ? 'UNAUTHORIZED'
                : response.status === 402
                  ? 'INSUFFICIENT_BALANCE'
                  : response.status === 403
                    ? 'FORBIDDEN'
                    : response.status === 404
                      ? 'PRODUCT_NOT_FOUND'
                      : response.status === 429
                        ? 'RATE_LIMITED'
                        : response.status === 400
                          ? 'BAD_REQUEST'
                          : !response.ok
                            ? 'HTTP_ERROR'
                            : 'API_FAILURE');
            throw new NghienaiError(mapped, response.status, supplierOrderCode);
          }

          const parsed = schema.safeParse(rawBody);
          if (!parsed.success)
            throw new NghienaiError('INVALID_SCHEMA', response.status, supplierOrderCode);
          observeStatus?.(response.status);
          this.options.log?.({
            supplierId: 'nghienai',
            method,
            endpoint: path.startsWith('/orders/')
              ? '/orders/:order_code'
              : path.startsWith('/products/')
                ? '/products/:id'
                : path,
            status: response.status,
            code: 'OK',
          });
          return parsed.data;
        } catch (error) {
          const safe = deadline.aborted
            ? new NghienaiError('TIMEOUT')
            : error instanceof NghienaiError
              ? error
              : new NghienaiError('NETWORK');
          const retry =
            method === 'GET' &&
            !deadline.aborted &&
            attempt < this.retries &&
            (safe.code === 'NETWORK' || safe.httpStatus === 429 || (safe.httpStatus ?? 0) >= 500);
          if (!retry) {
            this.options.log?.({
              supplierId: 'nghienai',
              method,
              endpoint: path.startsWith('/orders/')
                ? '/orders/:order_code'
                : path.startsWith('/products/')
                  ? '/products/:id'
                  : path,
              status: safe.httpStatus,
              code: safe.code,
            });
            throw safe;
          }
          try {
            await delay(200 * 2 ** attempt, undefined, { signal: deadline });
          } catch {
            throw new NghienaiError('TIMEOUT');
          }
        }
      }
    }, deadline);
  }

  getMe(signal?: AbortSignal) {
    return this.request('GET', '/me', nghienaiMeSchema, {}, undefined, {}, signal);
  }

  listProducts(query: z.input<typeof nghienaiProductsQuerySchema> = {}, signal?: AbortSignal) {
    const parsed = nghienaiProductsQuerySchema.safeParse(query);
    if (!parsed.success) throw new NghienaiError('INVALID_INPUT');
    return this.request(
      'GET',
      '/products',
      z.object({
        success: z.literal(true),
        data: z.array(nghienaiProductSchema).max(200),
        meta: nghienaiPaginationMetaSchema,
      }),
      parsed.data,
      undefined,
      {},
      signal,
    );
  }

  getProduct(id: number, signal?: AbortSignal) {
    if (!nghienaiId.safeParse(id).success) throw new NghienaiError('INVALID_INPUT');
    return this.request(
      'GET',
      `/products/${id}`,
      z.object({ success: z.literal(true), data: nghienaiProductSchema }),
      {},
      undefined,
      {},
      signal,
    ).then((res) => res.data);
  }

  listOrders(query: z.input<typeof nghienaiOrdersQuerySchema> = {}, signal?: AbortSignal) {
    const parsed = nghienaiOrdersQuerySchema.safeParse(query);
    if (!parsed.success) throw new NghienaiError('INVALID_INPUT');
    return this.request(
      'GET',
      '/orders',
      z.object({
        success: z.literal(true),
        data: z.array(nghienaiOrderSchema).max(100),
        meta: nghienaiPaginationMetaSchema,
      }),
      parsed.data,
      undefined,
      {},
      signal,
    );
  }

  getOrder(orderCode: string, signal?: AbortSignal) {
    if (!nghienaiOrderCode.safeParse(orderCode).success) throw new NghienaiError('INVALID_INPUT');
    return this.request(
      'GET',
      `/orders/${orderCode}`,
      z.object({ success: z.literal(true), data: nghienaiOrderSchema }),
      {},
      undefined,
      {},
      signal,
    ).then((res) => {
      if (res.data.order_code !== orderCode) throw new NghienaiError('INVALID_SCHEMA');
      return res.data;
    });
  }

  createOrder(
    payload: {
      product_id: number;
      quantity: number;
      customer_email?: string;
      customer_account?: string;
    },
    idempotencyKey: string,
    signal?: AbortSignal,
    observeStatus?: (status: number) => void,
  ) {
    if (!/^[A-Za-z0-9._:-]{6,128}$/.test(idempotencyKey)) throw new NghienaiError('INVALID_INPUT');
    return this.request(
      'POST',
      '/orders',
      z.object({
        success: z.literal(true),
        replayed: z.boolean().optional(),
        data: nghienaiOrderSchema,
      }),
      {},
      payload,
      { 'Idempotency-Key': idempotencyKey },
      signal,
      observeStatus,
    );
  }
}
