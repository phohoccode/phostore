import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { NextRequest } from 'next/server';
import { supplierAdminReadPath } from '@sumistore/contracts';
import { LiveAdminDataProvider } from './admin-data-provider';

const id = '00000000-0000-4000-8000-000000000001';
test('supplier read contract bounds metadata paths and preserves legacy pagination', () => {
  const read = (supplier: string, resource: string, query = '', order?: string) =>
    supplierAdminReadPath(supplier, resource, new URLSearchParams(query), order);
  assert.deepEqual(read('fourth', 'products', 'page=2&limit=25'), {
    path: 'suppliers/fourth/products?page=2&limit=25',
  });
  assert.deepEqual(
    read('vuavia', 'products', 'page=0&size=20&q=test&categoryId=5&sort=price_asc'),
    {
      path: 'suppliers/vuavia/products?page=0&size=20&q=test&categoryId=5&sort=price_asc',
    },
  );
  assert.deepEqual(read('fourth', 'orders', '', '123'), { path: 'suppliers/fourth/orders/123' });
  for (const [supplier, resource, query, order] of [
    ['../fourth', 'balance', ''],
    ['fourth', 'products', 'page=0'],
    ['fourth', 'products', 'page=101'],
    ['fourth', 'products', 'limit=101'],
    ['fourth', 'products', 'page=1&page=2'],
    ['fourth', 'balance', 'raw=true'],
    ['fourth', 'products', 'size=20'],
    ['vuavia', 'products', 'limit=20'],
    ['vuavia', 'products', 'page=10000'],
    ['vuavia', 'products', 'categoryId=NaN'],
    ['vuavia', 'products', 'sort=unknown'],
    ['vuavia', 'products', 'q=' + 'x'.repeat(201)],
    ['fourth', 'orders', '', '0'],
    ['fourth', 'orders', '', '9007199254740992'],
    ['fourth', 'orders', 'page=1', '1'],
  ])
    assert.ok(
      'error' in read(supplier!, resource!, query, order),
      [supplier, resource, query, order].join('/'),
    );
  for (const resource of [
    'refresh',
    'delivery',
    'reconciliation/123/reference',
    'https://evil.test',
  ])
    assert.deepEqual(read('fourth', resource), { error: 'ADMIN_ROUTE_NOT_FOUND', status: 404 });
});

