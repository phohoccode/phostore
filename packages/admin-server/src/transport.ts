import { randomUUID } from 'node:crypto';
import {
  createPerformanceTrace,
  measurePerformancePhase,
  performanceSummary,
  runWithPerformanceTrace,
} from '@sumistore/config';
import {
  AdminServerApiError,
  AdminServerAuthError,
  normalizeSession,
  requireAdmin,
  type AdminSession,
  type AdminSessionSource,
} from './auth.js';
import {
  validateOrigin,
  safePublishReasonCodes,
  retryAfter,
  isRetryableStatus,
  sleep,
} from './transport-policy.js';

export type AdminServerClientOptions = {
  apiOrigin: string;
  session: AdminSessionSource;
  /** Correlation ID supplied by the BFF for a single request chain. */
  requestId?: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxGetRetries?: number;
};
type Envelope<T> = { data: T; requestId?: string };
type ErrorBody = {
  error?: { code?: unknown; reasonCodes?: unknown; retryAfterSeconds?: unknown } | string;
  requestId?: unknown;
};

/** Internal server-only transport. Public callers receive finite domain methods through the facade. */
export class AdminServerTransport {
  private readonly origin: URL;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxGetRetries: number;
  constructor(private readonly options: AdminServerClientOptions) {
    this.origin = validateOrigin(options.apiOrigin);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.maxGetRetries = options.maxGetRetries ?? 1;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 250 || this.timeoutMs > 30000)
      throw new Error('ADMIN_API_TIMEOUT_INVALID');
    if (!Number.isInteger(this.maxGetRetries) || this.maxGetRetries < 0 || this.maxGetRetries > 2)
      throw new Error('ADMIN_API_RETRY_INVALID');
    if (options.requestId !== undefined && !/^[A-Za-z0-9_-]{8,64}$/.test(options.requestId))
      throw new Error('ADMIN_REQUEST_ID_INVALID');
  }
  async request<T>(
    method: 'GET' | 'PATCH' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    session?: AdminSession,
    body?: unknown,
    timeoutMs = this.timeoutMs,
    raw?: { body?: Uint8Array; contentType?: string; ifMatch?: string },
  ): Promise<T> {
    const trace = createPerformanceTrace(this.options.requestId ?? randomUUID());
    try {
      return await runWithPerformanceTrace(trace, () =>
        measurePerformancePhase('bffApi', () =>
          this.requestInternal<T>(method, path, trace.correlationId, session, body, timeoutMs, raw),
        ),
      );
    } finally {
      console.info(
        JSON.stringify({
          service: 'admin-bff',
          event: 'request.completed',
          correlationId: trace.correlationId,
          ...performanceSummary(trace),
        }),
      );
    }
  }
  private async requestInternal<T>(
    method: 'GET' | 'PATCH' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    correlationId: string,
    session: AdminSession | undefined,
    body: unknown,
    timeoutMs: number,
    raw?: { body?: Uint8Array; contentType?: string; ifMatch?: string },
  ): Promise<T> {
    let current = session ?? (await requireAdmin(this.options.session));
    const url = new URL(path.replace(/^\//, ''), `${this.origin.toString().replace(/\/$/, '')}/`);
    const attempts = method === 'GET' ? this.maxGetRetries + 1 : 1;
    let refreshed = false;
    for (let attempt = 0; attempt < attempts; attempt++) {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            accept: 'application/json',
            authorization: `Bearer ${current.accessToken}`,
            'x-request-id': correlationId,
            ...(raw?.contentType
              ? { 'content-type': raw.contentType }
              : body === undefined
                ? {}
                : { 'content-type': 'application/json' }),
            ...(raw?.ifMatch ? { 'if-match': raw.ifMatch } : {}),
          },
          ...(raw?.body !== undefined
            ? { body: new Uint8Array(raw.body) }
            : body === undefined
              ? {}
              : { body: JSON.stringify(body) }),
        });
      } catch {
        if (method === 'GET' && attempt + 1 < attempts) {
          await sleep(100 * (attempt + 1));
          continue;
        }
        throw new AdminServerApiError('ADMIN_NETWORK_ERROR', 503, null);
      }
      if (response.ok) {
        try {
          const candidate: unknown = await response.json();
          if (!candidate || typeof candidate !== 'object' || !('data' in candidate)) {
            const record =
              candidate && typeof candidate === 'object'
                ? (candidate as Record<string, unknown>)
                : {};
            const requestId = typeof record.requestId === 'string' ? record.requestId : null;
            throw new AdminServerApiError('ADMIN_INVALID_RESPONSE', 502, requestId);
          }
          return (candidate as Envelope<T>).data;
        } catch (error) {
          if (error instanceof AdminServerApiError) throw error;
          throw new AdminServerApiError('ADMIN_INVALID_RESPONSE', 502, null);
        }
      }
      if (
        response.status === 401 &&
        method === 'GET' &&
        !refreshed &&
        this.options.session.refresh
      ) {
        refreshed = true;
        const next = normalizeSession(await this.options.session.refresh());
        if (next) {
          current = next;
          continue;
        }
      }
      if (method === 'GET' && isRetryableStatus(response.status) && attempt + 1 < attempts) {
        await sleep(retryAfter(response.headers.get('retry-after')) || 100 * (attempt + 1));
        continue;
      }
      let parsed: ErrorBody = {};
      try {
        parsed = (await response.json()) as ErrorBody;
      } catch {
        /* Safe generic error below. */
      }
      const error = typeof parsed.error === 'string' ? parsed.error : parsed.error?.code;
      const reasonCodes =
        error === 'PUBLISH_VALIDATION_FAILED' &&
        typeof parsed.error === 'object' &&
        parsed.error !== null
          ? safePublishReasonCodes(parsed.error.reasonCodes)
          : [];
      const retryAfterSeconds =
        typeof parsed.error === 'object' &&
        parsed.error !== null &&
        typeof parsed.error.retryAfterSeconds === 'number' &&
        Number.isFinite(parsed.error.retryAfterSeconds)
          ? Math.max(0, Math.min(86400, Math.ceil(parsed.error.retryAfterSeconds)))
          : 0;
      if (response.status === 401)
        throw new AdminServerAuthError(
          typeof parsed.requestId === 'string' ? parsed.requestId : null,
        );
      throw new AdminServerApiError(
        typeof error === 'string' && /^[A-Z0-9_]{1,80}$/.test(error)
          ? error
          : 'ADMIN_REQUEST_FAILED',
        response.status,
        typeof parsed.requestId === 'string' ? parsed.requestId : null,
        reasonCodes,
        retryAfterSeconds,
      );
    }
    throw new AdminServerApiError('ADMIN_REQUEST_FAILED', 503, null);
  }
  async get<T>(path: string): Promise<T> {
    return this.request('GET', path);
  }
}
