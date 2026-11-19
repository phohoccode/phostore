import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import {
  vuaviaEnvelopeSchema,
  vuaviaId,
  vuaviaOrderSchema,
  vuaviaOrderSummarySchema,
  vuaviaOrdersQuery,
  vuaviaPageSchema,
  vuaviaProductSchema,
  vuaviaProductsQuery,
} from './vuavia.schema.js';

const BASE = 'https://api.vuavia.io/api/v2';
const knownCodes = [
  'UNAUTHORIZED',
  'INSUFFICIENT_BALANCE',
  'OUT_OF_STOCK',
  'NOT_FOUND',
  'BAD_REQUEST',
] as const;
export type VuaviaErrorCode =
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
export class VuaviaError extends Error {
  constructor(
    readonly code: VuaviaErrorCode,
    readonly httpStatus: number | null = null,
    readonly supplierOrderCode?: string,
  ) {
    super(`VUAVIA_${code}`);
    this.name = 'VuaviaError';
  }
}
export type VuaviaClientOptions = {
  apiKey?: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  concurrency?: number;
  log?: (entry: {
    supplierId: 'vuavia';
    method: string;
    endpoint: string;
    status: number | null;
    code: string;
  }) => void;
};

/** Fixed origin; no redirects, credential URLs, vendor bodies or messages in errors/logs. */
export class VuaviaClient {
  private active = 0;
  private waiting = 0;
  private readonly slots: Array<() => void> = [];
  readonly configured: boolean;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly concurrency: number;
  constructor(private readonly options: VuaviaClientOptions = {}) {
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
      throw new VuaviaError('INVALID_INPUT');
  }

  private async bounded<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T> {
    if (this.active >= this.concurrency) {
      if (this.waiting >= 32) throw new VuaviaError('BUSY');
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
            reject(new VuaviaError('TIMEOUT'));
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
    if (!reader) throw new VuaviaError('INVALID_JSON', response.status);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 2_000_000) {
          await reader.cancel();
          throw new VuaviaError('RESPONSE_TOO_LARGE', response.status);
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
      throw new VuaviaError('INVALID_JSON', response.status);
    }
  }

  /** POST is a single attempt. Only the durable Worker boundary may call it. */
  async request<T>(
    method: 'GET' | 'POST',
    path: '/wallet/balance' | '/products' | '/orders' | `/orders/${number}`,
    schema: z.ZodType<T>,
    query: Record<string, unknown> = {},
    payload?: unknown,
    signal?: AbortSignal,
    observeStatus?: (status: number) => void,
  ): Promise<T> {
    if (!this.configured) throw new VuaviaError('NOT_CONFIGURED');
    if (
      !/^\/(wallet\/balance|products|orders(?:\/[1-9][0-9]*)?)$/.test(path) ||
      (method === 'POST' && path !== '/orders')
    )
      throw new VuaviaError('INVALID_INPUT');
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
              'X-Api-Key': this.options.apiKey!,
              accept: 'application/json',
              ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
            },
            ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
          });
          let body: unknown;
          try {
            body = await this.body(response);
          } catch (error) {
            if (!response.ok && error instanceof VuaviaError && error.code === 'INVALID_JSON')
              throw new VuaviaError('HTTP_ERROR', response.status);
            throw error;
          }
          const envelope = vuaviaEnvelopeSchema.safeParse(body);
          // Preserve an explicit vendor reference even when the surrounding envelope is invalid.
          const identity =
            method === 'POST'
              ? z.object({ data: z.object({ id: vuaviaId }) }).safeParse(body)
              : null;
          const supplierOrderCode = identity?.success ? String(identity.data.data.id) : undefined;
          if (!response.ok || (envelope.success && !envelope.data.success)) {
            const raw = envelope.success ? envelope.data.error?.code : undefined;
            const code = knownCodes.find((code) => code === raw);
            throw new VuaviaError(
              code ?? (!response.ok ? 'HTTP_ERROR' : 'API_FAILURE'),
              response.status,
              supplierOrderCode,
            );
          }
          if (!envelope.success)
            throw new VuaviaError('INVALID_SCHEMA', response.status, supplierOrderCode);
          const parsed = schema.safeParse(envelope.data.data);
          if (!parsed.success)
            throw new VuaviaError('INVALID_SCHEMA', response.status, supplierOrderCode);
          observeStatus?.(response.status);
          this.options.log?.({
            supplierId: 'vuavia',
            method,
            endpoint: path.startsWith('/orders/') ? '/orders/:id' : path,
            status: response.status,
            code: 'OK',
          });
          return parsed.data;
        } catch (error) {
          const safe = deadline.aborted
            ? new VuaviaError('TIMEOUT')
            : error instanceof VuaviaError
              ? error
              : new VuaviaError('NETWORK');
          const retry =
            method === 'GET' &&
            !deadline.aborted &&
            attempt < this.retries &&
            (safe.code === 'NETWORK' || safe.httpStatus === 429 || (safe.httpStatus ?? 0) >= 500);
          if (!retry) {
            this.options.log?.({
              supplierId: 'vuavia',
              method,
              endpoint: path.startsWith('/orders/') ? '/orders/:id' : path,
              status: safe.httpStatus,
              code: safe.code,
            });
            throw safe;
          }
          try {
            await delay(200 * 2 ** attempt, undefined, { signal: deadline });
          } catch {
            throw new VuaviaError('TIMEOUT');
          }
        }
      }
    }, deadline);
  }

  getWalletBalance(signal?: AbortSignal) {
    return this.request(
      'GET',
      '/wallet/balance',
      z.object({ balance: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER) }),
      {},
      undefined,
      signal,
    );
  }
  listProducts(query: z.input<typeof vuaviaProductsQuery> = {}, signal?: AbortSignal) {
    const parsed = vuaviaProductsQuery.safeParse(query);
    if (!parsed.success) throw new VuaviaError('INVALID_INPUT');
    return this.request(
      'GET',
      '/products',
      vuaviaPageSchema(vuaviaProductSchema, true),
      parsed.data,
      undefined,
      signal,
    );
  }
  listOrders(query: z.input<typeof vuaviaOrdersQuery> = {}, signal?: AbortSignal) {
    const parsed = vuaviaOrdersQuery.safeParse(query);
    if (!parsed.success) throw new VuaviaError('INVALID_INPUT');
    return this.request(
      'GET',
      '/orders',
      vuaviaPageSchema(vuaviaOrderSummarySchema),
      parsed.data,
      undefined,
      signal,
    );
  }
  getOrder(id: number, signal?: AbortSignal) {
    if (!vuaviaId.safeParse(id).success) throw new VuaviaError('INVALID_INPUT');
    return this.request('GET', `/orders/${id}`, vuaviaOrderSchema, {}, undefined, signal).then(
      (order) => {
        if (order.id !== id) throw new VuaviaError('INVALID_SCHEMA');
        return order;
      },
    );
  }
}