test('browser provider reads a fourth supplier with bounded paths and abort support', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; signal: AbortSignal | null | undefined; auth: string | null }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      signal: init?.signal,
      auth: new Headers(init?.headers).get('authorization'),
    });
    return Response.json({ data: { supplierId: 'fourth' } });
  };
  try {
    const provider = new LiveAdminDataProvider();
    const controller = new AbortController();
    assert.deepEqual(
      await provider.getSupplierRead(
        'fourth',
        'products',
        { page: 1, limit: 20 },
        { signal: controller.signal },
      ),
      { supplierId: 'fourth' },
    );
    assert.equal(calls[0]!.url, '/api/admin/suppliers/fourth/products?page=1&limit=20');
    assert.equal(calls[0]!.auth, null);
    const aborted = new AbortController();
    aborted.abort();
    globalThis.fetch = async (_url, init) => {
      assert.equal(init?.signal?.aborted, true);
      throw new DOMException('Aborted', 'AbortError');
    };
    await assert.rejects(
      provider.getSupplierRead('fourth', 'balance', {}, { signal: aborted.signal }),
      { name: 'AbortError' },
    );
    await assert.rejects(provider.getSupplierRead('../fourth', 'balance'), {
      code: 'INVALID_SUPPLIER_ID',
    });
    await assert.rejects(provider.getSupplierRead('fourth', 'balance', { raw: 'true' }), {
      code: 'INVALID_QUERY',
    });
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('read domains and fourth supplier preserve the real session gateway and upstream failures', async (t) => {
  const calls: { path: string; auth?: string; apiKey?: string | string[] }[] = [];
  let failure: { status: number; code: string } | undefined;
  const upstream = http.createServer((req, res) => {
    calls.push({
      path: req.url!,
      auth: req.headers.authorization,
      apiKey: req.headers['x-api-key'],
    });
    res.setHeader('content-type', 'application/json');
    if (failure) {
      res.statusCode = failure.status;
      res.setHeader('retry-after', '7');
      res.end(JSON.stringify({ error: { code: failure.code, retryAfterSeconds: 7 } }));
    } else res.end(JSON.stringify({ data: { total: 0, items: [], marker: req.url } }));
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
    accessToken: 'isolated-read-server-access-token',
    refreshToken: 'isolated-refresh',
    expiresAt: Date.now() + 600_000,
  });
  const { GET } = await import('../app/api/admin/[...path]/route');
  const read = (suffix: string, headers: Record<string, string> = {}) => {
    const path = suffix.split('?')[0]!.split('/');
    return GET(
      new NextRequest(`https://admin.test/api/admin/${suffix}`, {
        headers: { cookie: established.cookie.split(';')[0]!, ...headers },
      }),
      { params: Promise.resolve({ path }) },
    );
  };
  for (const suffix of [
    'suppliers/fourth/balance',
    'suppliers/fourth/status',
    'suppliers/fourth/products?page=2&limit=25',
    'suppliers/fourth/orders?page=1&limit=10',
    'suppliers/fourth/orders/123',
    'suppliers/fourth/reconciliation?page=1',
    'suppliers/canboso/products?page=1&limit=50',
    'suppliers/vuavia/products?page=0&size=20&categoryId=5',
    'catalog/products?supplierId=fourth',
    'catalog/suppliers/fourth/health',
    'discount-codes?active=true',
    `discount-codes/${id}`,
    'announcements?status=DRAFT',
    `announcements/${id}`,
    'payments?page=2&status=PENDING',
    'payments/summary',
    'payments/health',
    'payments/reconciliation?page=1',
    `payments/${id}`,
    'fulfillment?page=2',
    'fulfillment/health',
    'fulfillment/metrics',
    'fulfillment/reconciliation?page=1',
    `fulfillment/${id}`,
    'orders?publicCode=TEST',
    `orders/${id}`,
    'order-resolutions?overdue=true',
    `order-resolutions/${id}`,
    'customers?search=test',
    `customers/${id}`,
    'overview?from=2026-01-01',
    'overview/revenue-timeline?range=today',
    'settings',
    'bot-content',
    'bot-commands',
  ]) {
    const before = calls.length;
    assert.equal((await read(suffix, { cookie: '' })).status, 401, suffix);
    assert.equal(
      (await read(suffix, { authorization: 'Bearer browser-token' })).status,
      400,
      suffix,
    );
    assert.equal(calls.length, before);
    const response = await read(suffix);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.ok(response.headers.get('x-request-id'));
    assert.equal(calls.at(-1)!.path, '/admin/' + suffix);
    assert.equal(calls.at(-1)!.auth, 'Bearer isolated-read-server-access-token');
    assert.equal(calls.at(-1)!.apiKey, undefined);
  }
  const before = calls.length;
  for (const suffix of [
    'suppliers/fourth/products?page=1&page=2',
    'suppliers/fourth/products?raw=true',
    'suppliers/fourth/orders/NaN',
    'suppliers/fourth/balance?page=1',
    'payments?page=1&page=2',
    'payments/health?raw=true',
    'fulfillment?raw=true',
    'orders?status=PENDING&status=PAID',
    'customers?raw=true',
    'order-resolutions?raw=true',
    'discount-codes?active=true&active=false',
    'announcements?raw=true',
    'overview/revenue-timeline?range=today&range=month',
    'overview?raw=true',
    'settings?raw=true',
    'catalog/products?raw=true',
    'catalog/sync-runs?raw=true',
    'supplier/wallet?raw=true',
  ])
    assert.equal((await read(suffix)).status, 400, suffix);
  for (const suffix of [
    'suppliers/fourth/refresh',
    'suppliers/fourth/delivery',
    'suppliers/fourth/orders/123/delivery',
  ])
    assert.equal((await read(suffix)).status, 404, suffix);
  assert.equal(calls.length, before);
  for (const status of [404, 409, 503]) {
    failure = { status, code: 'SUPPLIER_READ_NOT_SUPPORTED' };
    const response = await read('suppliers/fourth/balance');
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, failure.code);
    assert.equal(response.headers.get('retry-after'), '7');
    assert.ok(calls.slice(before).every((call) => call.path === '/admin/suppliers/fourth/balance'));
  }
});
