import { randomBytes, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  CustomerOrderAccess,
  CustomerAccessError,
  customerFrontendOrigin,
} from '@sumistore/customer';
import { createRuntimePool } from '@sumistore/database/pool';
import { decryptUtf8, loadFulfillmentKeyring, fulfillmentKey } from '@sumistore/security';
import { planZipDelivery, type DeliverySnapshot } from '@sumistore/fulfillment/zip-delivery';
import { config } from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

let root = process.cwd();
while (!existsSync(join(root, 'pnpm-workspace.yaml')) && dirname(root) !== root)
  root = dirname(root);
config({ path: process.env.ENV_FILE || join(root, '.env'), override: false });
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
function access() {
  const origin = customerFrontendOrigin(process.env.CUSTOMER_WEB_BASE_URL);
  if (!pool) {
    pool = createRuntimePool(process.env, { allowExitOnIdle: true, idleTimeoutMillis: 1000 });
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
async function safe(work: () => Promise<NextResponse> | NextResponse) {
  try {
    return await work();
  } catch (e) {
    return NextResponse.json(
      { error: { code: e instanceof CustomerAccessError ? e.code : 'SERVICE_UNAVAILABLE' } },
      { status: e instanceof CustomerAccessError ? e.status : 503, headers },
    );
  }
}
export function customerSession(request: NextRequest) {
  return safe(() => {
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
    return response;
  });
}
export function customerRedeem(request: NextRequest) {
  return safe(async () => {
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
    // A fixed global bucket is conservative and does not trust spoofable proxy/IP headers.
    const value = await access().redeem(body.token, session(request), 'web');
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
  return safe(async () =>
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
  return safe(async () => {
    csrf(request);
    if (!(await hasNoBody(request))) throw new CustomerAccessError('FORBIDDEN');
    const doc = await access().download(session(request), code, (order, f) => {
      const { keyring } = loadFulfillmentKeyring(process.env);
      const items: unknown = JSON.parse(
        decryptUtf8(
          {
            ciphertext: f.ciphertext.toString('base64'),
            nonce: f.nonce.toString('base64'),
            authTag: f.auth_tag.toString('base64'),
            keyVersion: f.key_version,
          },
          fulfillmentKey(keyring, f.key_version),
          `${order.id}:${order.owner_telegram_snapshot}`,
        ),
      );
      const document = planZipDelivery(order as DeliverySnapshot, items).at(-1)?.document;
      if (!document || document.mimeType !== 'application/zip') throw new Error('ZIP_UNAVAILABLE');
      return document;
    });
    return new NextResponse(new Uint8Array(doc.content), {
      headers: {
        ...headers,
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${doc.filename}"`,
      },
    });
  });
}
