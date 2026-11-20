import './test-next-runtime';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { LiveAdminDataProvider } from './admin-data-provider';
import { catalogProductsQueryCache } from './query-cache';

const id = '00000000-0000-4000-8000-000000000001';

test('image BFF enforces session, CSRF, origin, bounded binary body, server bearer and cache invalidation', async (t) => {
  // Next initializes its AsyncLocalStorage from this global in the server runtime.
  Object.assign(globalThis, { AsyncLocalStorage });
  const names = ['NODE_ENV', 'ADMIN_SESSION_ENCRYPTION_KEY_BASE64', 'ADMIN_ALLOWED_ORIGINS'];
  const previous = names.map((name) => process.env[name]);
  Object.assign(process.env, {
    NODE_ENV: 'test',
    ADMIN_SESSION_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    ADMIN_ALLOWED_ORIGINS: 'https://admin.test',
  });
  const session = await import('./server/session');
  session.setTestSessionStore(new session.DevMemorySessionStore());
  const established = await session.getAdminSessionManager().establish({
    subject: id,
    role: 'ADMIN',
    accessToken: 'synthetic-server-session-access-token',
    refreshToken: 'synthetic-refresh',
    expiresAt: Date.now() + 60_000,
  });
  const { PUT, DELETE } = await import('../app/api/admin/[...path]/route');
  const { workAsyncStorage } =
    await import('next/dist/server/app-render/work-async-storage.external');
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    session.setTestSessionStore(null);
    names.forEach((name, i) => {
      if (previous[i] === undefined) delete process.env[name];
      else process.env[name] = previous[i];
    });
  });
  const path = ['catalog', 'products', id, 'website-image'];
  const request = (method = 'PUT', headers: Record<string, string> = {}, body?: BodyInit) =>
    new NextRequest(`https://admin.test/api/admin/${path.join('/')}`, {
      method,
      headers: {
        cookie: established.cookie.split(';')[0]!,
        origin: 'https://admin.test',
        'x-csrf-token': established.csrfToken,
        'if-match': '"1"',
        'content-type': 'image/png',
        ...headers,
      },
      body: body ?? (method === 'PUT' ? new Uint8Array([137, 80, 78, 71]) : undefined),
    });
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++;
    assert.equal(
      new Headers(init?.headers).get('authorization'),
      'Bearer synthetic-server-session-access-token',
    );
    assert.equal(new Headers(init?.headers).get('x-csrf-token'), null);
    assert.equal(new Headers(init?.headers).get('cookie'), null);
    assert.equal(new Headers(init?.headers).get('if-match'), '"1"');
    assert.equal(new URL(String(_url)).pathname, `/admin/catalog/products/${id}/website-image`);
    if (init?.method === 'PUT') {
      assert.equal(new Headers(init.headers).get('content-type'), 'image/png');
      assert.deepEqual(Array.from(init.body as Uint8Array), [137, 80, 78, 71]);
    } else assert.equal(init?.body, undefined);
    return Response.json({ data: { productId: id, websiteImageUrl: null, version: 2 } });
  };
  for (const [headers, expected] of [
    [{ cookie: '' }, 401], // includes customer-only/no admin session
    [{ 'x-csrf-token': '' }, 403],
    [{ 'x-csrf-token': 'wrong' }, 403],
    [{ origin: 'https://evil.test' }, 403],
    [{ authorization: 'Bearer browser-value' }, 400],
    [{ 'if-match': '*' }, 400],
    [{ 'content-type': 'image/svg+xml' }, 415],
  ] as const)
    assert.equal(
      (await PUT(request('PUT', headers), { params: Promise.resolve({ path }) })).status,
      expected,
    );
  assert.equal(
    (
      await PUT(request(), {
        params: Promise.resolve({ path: ['catalog', '..', id, 'website-image'] }),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await PUT(request(), {
        params: Promise.resolve({ path: ['catalog', 'products', 'invalid', 'website-image'] }),
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await PUT(request('PUT', {}, new Uint8Array(5 * 1024 * 1024 + 1)), {
        params: Promise.resolve({ path }),
      })
    ).status,
    413,
  );
  assert.equal(
    (await DELETE(request('DELETE', {}, 'x'), { params: Promise.resolve({ path }) })).status,
    400,
  );
  assert.equal(calls, 0, 'rejected requests never reach upstream');
  for (const method of ['PUT', 'DELETE'] as const) {
    const store = {
      isStaticGeneration: false,
      urlPathname: '/api/admin',
      prerenderState: null,
      incrementalCache: {},
    } as unknown as import('next/dist/server/app-render/work-async-storage.external').WorkStore;
    const response = await workAsyncStorage.run(store, () =>
      (method === 'PUT' ? PUT : DELETE)(request(method), { params: Promise.resolve({ path }) }),
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(store.pendingRevalidatedTags, [
      'public-catalog',
      '_N_T_/',
      '_N_T_/products',
      '_N_T_/products/[slug]/page',
    ]);
  }
  for (const [status, code] of [
    [403, 'ADMIN_ACCESS_DENIED'],
    [409, 'STALE_PRODUCT_VERSION'],
    [503, 'PRODUCT_IMAGE_STORAGE_UNAVAILABLE'],
  ] as const) {
    let attempts = 0;
    globalThis.fetch = async () => {
      attempts++;
      return Response.json({ error: { code } }, { status });
    };
    const response = await PUT(request(), { params: Promise.resolve({ path }) });
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
    assert.equal(attempts, 1, 'mutations are never retried');
  }
});

test('image client preserves binary content/version/CSRF and clears cached product pages after successful mutations', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    catalogProductsQueryCache.clear();
  });
  const provider = new LiveAdminDataProvider('synthetic-csrf');
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(url, `/api/admin/catalog/products/${id}/website-image`);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('if-match'), '"7"');
    assert.equal(headers.get('x-csrf-token'), 'synthetic-csrf');
    assert.equal(headers.get('authorization'), null);
    assert.equal(init?.credentials, 'same-origin');
    if (init?.method === 'PUT') {
      assert.equal(headers.get('content-type'), 'image/webp');
      assert.ok(init.body instanceof Blob);
      assert.equal(await init.body.text(), 'binary-fixture');
    } else {
      assert.equal(init?.method, 'DELETE');
      assert.equal(init.body, undefined);
    }
    return Response.json({ data: { productId: id, websiteImageUrl: null, version: 8 } });
  };
  catalogProductsQueryCache.set('page1', []);
  await provider.uploadCatalogProductImage(
    id,
    7,
    new Blob(['binary-fixture'], { type: 'image/webp' }),
  );
  assert.equal(catalogProductsQueryCache.size(), 0);
  catalogProductsQueryCache.set('page2', []);
  await provider.removeCatalogProductImage(id, 7);
  assert.equal(catalogProductsQueryCache.size(), 0);
  assert.equal(calls, 2);
});
