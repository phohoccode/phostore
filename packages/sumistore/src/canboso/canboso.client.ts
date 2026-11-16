import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { beginPerformancePhase } from '@sumistore/config';
import { CanbosoError, safeCanbosoErrorCode } from './canboso.errors.js';
import {
  normalizeCanbosoProducts,
  normalizeCanbosoWallet,
  normalizeCanbosoHistory,
  parseCanbosoJson,
} from './canboso.schema.js';

export const CANBOSO_ORIGIN = 'https://canboso.com';
// There is deliberately no purchase path or generic request method in the runtime client.
export const CANBOSO_PATHS = {
  products: '/api/v2/telegram-buyer/products',
  orders: '/api/v2/telegram-buyer/orders',
  balance: '/api/v2/telegram-buyer/balance',
} as const;
export type CanbosoEndpoint = keyof typeof CANBOSO_PATHS;
export type CanbosoFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;
export interface CanbosoQuotaStore {
  reserve(signal: AbortSignal): Promise<void>;
  penalize(retryAfterMs: number): Promise<void>;
}

/** Source-IP-wide conservative governor across keys/clients within one process. Runtime also uses DB gate. */
export class CanbosoQuotaGovernor {
  private gate: Promise<void> = Promise.resolve();
  private nextAt = 0;
  private blockedUntil = 0;
  private failures = 0;
  constructor(private readonly intervalMs = 2200) {}
  async run<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T> {
    const previous = this.gate;
    let release!: () => void;
    this.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let onAbort!: () => void;
    try {
      signal.throwIfAborted();
      await Promise.race([
        previous,
        new Promise<never>((_resolve, reject) => {
          onAbort = () => reject(new CanbosoError('TIMEOUT_UNKNOWN'));
          signal.addEventListener('abort', onAbort, { once: true });
        }),
      ]);
    } catch (e) {
      void previous.then(release);
      throw e;
    } finally {
      if (onAbort) signal.removeEventListener('abort', onAbort);
    }
    try {
      signal.throwIfAborted();
      if (this.blockedUntil > Date.now())
        throw new CanbosoError('RATE_LIMITED', undefined, 429, this.blockedUntil - Date.now());
      await delay(Math.max(0, this.nextAt - Date.now()), undefined, { signal });
      this.nextAt = Date.now() + this.intervalMs;
      try {
        const result = await call();
        this.failures = 0;
        return result;
      } catch (e) {
        if (e instanceof CanbosoError) {
          if (e.canbosoCode === 'RATE_LIMITED')
            this.blockedUntil = Date.now() + (e.retryAfterMs || 60000);
          if (
            (e.status >= 500 ||
              e.canbosoCode === 'TIMEOUT_UNKNOWN' ||
              e.canbosoCode === 'UNAVAILABLE') &&
            ++this.failures >= 3
          )
            this.blockedUntil = Math.max(this.blockedUntil, Date.now() + 30000);
        }
        throw e;
      }
    } finally {
      release();
    }
  }
}
const processGovernor = new CanbosoQuotaGovernor();
export type CanbosoClientOptions = {
  buyerKey?: string | undefined;
  readOnlyEnabled?: boolean;
  timeoutMs?: number;
  maxBodyBytes?: number;
  maxRetries?: number;
  fetchImpl?: CanbosoFetch;
  governor?: CanbosoQuotaGovernor;
  quotaStore?: CanbosoQuotaStore;
  log?: (entry: Readonly<Record<string, string | number>>) => void;
};
export class CanbosoReadClient {
  private readonly timeoutMs: number;
  private readonly maxBodyBytes: number;
  private readonly maxRetries: number;
  private readonly pending = new Map<string, Promise<unknown>>();
  private authBlocked: CanbosoError | undefined;
  constructor(private readonly options: CanbosoClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 10000;
    this.maxBodyBytes = options.maxBodyBytes ?? 2_000_000;
    this.maxRetries = options.maxRetries ?? 1;
    if (
      !Number.isInteger(this.timeoutMs) ||
      this.timeoutMs < 1 ||
      this.timeoutMs > 30000 ||
      !Number.isInteger(this.maxBodyBytes) ||
      this.maxBodyBytes < 1 ||
      this.maxBodyBytes > 2_000_000 ||
      !Number.isInteger(this.maxRetries) ||
      this.maxRetries < 0 ||
      this.maxRetries > 1
    )
      throw new Error('CANBOSO_CLIENT_LIMIT_INVALID');
  }
  get configured(): boolean {
    return (
      this.options.readOnlyEnabled === true &&
      !!this.options.buyerKey &&
      !/^(replace_me|placeholder|<)/i.test(this.options.buyerKey)
    );
  }
  /** Internal adapter bridge; never logs or serializes the returned secret. */
  get buyerKey(): string {
    return this.options.buyerKey ?? '';
  }
  get purchaseConfigured(): boolean {
    return !!this.options.buyerKey && !/^(replace_me|placeholder|<)/i.test(this.options.buyerKey);
  }
  get fetchImpl(): CanbosoFetch | undefined {
    return this.options.fetchImpl;
  }
  get requestTimeoutMs(): number {
    return this.timeoutMs;
  }
  get requestMaxBodyBytes(): number {
    return this.maxBodyBytes;
  }
  runQuota<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T> {
    if (this.authBlocked) return Promise.reject(this.authBlocked);
    return (this.options.governor ?? processGovernor).run(async () => {
      await this.options.quotaStore?.reserve(signal);
      return call();
    }, signal);
  }
  async penalizeQuota(milliseconds: number): Promise<void> {
    await this.options.quotaStore?.penalize(milliseconds);
  }
  private async body(response: Response): Promise<unknown> {
    if (
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '') ||
      !response.body
    )
      throw new CanbosoError('INVALID_RESPONSE');
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > this.maxBodyBytes) {
          await reader.cancel();
          throw new CanbosoError('INVALID_RESPONSE');
        }
        chunks.push(part.value);
      }
      const buffer = Buffer.concat(chunks, total);
      return parseCanbosoJson(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
    } catch {
      throw new CanbosoError('INVALID_RESPONSE');
    } finally {
      reader.releaseLock();
    }
  }
  private request<T>(
    endpoint: CanbosoEndpoint,
    orderCode: string | undefined,
    normalize: (value: unknown) => T,
    signal?: AbortSignal,
  ): Promise<T> {
    if (!this.configured) return Promise.reject(new CanbosoError('NOT_CONFIGURED'));
    if (this.authBlocked) return Promise.reject(this.authBlocked);
    const identity = `${endpoint}:${orderCode ?? ''}`;
    const current = this.pending.get(identity);
    if (current) return current as Promise<T>;
    const task = this.get(endpoint, orderCode, normalize, signal).finally(() =>
      this.pending.delete(identity),
    );
    this.pending.set(identity, task);
    return task;
  }
  private async get<T>(
    endpoint: CanbosoEndpoint,
    orderCode: string | undefined,
    normalize: (value: unknown) => T,
    callerSignal?: AbortSignal,
  ): Promise<T> {
    const deadline = AbortSignal.timeout(30000);
    const budget = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
    for (let attempt = 0; ; attempt++) {
      try {
        return await (this.options.governor ?? processGovernor).run(async () => {
          await this.options.quotaStore?.reserve(budget);
          const startedAt = Date.now(),
            requestId = randomUUID(),
            finish = beginPerformancePhase('supplierHttp');
          let outcome = 'unavailable',
            retryAfter = 0;
          const timeout = AbortSignal.timeout(this.timeoutMs),
            signal = AbortSignal.any([budget, timeout]);
          try {
            const url = new URL(CANBOSO_PATHS[endpoint], CANBOSO_ORIGIN);
            if (endpoint === 'orders') {
              if (orderCode) url.searchParams.set('orderCode', orderCode);
            } else url.searchParams.set('key', this.options.buyerKey!);
            const response = await (this.options.fetchImpl ?? fetch)(url, {
              method: 'GET',
              redirect: 'error',
              signal,
              headers: {
                accept: 'application/json',
                ...(endpoint === 'orders' ? { 'x-buyer-key': this.options.buyerKey! } : {}),
              },
            });
            if (!response.ok) {
              const documentedCode = safeCanbosoErrorCode(
                await this.body(response).catch(() => null),
              );
              if (response.status === 429) {
                const raw = response.headers.get('retry-after'),
                  n = raw !== null && /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
                // Never shorten a server penalty. Unrepresentable waits fail closed.
                retryAfter =
                  n > 0
                    ? Math.min(Math.ceil(n * 1000), Number.MAX_SAFE_INTEGER - Date.now())
                    : 60000;
                await this.options.quotaStore?.penalize(retryAfter);
                throw new CanbosoError('RATE_LIMITED', undefined, 429, retryAfter, documentedCode);
              }
              if (response.status === 401) {
                this.authBlocked = new CanbosoError('AUTH_FAILED', undefined, response.status);
                throw this.authBlocked;
              }
              if (response.status === 403) {
                this.authBlocked = new CanbosoError('FORBIDDEN', undefined, response.status);
                throw this.authBlocked;
              }
              if (response.status === 404)
                throw new CanbosoError('NOT_FOUND', undefined, response.status, 0, documentedCode);
              if (response.status === 409)
                throw new CanbosoError('CONFLICT', undefined, response.status);
              if (response.status === 400)
                throw new CanbosoError(
                  'INVALID_INPUT',
                  undefined,
                  response.status,
                  0,
                  documentedCode,
                );
              throw new CanbosoError('UNAVAILABLE', undefined, response.status, 0, documentedCode);
            }
            const data = normalize(await this.body(response));
            outcome = 'ok';
            finish(true);
            return data;
          } catch (e) {
            finish(false);
            const safe = signal.aborted
              ? new CanbosoError('TIMEOUT_UNKNOWN')
              : e instanceof CanbosoError
                ? e
                : new CanbosoError('UNAVAILABLE');
            outcome = safe.canbosoCode;
            throw safe;
          } finally {
            // No URL, auth, vendor message, payload or error cause can reach this event.
            this.options.log?.({
              supplier_id: 'canboso',
              endpoint,
              request_id: requestId,
              retry_after: retryAfter,
              latency_ms: Date.now() - startedAt,
              outcome,
            });
          }
        }, budget);
      } catch (e) {
        const safe =
          e instanceof CanbosoError
            ? e
            : new CanbosoError(budget.aborted ? 'TIMEOUT_UNKNOWN' : 'UNAVAILABLE');
        // 429/auth/schema are returned immediately. Later requests respect the persisted cooldown.
        if (
          budget.aborted ||
          attempt >= this.maxRetries ||
          !(
            safe.status >= 500 ||
            safe.canbosoCode === 'TIMEOUT_UNKNOWN' ||
            (safe.canbosoCode === 'UNAVAILABLE' && safe.status === 0)
          )
        )
          throw safe;
        await delay(500 * 2 ** attempt + Math.floor(Math.random() * 250), undefined, {
          signal: budget,
        }).catch(() => {
          throw new CanbosoError('TIMEOUT_UNKNOWN');
        });
      }
    }
  }
  async products(signal?: AbortSignal) {
    return this.request('products', undefined, normalizeCanbosoProducts, signal);
  }
  async balance(signal?: AbortSignal) {
    return this.request('balance', undefined, normalizeCanbosoWallet, signal);
  }
  async orders(orderCode?: string, signal?: AbortSignal) {
    const normalizedOrderCode = orderCode?.trim();
    if (
      orderCode !== undefined &&
      (!normalizedOrderCode || !/^[A-Za-z0-9_-]{1,100}$/.test(normalizedOrderCode))
    )
      throw new CanbosoError('INVALID_INPUT');
    const rows = await this.request('orders', normalizedOrderCode, normalizeCanbosoHistory, signal);
    if (normalizedOrderCode && rows.length === 0)
      throw new CanbosoError('NOT_FOUND', undefined, 404);
    if (
      normalizedOrderCode &&
      (rows.length > 1 ||
        rows.some((x) => x.supplierOrderId?.toLowerCase() !== normalizedOrderCode.toLowerCase()))
    )
      throw new CanbosoError('INVALID_RESPONSE');
    return rows;
  }
}
