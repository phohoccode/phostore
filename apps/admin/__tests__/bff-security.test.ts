import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET, POST, PATCH } from '../src/app/api/admin/[...path]/route';
import {
  setTestAuthProvider,
  setTestSessionStore,
  DevMemorySessionStore,
} from '../src/lib/server/session';

function makeRequest(
  method: string,
  path: string,
  options: {
    cookie?: string;
    csrfToken?: string;
    origin?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): { req: NextRequest; params: { path: string[] } } {
  const url = new URL(`http://localhost:3000/api/admin/${path}`);
  const headers = new Headers(options.headers || {});
  if (options.cookie) headers.set('cookie', options.cookie);
  if (options.csrfToken) headers.set('x-csrf-token', options.csrfToken);
  if (options.origin) headers.set('origin', options.origin);
  if (options.body !== undefined) headers.set('content-type', 'application/json');

  const req = new NextRequest(url, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  return { req, params: { path: path.split('/') } };
}

test('BFF Security: Anonymous request to protected route returns 401 and no-store', async () => {
  const { req, params } = makeRequest('GET', 'orders');
  const res = await GET(req, { params });

  assert.equal(res.status, 401);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.equal(body.error?.code, 'ADMIN_AUTH_REQUIRED');
  assert.ok(body.requestId);
});

test('BFF Security: Browser-supplied Authorization header is strictly prohibited (400)', async () => {
  const { req, params } = makeRequest('GET', 'orders', {
    headers: { authorization: 'Bearer client_supplied_token' },
  });
  const res = await GET(req, { params });

  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error?.code, 'BROWSER_AUTHORIZATION_PROHIBITED');
});

test('BFF Security: Path traversal attempt is blocked (400)', async () => {
  const { req, params } = makeRequest('GET', 'catalog/..');
  const res = await GET(req, { params });

  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error?.code, 'INVALID_PATH_TRAVERSAL');
});

test('BFF Security: Token injection in login body is rejected with 400', async () => {
  const { req, params } = makeRequest('POST', 'auth/login', {
    body: {
      email: 'owner@sumistore.me',
      password: 'password123',
      token: 'injected_bearer_token',
    },
  });
  const res = await POST(req, { params });

  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error?.code, 'TOKEN_INJECTION_PROHIBITED');
});

test('BFF Security: Unconfigured or placeholder Supabase fails closed (503 / 401) with NO Set-Cookie', async () => {
  // Clear any test provider
  setTestAuthProvider(null);
  setTestSessionStore(new DevMemorySessionStore());

  const { req, params } = makeRequest('POST', 'auth/login', {
    body: {
      email: 'owner@sumistore.me',
      password: 'some_password',
    },
  });
  const res = await POST(req, { params });

  assert.ok(res.status === 503 || res.status === 401);
  assert.equal(res.headers.get('set-cookie'), null, 'Must NOT set any cookie on failed auth');
});

test('BFF Security: Real approved admin login sets HttpOnly session & CSRF cookies, zero token in JSON body', async () => {
  const memoryStore = new DevMemorySessionStore();
  setTestSessionStore(memoryStore);

  setTestAuthProvider(async ({ email, password }) => {
    if (email === 'owner@sumistore.me' && password === 'valid_secret_123') {
      return {
        subject: '00000000-0000-4000-8000-000000000001',
        role: 'OWNER',
        accessToken: 'access-token-server-verified-1234567890',
        refreshToken: 'refresh-token-server-verified-1234567890',
        expiresAt: Date.now() + 3600 * 1000,
      };
    }
    throw new Error('INVALID_CREDENTIALS');
  });

  const { req, params } = makeRequest('POST', 'auth/login', {
    body: { email: 'owner@sumistore.me', password: 'valid_secret_123' },
  });
  const res = await POST(req, { params });

  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie') || '';
  assert.match(setCookie, /sumistore_admin_sid=[A-Za-z0-9_-]{40,64}/);
  assert.match(setCookie, /sumistore_admin_csrf=[A-Za-z0-9_-]{40,64}/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);

  const body = await res.json();
  assert.ok(body.data.csrfToken, 'Must provide CSRF token for mutations');
  assert.equal(body.data.user.role, 'OWNER');
  assert.equal(body.data.user.email, 'owner@sumistore.me');

  // Verify access token and refresh token are NOT serialized into client JSON
  const rawBodyText = JSON.stringify(body);
  assert.doesNotMatch(rawBodyText, /accessToken/i);
  assert.doesNotMatch(rawBodyText, /refreshToken/i);
  assert.doesNotMatch(rawBodyText, /access-token/i);
  assert.doesNotMatch(rawBodyText, /refresh-token/i);
});

