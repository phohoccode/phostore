import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import {
  LEHAI_API_ERROR_CODES,
  lehaiBuyerBalanceResponseSchema,
  lehaiBuyerProductsResponseSchema,
  lehaiBuyerPurchaseResponseSchema,
  lehaiChatGptBusinessOrderResponseSchema,
  lehaiErrorEnvelopeSchema,
  lehaiIdempotencyKeySchema,
  lehaiOrderCodeSchema,
  lehaiProductIdSchema,
  type LehaiApiErrorCode,
} from './lehai.schema.js';

const BASE = 'https://api.lehaipremium.me';
const PREFIX = '/api/telegram-buyer';

export type LehaiErrorCode =
  | LehaiApiErrorCode
  | 'NOT_CONFIGURED'
  | 'INVALID_INPUT'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'HTTP_ERROR'
  | 'INVALID_JSON'
  | 'INVALID_SCHEMA'
  | 'API_FAILURE'
  | 'RESPONSE_TOO_LARGE'
  | 'BUSY';

export class LehaiError extends Error {
  constructor(
    readonly code: LehaiErrorCode,
    readonly httpStatus: number | null = null,
    readonly retryAfterMs = 0,
    readonly supplierOrderCode?: string,
  ) {
    super(`LEHAI_${code}`);
    this.name = 'LehaiError';
  }
}

export type LehaiClientOptions = {
  apiKey?: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  concurrency?: number;
  log?: (entry: {
    supplierId: 'lehai';
    method: string;
    endpoint: string;
    status: number | null;
    code: string;
  }) => void;
};

function parseRetryAfterMs(header: string | null): number {
  if (!header) return 0;
  const trimmed = header.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(Math.ceil(seconds * 1000), 300000);
  }
  return 0;
}

function logEndpoint(path: string): string {
  return path.startsWith(`${PREFIX}/chatgpt-business/orders/`)
    ? `${PREFIX}/chatgpt-business/orders/:order_code`
    : path;
}

/** Fixed LeHai Premium Buyer API origin; X-API-Key header only, no redirects or vendor detail leaks. */
export class LehaiClient {
  private active = 0;
  private waiting = 0;
  private readonly slots: Array<() => void> = [];
  readonly configured: boolean;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly concurrency: number;

  constructor(private readonly options: LehaiClientOptions = {}) {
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
      throw new LehaiError('INVALID_INPUT');
  }

  private async bounded<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T> {
    if (this.active >= this.concurrency) {
      if (this.waiting >= 32) throw new LehaiError('BUSY');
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
            reject(new LehaiError('TIMEOUT'));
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
    if (!reader) throw new LehaiError('INVALID_JSON', response.status);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 2_000_000) {
          await reader.cancel();
          throw new LehaiError('RESPONSE_TOO_LARGE', response.status);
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
      throw new LehaiError('INVALID_JSON', response.status);
    }
  }

