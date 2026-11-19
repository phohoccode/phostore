import { errorFromResponse } from './admin-feedback';

export type AdminRequestOptions = {
  signal?: AbortSignal;
};

type QueryClientOptions = {
  basePath?: string;
  csrfToken?: string | null;
  timeoutMs?: number;
};

/** Shared admin transport: CSRF, abort/timeout, response envelopes and errors. */
export class AdminQueryClient {
  private readonly basePath: string;
  private readonly csrfToken: string | null;
  private readonly timeoutMs: number;

  constructor(options: QueryClientOptions = {}) {
    this.basePath = options.basePath ?? '/api/admin';
    this.csrfToken = options.csrfToken || null;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  async request<T>(subPath: string, options: RequestInit = {}, timeoutMs = this.timeoutMs): Promise<T> {
    const headers = new Headers(options.headers || {});
    if (!headers.has('content-type') && !(options.body instanceof Blob)) {
      headers.set('content-type', 'application/json');
    }
    headers.set('accept', 'application/json');
    if (
      this.csrfToken &&
      options.method &&
      ['POST', 'PATCH', 'PUT', 'DELETE'].includes(options.method.toUpperCase())
    ) {
      headers.set('x-csrf-token', this.csrfToken);
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const abortRequest = () => controller.abort();
    options.signal?.addEventListener('abort', abortRequest, { once: true });
    if (options.signal?.aborted) abortRequest();

    let response: Response;
    let bodyText: string;
    try {
      response = await fetch(`${this.basePath}/${subPath}`, {
        ...options,
        signal: controller.signal,
        credentials: 'same-origin',
        headers,
        cache: 'no-store',
      });
      bodyText = await response.text();
    } catch (error: unknown) {
      if (timedOut) {
        throw errorFromResponse(new DOMException('Request timed out', 'TimeoutError'), 0);
      }
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw errorFromResponse(error, 0);
    } finally {
      clearTimeout(timeoutHandle);
      options.signal?.removeEventListener('abort', abortRequest);
    }

    let json: unknown = null;
    try {
      json = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      // The response is validated below and reported as malformed when needed.
    }
    if (!response.ok || (json && typeof json === 'object' && 'error' in json && json.error)) {
      throw errorFromResponse(
        json,
        response.status,
        response.headers.get('x-request-id') ?? undefined,
      );
    }
    if (!json || typeof json !== 'object') {
      throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
    }
    const envelope = json as { data?: unknown };
    return (envelope.data !== undefined ? envelope.data : json) as T;
  }

  get<T>(subPath: string, options?: AdminRequestOptions): Promise<T> {
    return this.request<T>(subPath, { signal: options?.signal });
  }

  post<T>(subPath: string, body: unknown = {}, options?: AdminRequestOptions): Promise<T> {
    return this.request<T>(subPath, {
      method: 'POST',
      body: JSON.stringify(body),
      signal: options?.signal,
    });
  }

  patch<T>(subPath: string, body: unknown, options?: AdminRequestOptions): Promise<T> {
    return this.request<T>(subPath, {
      method: 'PATCH',
      body: JSON.stringify(body),
      signal: options?.signal,
    });
  }

  put<T>(
    subPath: string,
    body: BodyInit,
    headers: HeadersInit,
    options?: AdminRequestOptions,
  ): Promise<T> {
    return this.request<T>(subPath, { method: 'PUT', body, headers, signal: options?.signal });
  }

  delete<T>(subPath: string, headers?: HeadersInit, options?: AdminRequestOptions): Promise<T> {
    return this.request<T>(subPath, { method: 'DELETE', headers, signal: options?.signal });
  }
}