test('BFF Security: remember preference controls persistence without extending server expiry', async () => {
  for (const rememberMe of [true, false]) {
    const { req, params } = makeRequest('POST', 'auth/login', {
      body: { email: 'owner@sumistore.me', password: 'valid_secret_123', rememberMe },
    });
    const res = await POST(req, { params });
    assert.equal(res.status, 200);
    const cookies = res.headers.get('set-cookie') || '';
    assert.equal(cookies.includes('Max-Age='), rememberMe);
    assert.match(cookies, /HttpOnly/);
    assert.match(cookies, /SameSite=Lax/);
    const body = await res.json();
    assert.ok(body.data.expiresAt <= Date.now() + 3600000);
  }
  const { req, params } = makeRequest('POST', 'auth/login', {
    body: { email: 'owner@sumistore.me', password: 'valid_secret_123', rememberMe: 'false' },
  });
  const res = await POST(req, { params });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('set-cookie'), null);
});

test('BFF Security: Wrong password fails with 401 and sets NO cookie', async () => {
  const { req, params } = makeRequest('POST', 'auth/login', {
    body: { email: 'owner@sumistore.me', password: 'wrong_password_xyz' },
  });
  const res = await POST(req, { params });

  assert.equal(res.status, 401);
  assert.equal(res.headers.get('set-cookie'), null);
});

test('BFF Security: Logout revokes session and clears cookies with Max-Age=0', async () => {
  // 1. Login
  const { req: loginReq, params: loginParams } = makeRequest('POST', 'auth/login', {
    body: { email: 'owner@sumistore.me', password: 'valid_secret_123' },
  });
  const loginRes = await POST(loginReq, { params: loginParams });
  assert.equal(loginRes.status, 200);
  const cookieHeader = loginRes.headers.get('set-cookie') || '';
  const sidMatch = cookieHeader.match(/sumistore_admin_sid=([^;]+)/);
  assert.ok(sidMatch);
  const cookie = `sumistore_admin_sid=${sidMatch[1]}`;

  // 2. Logout
  const { req: logoutReq, params: logoutParams } = makeRequest('POST', 'auth/logout', { cookie });
  const logoutRes = await POST(logoutReq, { params: logoutParams });
  assert.equal(logoutRes.status, 200);
  const logoutCookie = logoutRes.headers.get('set-cookie') || '';
  assert.match(logoutCookie, /Max-Age=0/);

  // 3. Try to access with old cookie -> 401
  const { req: checkReq, params: checkParams } = makeRequest('GET', 'orders', { cookie });
  const checkRes = await GET(checkReq, { params: checkParams });
  assert.equal(checkRes.status, 401);
});

test('BFF Security: failed revocation is not acknowledged as a successful logout', async () => {
  class UnavailableStore extends DevMemorySessionStore {
    async revoke(): Promise<void> { throw new Error('offline'); }
  }
  setTestSessionStore(new UnavailableStore());
  try {
    const { req: loginReq, params: loginParams } = makeRequest('POST', 'auth/login', {
      body: { email: 'owner@sumistore.me', password: 'valid_secret_123' },
    });
    const loginRes = await POST(loginReq, { params: loginParams });
    const sid = loginRes.headers.get('set-cookie')?.match(/sumistore_admin_sid=([^;]+)/)?.[1];
    assert.ok(sid);
    const { req, params } = makeRequest('POST', 'auth/logout', { cookie: `sumistore_admin_sid=${sid}` });
    const response = await POST(req, { params });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal((await response.json()).error.code, 'AUTH_DATABASE_UNAVAILABLE');
  } finally {
    setTestSessionStore(new DevMemorySessionStore());
  }
});

