import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { NextRequest } from 'next/server';

const id = '00000000-0000-4000-8000-000000000001';
test('all Admin mutation domains share session, CSRF, Origin, errors and bounded JSON', async (t) => {
  const calls: { method: string; path: string; body: unknown; bearer?: string }[] = [];
  let failure = false;
  const upstream = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    calls.push({
      method: req.method!,
      path: req.url!,
      body: raw ? JSON.parse(raw) : null,
      bearer: req.headers.authorization,
    });
    res.setHeader('content-type', 'application/json');
    if (failure) {
      res.statusCode = 429;
      res.setHeader('retry-after', '7');
      res.end(JSON.stringify({ error: { code: 'RATE_LIMITED', retryAfterSeconds: 7 } }));
    } else res.end(JSON.stringify({ data: { review: true, queued: true, revision: 2 } }));
  });
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const addr = upstream.address();
  assert.ok(addr && typeof addr === 'object');
  const names = ['NODE_ENV', 'ADMIN_API_ORIGIN', 'INTERNAL_API_BASE_URL', 'ADMIN_ALLOWED_ORIGINS'];
  const previous = names.map((name) => process.env[name]);
  Object.assign(process.env, {
    NODE_ENV: 'test',
    ADMIN_API_ORIGIN: `http://127.0.0.1:${addr.port}`,
    INTERNAL_API_BASE_URL: `http://127.0.0.1:${addr.port}`,
    ADMIN_ALLOWED_ORIGINS: 'https://admin.test',
  });
  const sessions = await import('./server/session');
  sessions.setTestSessionStore(new sessions.DevMemorySessionStore());
  t.after(async () => {
    sessions.setTestSessionStore(null);
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });
  const established = await sessions.getAdminSessionManager().establish({
    subject: id,
    role: 'OWNER',
    accessToken: 'isolated-server-only-access-token',
    refreshToken: 'isolated-refresh',
    expiresAt: Date.now() + 600_000,
  });
  const routes = await import('../app/api/admin/[...path]/route');
  const send = (
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string[],
    body: unknown,
    headers: Record<string, string> = {},
    raw?: string,
  ) =>
    routes[method](
      new NextRequest(`https://admin.test/api/admin/${path.join('/')}`, {
        method,
        headers: {
          cookie: established.cookie.split(';')[0]!,
          origin: 'https://admin.test',
          'x-csrf-token': established.csrfToken,
          'content-type': 'application/json',
          ...headers,
        },
        body: raw ?? JSON.stringify(body),
      }),
      { params: Promise.resolve({ path }) },
    );
  const domains: Array<{ method: 'POST' | 'PATCH' | 'PUT'; path: string[]; body: unknown }> = [
    { method: 'POST', path: ['discount-codes'], body: { code: 'FIXTURE' } },
    { method: 'PUT', path: ['discount-codes', id], body: { revision: 1, rules: {} } },
    { method: 'PATCH', path: ['discount-codes', id], body: { revision: 1, isActive: false } },
    { method: 'POST', path: ['announcements'], body: { title: 'Fixture' } },
    { method: 'PATCH', path: ['announcements', id], body: { revision: 1, title: 'Updated' } },
    { method: 'POST', path: ['announcements', id, 'publish'], body: {} },
    { method: 'POST', path: ['announcements', id, 'archive'], body: {} },
    { method: 'POST', path: ['bot-content', 'reset'], body: { revision: 1 } },
    { method: 'POST', path: ['bot-content', 'preview'], body: { key: 'welcome' } },
    { method: 'PATCH', path: ['bot-content'], body: { revision: 1 } },
    { method: 'POST', path: ['bot-commands', 'sync'], body: { revision: 1 } },
    {
      method: 'PATCH',
      path: ['settings'],
      body: { salesMaintenance: false, catalogSyncIntervalSeconds: 300 },
    },
    { method: 'POST', path: ['fulfillment', id, 'manual-review'], body: {} },
    { method: 'POST', path: ['fulfillment', id, 'retry-delivery'], body: {} },
    {
      method: 'POST',
      path: ['order-resolutions', id, 'REVIEW'],
      body: { revision: 1, reason: 'test' },
    },
  ];
  for (const domain of domains) {
    const { method, path, body } = domain;
    for (const [headers, status] of [
      [{ cookie: '' }, 401],
      [{ 'x-csrf-token': 'bad' }, 403],
      [{ origin: 'https://evil.test' }, 403],
      [{ authorization: 'Bearer browser' }, 400],
    ] as const) {
      const before = calls.length;
      assert.equal((await send(method, path, body, headers)).status, status, path.join('/'));
      assert.equal(calls.length, before);
    }
    const response = await send(method, path, body);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.ok(response.headers.get('x-request-id'));
    assert.deepEqual(calls.at(-1), {
      method,
      path: '/admin/' + path.join('/'),
      body,
      bearer: 'Bearer isolated-server-only-access-token',
    });
    const before = calls.length;
    assert.equal(
      (await send(method, path, body, {}, JSON.stringify({ large: 'x'.repeat(65_536) }))).status,
      413,
    );
    assert.equal(calls.length, before);
  }
  const before = calls.length;
  for (const [method, path] of [
    ['PUT', ['announcements']],
    ['PATCH', ['announcements', id, 'publish']],
    ['POST', ['settings']],
    ['DELETE', ['discount-codes', id]],
    ['PATCH', ['fulfillment', id, 'manual-review']],
  ] as const)
    assert.equal((await send(method, [...path], {})).status, 404);
  assert.equal(calls.length, before);
  for (const body of [null, [], 'x'])
    assert.equal((await send('POST', ['announcements'], body)).status, 400);
  assert.equal((await send('PATCH', ['settings'], {}, {}, '{')).status, 400);
  assert.equal(
    (await send('POST', ['fulfillment', id, 'retry-delivery'], { unexpected: true })).status,
    400,
  );
  assert.equal(
    (await send('POST', ['order-resolutions', id, 'REVIEW'], { unexpected: true })).status,
    400,
  );
  assert.equal(
    (await send('PATCH', ['settings'], { salesMaintenance: true, catalogSyncIntervalSeconds: 123 }))
      .status,
    400,
  );
  assert.equal(calls.length, before);
  failure = true;
  const retry = await send('PATCH', ['announcements', id], { revision: 1 });
  assert.equal(retry.status, 429);
  assert.equal(retry.headers.get('retry-after'), '7');
  assert.equal((await retry.json()).error.code, 'RATE_LIMITED');
  const session = await routes.GET(new NextRequest('https://admin.test/api/admin/auth/session'), {
    params: Promise.resolve({ path: ['auth', 'session'] }),
  });
  assert.deepEqual((await session.json()).data, { authenticated: false });

  // Verify /api/admin/auth/login enforces per-email rate limiting across rotating IPs.
  const prevDb = process.env.DATABASE_URL;
  const prevHops = process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS;
  delete process.env.DATABASE_URL;
  process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = '1';
  try {
    for (let i = 0; i < 12; i++) {
      const attempt = await routes.POST(
        new NextRequest('https://admin.test/api/admin/auth/login', {
          method: 'POST',
          headers: {
            origin: 'https://admin.test',
            'content-type': 'application/json',
            'x-forwarded-for': `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({ email: 'owner@admin.test', password: 'short' }),
        }),
        { params: Promise.resolve({ path: ['auth', 'login'] }) },
      );
      assert.equal(attempt.status, 401);
    }
    const throttled = await routes.POST(
      new NextRequest('https://admin.test/api/admin/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://admin.test',
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.250',
        },
        body: JSON.stringify({ email: 'owner@admin.test', password: 'short' }),
      }),
      { params: Promise.resolve({ path: ['auth', 'login'] }) },
    );
    assert.equal(throttled.status, 429);
  } finally {
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    if (prevHops === undefined) delete process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS;
    else process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = prevHops;
  }
});
