import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  CustomerOrderAccess,
  CustomerAccessError,
  customerFrontendOrigin,
} from '@sumistore/customer';
import { createRuntimePool } from '@sumistore/database/pool';
import { decryptUtf8, loadFulfillmentKeyring, fulfillmentKey } from '@sumistore/security';
import {
  buildCustomerArtifact,
  attachmentDisposition,
  type DeliverySnapshot,
} from '@sumistore/fulfillment/zip-delivery';
import { assertCustomerCsrf, getCustomerSession, trustedClientIp } from './customer-auth';
import './workspace-env';
let pool: ReturnType<typeof createRuntimePool> | undefined;
const localFrontend = () =>
  customerFrontendOrigin(process.env.CUSTOMER_WEB_BASE_URL).startsWith('http:');
const sessionCookie = () => (localFrontend() ? 'customer_dev_session' : '__Host-customer_session');
const csrfCookie = () => (localFrontend() ? 'customer_dev_csrf' : '__Host-customer_csrf');
const headers = {
  'Cache-Control': 'no-store, private',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  Vary: 'Cookie',
};
const cookieOptions = () => ({
  httpOnly: true,
  secure: !localFrontend(),
  sameSite: 'strict' as const,
  path: '/',
});
/** True when this browser carries the session issued by a Telegram order link. */
export function hasCustomerLinkSession(request: NextRequest): boolean {
  const value = request.cookies.get(sessionCookie())?.value;
  return Boolean(value && /^[A-Za-z0-9_-]{43}$/.test(value));
}
function access() {
  const origin = customerFrontendOrigin(process.env.CUSTOMER_WEB_BASE_URL);
  if (!pool) {
    pool = createRuntimePool(
      process.env,
      { allowExitOnIdle: true, idleTimeoutMillis: 1000 },
      'admin',
    );
    pool.on('error', () =>
      console.error(JSON.stringify({ service: 'customer', code: 'DB_UNAVAILABLE' })),
    );
  }
  return new CustomerOrderAccess(pool, origin, process.env.STORE_SUPPORT_TEXT || undefined);
}
function csrf(request: NextRequest) {
  const expected = customerFrontendOrigin(process.env.CUSTOMER_WEB_BASE_URL);
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  const cookie = request.cookies.get(csrfCookie())?.value ?? '';
  const supplied = request.headers.get('x-customer-csrf') ?? '';
  if (
    origin !== expected ||
    (fetchSite && fetchSite !== 'same-origin') ||
    !/^[A-Za-z0-9_-]{43}$/.test(cookie) ||
    !/^[A-Za-z0-9_-]{43}$/.test(supplied) ||
    supplied.length !== cookie.length ||
    !timingSafeEqual(Buffer.from(cookie), Buffer.from(supplied))
  )
    throw new CustomerAccessError('FORBIDDEN');
}
function session(request: NextRequest) {
  return request.cookies.get(sessionCookie())?.value;
}
async function safe(
  request: NextRequest,
  stage: 'session' | 'redeem' | 'detail' | 'download',
  work: () => Promise<NextResponse> | NextResponse,
) {
  const id = randomUUID();
  const responseHeaders = { ...headers, 'X-Request-Id': id };
  try {
    const response = await work();
    response.headers.set('X-Request-Id', id);
    return response;
  } catch (e) {
    const domain = e instanceof CustomerAccessError ? e : null;
    const dbCode = e && typeof e === 'object' && 'code' in e ? String(e.code) : '';
    const configuration =
      domain?.code === 'CUSTOMER_WEB_ORIGIN_INVALID' ||
      (e instanceof Error && e.message === 'DB_CONFIG_INVALID');
    const dependency =
      configuration ||
      [
        '42P01',
        '42703',
        '42883',
        '42501',
        '53300',
        '57P01',
        '57P02',
        '57P03',
        '08001',
        '08003',
        '08006',
        '28P01',
        'ECONNREFUSED',
        'ECONNRESET',
        'ENOTFOUND',
        'ETIMEDOUT',
        'EHOSTUNREACH',
        'EPIPE',
        '57014',
      ].includes(dbCode) ||
      (e instanceof Error &&
        [
          'Connection terminated unexpectedly',
          'timeout exceeded when trying to connect',
          'Connection terminated due to connection timeout',
          'Query read timeout',
        ].includes(e.message));
    const status = domain?.status ?? (dependency ? 503 : 500);
    const code =
      status >= 500 ? (status === 503 ? 'SERVICE_UNAVAILABLE' : 'INTERNAL_ERROR') : domain!.code;
    if (status >= 500) {
      // Only fixed categories, known SQLSTATE codes and allowlisted source frames; never raw errors/URLs.
      const cause = configuration
        ? domain
          ? 'CUSTOMER_ORIGIN_INVALID'
          : 'DB_CONFIG_INVALID'
        : dependency
          ? ['42P01', '42703', '42883'].includes(dbCode)
            ? 'DB_SCHEMA_UNAVAILABLE'
            : 'DB_UNAVAILABLE'
          : 'INTERNAL_ERROR';
      const frames =
        e instanceof Error
          ? [
              ...Array.from(
                e.stack?.matchAll(
                  /(?:customer-orders|order-access|pool|client|query)\.(?:ts|js):\d+:\d+/g,
                ) ?? [],
              ),
            ]
              .map((match) => match[0])
              .slice(0, 6)
          : [];
      console.error(
        JSON.stringify({
          service: 'customer',
          method: request.method,
          stage,
          requestId: id,
          code,
          cause,
          ...(['42P01', '42703', '42883'].includes(dbCode) ? { sqlState: dbCode } : {}),
          frames,
        }),
      );
    }
    return NextResponse.json(
      { error: { code }, requestId: id },
      { status, headers: responseHeaders },
    );
  }
}
export function customerSession(request: NextRequest) {
  return safe(request, 'session', () => {
    customerFrontendOrigin(process.env.CUSTOMER_WEB_BASE_URL);
    if (request.headers.get('sec-fetch-site') === 'cross-site')
      throw new CustomerAccessError('FORBIDDEN');
    const existing = request.cookies.get(csrfCookie())?.value;
    const csrfToken =
      existing && /^[A-Za-z0-9_-]{43}$/.test(existing)
        ? existing
        : randomBytes(32).toString('base64url');
    const response = NextResponse.json({ data: { csrfToken } }, { headers });
    response.cookies.set(csrfCookie(), csrfToken, { ...cookieOptions(), maxAge: 1800 });
    // Establish the private browser binding before consuming a one-time link, so a lost
    // redeem response can be recovered with the same cookie, without storing URL tokens.
    const sid = session(request);
    if (!sid || !/^[A-Za-z0-9_-]{43}$/.test(sid))
      response.cookies.set(sessionCookie(), randomBytes(32).toString('base64url'), {
        ...cookieOptions(),
        maxAge: 1800,
      });
    return response;
  });
}
function redeemClientBucket(request: NextRequest, sid: string | undefined): string {
  const ip = trustedClientIp(request);
  if (ip) return `ip:${ip.slice(0, 128)}`;
  if (process.env.NODE_ENV === 'production' && process.env.APP_ENV !== 'development')
    throw new CustomerAccessError('SERVICE_UNAVAILABLE', 503);
  return sid
    ? `sid:${createHash('sha256').update(sid).digest('hex').slice(0, 24)}`
    : 'local';
}

