import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { NextRequest } from 'next/server';

test('Vuavia BFF sales protects session, CSRF, origin and owner enable; forwards approval and invalidates catalog', async () => {
  const calls: { url: string; body: unknown; auth: string | undefined }[] = [];
  const upstream = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    calls.push({ url: req.url!, body: JSON.parse(raw), auth: req.headers.authorization });
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        data: { supplierId: 'vuavia', enabled: JSON.parse(raw).action === 'enable' },
      }),
    );
  });
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const addr = upstream.address();
  assert.ok(addr && typeof addr === 'object');
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    ADMIN_API_ORIGIN: process.env.ADMIN_API_ORIGIN,
    INTERNAL_API_BASE_URL: process.env.INTERNAL_API_BASE_URL,
  };
  const require = createRequire(import.meta.url);
  const nextCache = require('next/cache') as typeof import('next/cache');
  const oldTag = nextCache.revalidateTag,
    oldPath = nextCache.revalidatePath;
  const invalidated: string[] = [];
  nextCache.revalidateTag = (tag) => {
    invalidated.push(tag);
  };
  nextCache.revalidatePath = () => undefined;
  let reset: ((store: null) => void) | undefined;
  try {
    Object.assign(process.env, {
      NODE_ENV: 'test',
      ADMIN_API_ORIGIN: `http://127.0.0.1:${addr.port}`,
      INTERNAL_API_BASE_URL: `http://127.0.0.1:${addr.port}`,
    });
    const session = await import('./server/session');
    session.setTestSessionStore(new session.DevMemorySessionStore());
    reset = session.setTestSessionStore;
    const { POST } = await import('../app/api/admin/[...path]/route');
    const owner = await session
      .getAdminSessionManager()
      .establish({
        subject: '00000000-0000-4000-8000-000000000001',
        role: 'OWNER',
        accessToken: 'test-owner-access-token-1234567890',
        refreshToken: 'test-refresh',
        expiresAt: Date.now() + 60000,
      });
    const admin = await session
      .getAdminSessionManager()
      .establish({
        subject: '00000000-0000-4000-8000-000000000002',
        role: 'ADMIN',
        accessToken: 'test-admin-access-token-1234567890',
        refreshToken: 'test-refresh',
        expiresAt: Date.now() + 60000,
      });
    const approval = {
      currency: 'VND',
      confirmedNonIdempotentPurchase: true,
      verificationReference: 'Supplier test ticket VND',
    };
    const path = ['catalog', 'suppliers', 'vuavia', 'sales'];
    const send = (body: unknown, who = owner, extra: Record<string, string> = {}) =>
      POST(
        new NextRequest('http://localhost:3000/api/admin/' + path.join('/'), {
          method: 'POST',
          headers: {
            cookie: who.cookie.split(';')[0]!,
            'x-csrf-token': who.csrfToken,
            origin: 'http://localhost:3000',
            'content-type': 'application/json',
            ...extra,
          },
          body: JSON.stringify(body),
        }),
        { params: { path } },
      );
    assert.equal((await send({ action: 'enable', approval }, admin)).status, 403);
    assert.equal(
      (await send({ action: 'enable', approval }, owner, { 'x-csrf-token': 'bad' })).status,
      403,
    );
    assert.equal(
      (await send({ action: 'enable', approval }, owner, { origin: 'https://evil.test' })).status,
      403,
    );
    assert.equal((await send({ action: 'enable', approval }, owner, { cookie: '' })).status, 401);
    assert.equal((await send({ action: 'disable', approval })).status, 400);
    assert.equal(
      (await send({ action: 'enable', approval: { ...approval, currency: 'USD' } })).status,
      400,
    );
    assert.equal((await send({ action: 'enable', approval, unexpected: true })).status, 400);
    assert.equal(calls.length, 0);
    const on = await send({ action: 'enable', approval });
    assert.equal(on.status, 200, await on.clone().text());
    assert.deepEqual(calls[0], {
      url: '/admin/catalog/suppliers/vuavia/sales',
      body: { action: 'enable', approval },
      auth: 'Bearer test-owner-access-token-1234567890',
    });
    const off = await send({ action: 'disable' }, admin);
    assert.equal(off.status, 200, await off.clone().text());
    assert.deepEqual(calls[1]!.body, { action: 'disable' });
    assert.equal(invalidated.filter((tag) => tag === 'public-catalog').length, 2);
  } finally {
    reset?.(null);
    nextCache.revalidateTag = oldTag;
    nextCache.revalidatePath = oldPath;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) =>
      upstream.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