  async request<T>(
    method: 'GET' | 'POST',
    path:
      | '/api/telegram-buyer/products'
      | '/api/telegram-buyer/balance'
      | '/api/telegram-buyer/purchase'
      | '/api/telegram-buyer/chatgpt-business/orders'
      | `/api/telegram-buyer/chatgpt-business/orders/${string}`,
    schema: z.ZodType<T>,
    payload?: unknown,
    signal?: AbortSignal,
    observeStatus?: (status: number) => void,
  ): Promise<T> {
    if (!this.configured) throw new LehaiError('NOT_CONFIGURED');
    if (
      !/^\/api\/telegram-buyer\/(products|balance|purchase|chatgpt-business\/orders(?:\/[A-Za-z0-9._:-]{1,128})?)$/.test(
        path,
      ) ||
      (method === 'POST' &&
        path !== `${PREFIX}/purchase` &&
        path !== `${PREFIX}/chatgpt-business/orders`)
    )
      throw new LehaiError('INVALID_INPUT');

    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
      : AbortSignal.timeout(this.timeoutMs);

    return this.bounded(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const url = new URL(`${BASE}${path}`);
          const response = await (this.options.fetchImpl ?? fetch)(url, {
            method,
            redirect: 'error',
            signal: deadline,
            headers: {
              'X-API-Key': this.options.apiKey!,
              accept: 'application/json',
              ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
            },
            ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
          });

          const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
          const headerCode = response.headers.get('x-error-code')?.trim();

          let rawBody: unknown;
          try {
            rawBody = await this.body(response);
          } catch (error) {
            if (!response.ok && error instanceof LehaiError && error.code === 'INVALID_JSON') {
              const fallbackCode =
                LEHAI_API_ERROR_CODES.find((c) => c === headerCode) ??
                (response.status === 429 ? 'RATE_LIMIT_EXCEEDED' : 'HTTP_ERROR');
              throw new LehaiError(fallbackCode, response.status, retryAfterMs);
            }
            throw error;
          }

          const errEnv = lehaiErrorEnvelopeSchema.safeParse(rawBody);
          const identity =
            method === 'POST'
              ? z.object({ orderCode: lehaiOrderCodeSchema }).safeParse(rawBody)
              : null;
          const supplierOrderCode = identity?.success ? identity.data.orderCode : undefined;

          if (!response.ok || errEnv.success) {
            const rawCode = errEnv.success ? errEnv.data.errorCode : headerCode;
            const mapped: LehaiErrorCode =
              LEHAI_API_ERROR_CODES.find((c) => c === rawCode) ??
              (response.status === 401
                ? 'INVALID_API_KEY'
                : response.status === 403
                  ? 'API_KEY_SCOPE_DENIED'
                  : response.status === 404
                    ? 'ORDER_NOT_FOUND'
                    : response.status === 422
                      ? 'INVALID_REQUEST'
                      : response.status === 423
                        ? 'WALLET_FROZEN'
                        : response.status === 429
                          ? 'RATE_LIMIT_EXCEEDED'
                          : response.status === 503
                            ? 'PURCHASE_TEMPORARILY_UNAVAILABLE'
                            : !response.ok
                              ? 'HTTP_ERROR'
                              : 'API_FAILURE');
            throw new LehaiError(mapped, response.status, retryAfterMs, supplierOrderCode);
          }

          const parsed = schema.safeParse(rawBody);
          if (!parsed.success)
            throw new LehaiError('INVALID_SCHEMA', response.status, 0, supplierOrderCode);
          observeStatus?.(response.status);
          this.options.log?.({
            supplierId: 'lehai',
            method,
            endpoint: logEndpoint(path),
            status: response.status,
            code: 'OK',
          });
          return parsed.data;
        } catch (error) {
          const safe = deadline.aborted
            ? new LehaiError('TIMEOUT')
            : error instanceof LehaiError
              ? error
              : new LehaiError('NETWORK');
          const retry =
            method === 'GET' &&
            !deadline.aborted &&
            attempt < this.retries &&
            (safe.code === 'NETWORK' || safe.httpStatus === 429 || (safe.httpStatus ?? 0) >= 500);
          if (!retry) {
            this.options.log?.({
              supplierId: 'lehai',
              method,
              endpoint: logEndpoint(path),
              status: safe.httpStatus,
              code: safe.code,
            });
            throw safe;
          }
          const backoffMs =
            safe.retryAfterMs > 0 ? Math.min(safe.retryAfterMs, 5000) : 200 * 2 ** attempt;
          try {
            await delay(backoffMs, undefined, { signal: deadline });
          } catch {
            throw new LehaiError('TIMEOUT');
          }
        }
      }
    }, deadline);
  }

  listProducts(signal?: AbortSignal) {
    return this.request('GET', `${PREFIX}/products`, lehaiBuyerProductsResponseSchema, undefined, signal);
  }

  getBalance(signal?: AbortSignal) {
    return this.request('GET', `${PREFIX}/balance`, lehaiBuyerBalanceResponseSchema, undefined, signal);
  }

  createPurchase(
    payload: {
      product_id: string;
      quantity: number;
      idempotency_key: string;
      customer_email?: string;
    },
    signal?: AbortSignal,
    observeStatus?: (status: number) => void,
  ) {
    if (
      !lehaiProductIdSchema.safeParse(payload.product_id).success ||
      !lehaiIdempotencyKeySchema.safeParse(payload.idempotency_key).success ||
      !Number.isSafeInteger(payload.quantity) ||
      payload.quantity < 1 ||
      payload.quantity > 1000
    )
      throw new LehaiError('INVALID_INPUT');
    return this.request(
      'POST',
      `${PREFIX}/purchase`,
      lehaiBuyerPurchaseResponseSchema,
      payload,
      signal,
      observeStatus,
    );
  }

  createChatGptBusinessOrder(
    payload: {
      product_id: string;
      emails: string[];
      idempotency_key: string;
    },
    signal?: AbortSignal,
    observeStatus?: (status: number) => void,
  ) {
    if (
      !lehaiProductIdSchema.safeParse(payload.product_id).success ||
      !lehaiIdempotencyKeySchema.safeParse(payload.idempotency_key).success ||
      payload.emails.length < 1 ||
      payload.emails.length > 1000
    )
      throw new LehaiError('INVALID_INPUT');
    return this.request(
      'POST',
      `${PREFIX}/chatgpt-business/orders`,
      lehaiChatGptBusinessOrderResponseSchema,
      payload,
      signal,
      observeStatus,
    );
  }

  getChatGptBusinessOrder(orderCode: string, signal?: AbortSignal) {
    if (!lehaiOrderCodeSchema.safeParse(orderCode).success) throw new LehaiError('INVALID_INPUT');
    return this.request(
      'GET',
      `${PREFIX}/chatgpt-business/orders/${orderCode}`,
      lehaiChatGptBusinessOrderResponseSchema,
      undefined,
      signal,
    ).then((res) => {
      if (res.orderCode !== orderCode) throw new LehaiError('INVALID_SCHEMA');
      return res;
    });
  }
}
