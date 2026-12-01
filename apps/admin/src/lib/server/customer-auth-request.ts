import { customerRedirectUrl } from './customer-web-url';

const MAX_AUTH_BODY_BYTES = 16_384;
export const CUSTOMER_PROXY_MAX_BODY_BYTES = 64 * 1024;

/** Browser POSTs must originate at the configured public site, even behind a proxy. */
export function assertCustomerAuthOrigin(request: Request): void {
  if (process.env.NODE_ENV === 'production' && !process.env.CUSTOMER_WEB_BASE_URL)
    throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  const expected = customerRedirectUrl('/', request.url).origin;
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (origin !== expected || (site !== null && site !== 'same-origin'))
    throw new Error('ORIGIN_INVALID');
}

/** Stream-bounded JSON request text reader protecting Next BFF routes from oversized bodies. */
export async function readBoundedCustomerBody(
  request: Request,
  maxBytes = MAX_AUTH_BODY_BYTES,
): Promise<string> {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    throw new Error('INVALID_CONTENT_TYPE');
  const length = Number(request.headers.get('content-length') || 0);
  if (!Number.isSafeInteger(length) || length < 0 || length > maxBytes)
    throw new Error('BODY_TOO_LARGE');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('AUTH_INPUT_INVALID');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error('BODY_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Map a customer proxy guard exception into its HTTP status and fixed code, or null. */
export function customerProxyGuardError(
  error: unknown,
): { status: number; code: string } | null {
  const code = error instanceof Error ? error.message : '';
  if (code === 'ORIGIN_INVALID' || code === 'AUTH_PROVIDER_NOT_CONFIGURED')
    return { status: 403, code };
  if (code === 'BODY_TOO_LARGE') return { status: 413, code };
  if (code === 'INVALID_CONTENT_TYPE') return { status: 415, code };
  if (code === 'AUTH_INPUT_INVALID') return { status: 400, code };
  return null;
}

/** The bot proof endpoint uses HMAC instead of browser Origin, but shares the byte limit. */
export async function readCustomerAuthJson(request: Request, browser = true): Promise<any> {
  if (browser) assertCustomerAuthOrigin(request);
  const text = await readBoundedCustomerBody(request, MAX_AUTH_BODY_BYTES);
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new Error('AUTH_INPUT_INVALID');
  }
}
