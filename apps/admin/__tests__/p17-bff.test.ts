import test from 'node:test';
import assert from 'node:assert/strict';
import { beforeEach, afterEach } from 'node:test';
import { NextRequest } from 'next/server';
import {
  DevMemorySessionStore,
  getAdminSessionManager,
  setTestSessionStore,
} from '../src/lib/server/session';
import { GET, POST } from '../src/app/api/admin/[...path]/route';

const subject = '00000000-0000-4000-8000-000000000017';
const orderId = '00000000-0000-4000-8000-000000000001';
const originalFetch = globalThis.fetch;
const environment = {
  ADMIN_ALLOWED_ORIGINS: 'http://localhost:3000',
  ADMIN_SESSION_ENCRYPTION_KEY_BASE64: Buffer.alloc(32, 17).toString('base64'),
  ADMIN_SESSION_COOKIE_NAME: 'sumistore_admin_sid',
  ADMIN_SESSION_TTL_SECONDS: '3600',
};
let previousEnvironment: Record<string, string | undefined>;
beforeEach(() => {
  previousEnvironment = Object.fromEntries(Object.keys(environment).map((key) => [key, process.env[key]]));
  Object.assign(process.env, environment);
  globalThis.fetch = async () => { throw new Error('UNEXPECTED_EXTERNAL_IO'); };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  setTestSessionStore(null);
  for (const [key, value] of Object.entries(previousEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function cookies(cookie: string, csrf: string) {
  const sid = cookie.split(';', 1)[0]!;
  return `${sid}; sumistore_admin_csrf=${csrf}`;
}

async function session() {
  setTestSessionStore(new DevMemorySessionStore());
  return getAdminSessionManager().establish({
    subject,
    role: 'OWNER',
    accessToken: 'server-session-access-token',
    refreshToken: 'server-session-refresh-token',
    expiresAt: Date.now() + 60_000,
  });
}

test('P17 BFF rejects missing CSRF before forwarding Owner mutation', async () => {
  const established = await session();
  const originalFetch = globalThis.fetch;
  let forwarded = false;
  globalThis.fetch = async () => {
    forwarded = true;
    return new Response(JSON.stringify({ data: {} }), { status: 200 });
  };
  try {
    const request = new NextRequest(`http://localhost:3000/api/admin/order-resolutions/${orderId}/REVIEW`, {
      method: 'POST',
      headers: {
        cookie: established.cookie,
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ revision: 1 }),
    });
    const response = await POST(request, { params: { path: ['order-resolutions', orderId, 'REVIEW'] } });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'CSRF_INVALID');
    assert.equal(forwarded, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('P17 BFF forwards an Owner mutation only with session-bound CSRF and origin', async () => {
  const established = await session();
  const originalFetch = globalThis.fetch;
  let forwarded = 0;
  globalThis.fetch = async (input, init) => {
    forwarded++;
    assert.equal(new URL(String(input)).pathname, `/admin/order-resolutions/${orderId}/REVIEW`);
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer server-session-access-token');
    return new Response(JSON.stringify({ data: { revision: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const request = new NextRequest(`http://localhost:3000/api/admin/order-resolutions/${orderId}/REVIEW`, {
      method: 'POST',
      headers: {
        cookie: cookies(established.cookie, established.csrfToken),
        origin: 'http://localhost:3000',
        'x-csrf-token': established.csrfToken,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ revision: 1 }),
    });
    const response = await POST(request, { params: { path: ['order-resolutions', orderId, 'REVIEW'] } });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { revision: 2 });
    assert.equal(forwarded, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('P17 BFF rejects a valid session token sent from a different origin', async () => {
  const established = await session();
  const request = new NextRequest(`http://localhost:3000/api/admin/order-resolutions/${orderId}/REVIEW`, {
    method: 'POST',
    headers: {
      cookie: cookies(established.cookie, established.csrfToken),
      origin: 'https://attacker.example',
      'x-csrf-token': established.csrfToken,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ revision: 1 }),
  });
  const response = await POST(request, { params: { path: ['order-resolutions', orderId, 'REVIEW'] } });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, 'ORIGIN_INVALID');
});

test('P17 BFF rejects anonymous, forged authorization and another session CSRF without forwarding', async () => {
  const established = await session();
  const other = await getAdminSessionManager().establish({
    subject, role: 'OWNER', accessToken: 'other-access', refreshToken: 'other-refresh',
    expiresAt: Date.now() + 60_000,
  });
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('UNEXPECTED_EXTERNAL_IO'); };
  for (const [headers, status, code] of [
    [{}, 401, 'ADMIN_AUTH_REQUIRED'],
    [{ authorization: 'Bearer forged' }, 400, 'BROWSER_AUTHORIZATION_PROHIBITED'],
    [{ cookie: established.cookie, 'x-csrf-token': other.csrfToken }, 403, 'CSRF_INVALID'],
  ] as const) {
    const request = new NextRequest(`http://localhost:3000/api/admin/order-resolutions/${orderId}/REVIEW`, {
      method: 'POST', headers: { origin: 'http://localhost:3000', 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ revision: 1 }),
    });
    const response = await POST(request, { params: { path: ['order-resolutions', orderId, 'REVIEW'] } });
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
  assert.equal(calls, 0);
});

test('P17 BFF overdue filter is validated and forwarded without false coercion', async () => {
  const established = await session();
  const paths: string[] = [];
  globalThis.fetch = async (input) => {
    paths.push(new URL(String(input)).search);
    return Response.json({ data: { items: [], total: 0, page: 1, limit: 25 } });
  };
  for (const [value, status] of [['true', 200], ['false', 200], ['invalid', 400], ['', 400]] as const) {
    const request = new NextRequest(`http://localhost:3000/api/admin/order-resolutions?overdue=${value}`, {
      headers: { cookie: established.cookie },
    });
    const response = await GET(request, { params: { path: ['order-resolutions'] } });
    assert.equal(response.status, status);
  }
  assert.deepEqual(paths, ['?overdue=true', '']);
});