test('BFF Security: Mutation without matching Origin or CSRF token is rejected (403)', async () => {
  // 1. Establish session
  const { req: loginReq, params: loginParams } = makeRequest('POST', 'auth/login', {
    body: { email: 'owner@sumistore.me', password: 'valid_secret_123' },
  });
  const loginRes = await POST(loginReq, { params: loginParams });
  assert.equal(loginRes.status, 200);
  const cookieHeader = loginRes.headers.get('set-cookie') || '';
  const sidMatch = cookieHeader.match(/sumistore_admin_sid=([^;]+)/);
  assert.ok(sidMatch);
  const cookie = `sumistore_admin_sid=${sidMatch[1]}`;
  const loginBody = await loginRes.json();
  const validCsrf = loginBody.data.csrfToken;

  const productId = '00000000-0000-4000-8000-000000000001';

  // 2. Mutation with wrong Origin -> 403
  const { req: badOriginReq, params: badOriginParams } = makeRequest(
    'PATCH',
    `catalog/products/${productId}`,
    {
      cookie,
      csrfToken: validCsrf,
      origin: 'https://malicious-site.com',
      body: { version: 1, salePriceVnd: 50000 },
    }
  );
  const badOriginRes = await PATCH(badOriginReq, { params: badOriginParams });
  assert.equal(badOriginRes.status, 403);
  const badOriginBody = await badOriginRes.json();
  assert.equal(badOriginBody.error?.code, 'ORIGIN_INVALID');

  // 3. Mutation with wrong CSRF token -> 403
  const { req: badCsrfReq, params: badCsrfParams } = makeRequest(
    'PATCH',
    `catalog/products/${productId}`,
    {
      cookie,
      csrfToken: 'invalid_forged_csrf_token',
      origin: 'http://localhost:3000',
      body: { version: 1, salePriceVnd: 50000 },
    }
  );
  const badCsrfRes = await PATCH(badCsrfReq, { params: badCsrfParams });
  assert.equal(badCsrfRes.status, 403);
  const badCsrfBody = await badCsrfRes.json();
  assert.equal(badCsrfBody.error?.code, 'CSRF_INVALID');
});

test('BFF Security: GET catalog/sync-runs forwards the real collection route', async () => {
  const { req: loginReq, params: loginParams } = makeRequest('POST', 'auth/login', {
    body: { email: 'owner@sumistore.me', password: 'valid_secret_123' },
  });
  const loginRes = await POST(loginReq, { params: loginParams });
  const cookieHeader = loginRes.headers.get('set-cookie') || '';
  const sidMatch = cookieHeader.match(/sumistore_admin_sid=([^;]+)/);
  const cookie = `sumistore_admin_sid=${sidMatch![1]}`;

  const { req, params } = makeRequest('GET', 'catalog/sync-runs', { cookie });
  const res = await GET(req, { params });
  assert.notEqual(res.status, 404);
  const body = await res.json();
  assert.ok(body.requestId);
});
test('BFF catalog errors preserve one correlation ID and only safe publish reasons without retry', async () => {
  const login = makeRequest('POST', 'auth/login', {
    body: { email: 'owner@sumistore.me', password: 'valid_secret_123' },
  });
  const session = await POST(login.req, { params: login.params });
  assert.equal(session.status, 200);
  const sid = session.headers.get('set-cookie')!.match(/sumistore_admin_sid=([^;]+)/)![1];
  const csrfToken = (await session.json()).data.csrfToken;
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let upstreamRequestId: string | null = null;
  globalThis.fetch = async (_input, init) => {
    calls++;
    upstreamRequestId = new Headers(init?.headers).get('x-request-id');
    assert.equal(init?.method, 'PATCH');
    return new Response(JSON.stringify({
      error: { code: 'PUBLISH_VALIDATION_FAILED', reasonCodes: ['SUPPLIER_DATA_STALE', 'PRIVATE_SUPPLIER_TEXT'], diagnostics: { secret: 'PRIVATE_PAYLOAD' } },
      requestId: upstreamRequestId,
    }), { status: 422, headers: { 'content-type': 'application/json' } });
  };
  try {
    const { req, params } = makeRequest('PATCH', 'catalog/products/00000000-0000-4000-8000-000000000001', {
      cookie: `sumistore_admin_sid=${sid}`,
      csrfToken,
      origin: 'http://localhost:3000',
      headers: { 'x-request-id': 'browser-controlled-request-id' },
      body: { version: 1, salePriceVnd: 38000, isPublished: true },
    });
    const res = await PATCH(req, { params });
    const body = await res.json();
    assert.equal(res.status, 422);
    assert.deepEqual(body.error, { code: 'PUBLISH_VALIDATION_FAILED', reasonCodes: ['SUPPLIER_DATA_STALE'] });
    assert.equal(body.requestId, upstreamRequestId);
    assert.equal(res.headers.get('x-request-id'), upstreamRequestId);
    assert.notEqual(upstreamRequestId, 'browser-controlled-request-id');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(calls, 1);
    assert.doesNotMatch(JSON.stringify(body), /PRIVATE|diagnostics|accessToken|secret/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