export function customerRedeem(request: NextRequest) {
  return safe(request, 'redeem', async () => {
    csrf(request);
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      throw new CustomerAccessError('FORBIDDEN');
    const body = await boundedJson(request);
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).join() !== 'token' ||
      typeof body.token !== 'string'
    )
      throw new CustomerAccessError('LINK_EXPIRED', 410);
    const sid = session(request);
    const value = await access().redeem(body.token, sid, redeemClientBucket(request, sid));
    const response = NextResponse.json(
      { data: { publicCode: value.publicCode, redirectPath: value.redirectPath } },
      { headers },
    );
    response.cookies.set(sessionCookie(), value.sessionToken, {
      ...cookieOptions(),
      expires: value.expiresAt,
    });
    return response;
  });
}
async function boundedJson(request: NextRequest): Promise<Record<string, unknown> | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 512) {
        await reader.cancel();
        throw new CustomerAccessError('FORBIDDEN');
      }
      chunks.push(part.value);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return null;
    }
  } finally {
    reader.releaseLock();
  }
}
export function customerDetail(request: NextRequest, code: string) {
  return safe(request, 'detail', async () =>
    NextResponse.json({ data: await access().detail(session(request), code) }, { headers }),
  );
}
async function hasNoBody(request: NextRequest): Promise<boolean> {
  const length = request.headers.get('content-length');
  if (length && parseInt(length, 10) > 0) return false;
  if (!request.body) return true;
  const reader = request.body.getReader();
  try {
    const { done } = await reader.read();
    return done;
  } finally {
    reader.releaseLock();
  }
}

export function customerDownload(request: NextRequest, code: string) {
  return download(request, code, 'customer');
}

/** Bot links use their own session/grant and CSRF, even when web auth coexists. */
export function customerLinkDownload(request: NextRequest, code: string) {
  return download(request, code, 'telegram-link');
}

function download(request: NextRequest, code: string, source: 'customer' | 'telegram-link') {
  return safe(request, 'download', async () => {
    const customerSession = source === 'customer' ? await getCustomerSession(request) : null;
    if (customerSession) assertCustomerCsrf(request);
    else csrf(request);
    if (!(await hasNoBody(request))) throw new CustomerAccessError('FORBIDDEN');
    const build = (
      order: Record<string, unknown>,
      f: Record<string, unknown>,
    ): { filename: string; content: Uint8Array; mimeType: string } => {
      const { keyring } = loadFulfillmentKeyring(process.env);
      const items: unknown = JSON.parse(
        decryptUtf8(
          {
            ciphertext: (f.ciphertext as Buffer).toString('base64'),
            nonce: (f.nonce as Buffer).toString('base64'),
            authTag: (f.auth_tag as Buffer).toString('base64'),
            keyVersion: String(f.key_version),
          },
          fulfillmentKey(keyring, String(f.key_version)),
          `${String(order.id)}:${String(order.owner_telegram_snapshot)}`,
        ),
      );
      return buildCustomerArtifact(
        order as DeliverySnapshot,
        items,
        request.nextUrl.searchParams.get('format') === 'zip',
      );
    };
    const doc = customerSession
      ? await access().downloadForCustomer(customerSession.customerId, code, build)
      : await access().download(session(request), code, build);
    return new NextResponse(new Uint8Array(doc.content), {
      headers: {
        ...headers,
        'Content-Type': doc.mimeType,
        'Content-Disposition': attachmentDisposition(doc.filename),
      },
    });
  });
}
