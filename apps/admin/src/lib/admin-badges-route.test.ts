import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { NextRequest } from 'next/server';

test('GET /api/admin/badges aggregates all 4 badge sources and handles partial/auth/outage cases', async () => {
  let mode: 'ok' | 'partial_503' | 'all_503' | 'upstream_401' = 'ok';

  const upstream = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (mode === 'upstream_401') {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: { code: 'UNAUTHORIZED' }, requestId: 'up-401' }));
      return;
    }
    if (mode === 'all_503') {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: { code: 'ADMIN_DATA_UNAVAILABLE' }, requestId: 'up-503' }));
      return;
    }
    if (req.url?.startsWith('/admin/orders')) {
      res.end(
        JSON.stringify({ data: { items: [], page: 1, limit: 1, total: 2 }, requestId: 'r1' }),
      );
      return;
    }
    if (req.url === '/admin/payments/summary') {
      if (mode === 'partial_503') {
        res.statusCode = 503;
        res.end(JSON.stringify({ error: { code: 'PAYMENTS_DOWN' }, requestId: 'up-p503' }));
        return;
      }
      res.end(
        JSON.stringify({
          data: {
            currency: 'VND',
            mode: 'TEST',
            totalCount: 10,
            paidCount: 5,
            paidAmountVnd: 100000,
            pendingCount: 2,
            pendingAmountVnd: 50000,
            expiredCount: 0,
            canceledCount: 0,
            failedCount: 1,
            reviewCount: 3,
          },
          requestId: 'r2',
        }),
      );
      return;
    }
    if (req.url === '/admin/fulfillment/metrics') {
      res.end(
        JSON.stringify({
          data: {
            mode: 'TEST',
            purchasedCount: 4,
            deliveredCount: 2,
            reviewCount: 5,
            deliveryFailureCount: 1,
          },
          requestId: 'r3',
        }),
      );
      return;
    }
    if (req.url === '/admin/supplier/wallet') {
      res.end(
        JSON.stringify({
          data: {
            supplierBalanceVnd: 50000,
            supplierBalanceCheckedAt: new Date().toISOString(),
            lowBalanceThresholdVnd: 100000,
            isLowBalance: true,
            freshness: 'FRESH',
            lastErrorCode: null,
            recentTransactions: [],
          },
          requestId: 'r4',
        }),
      );
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const addr = upstream.address();
  assert.ok(addr && typeof addr === 'object');

  const prevNodeEnv = process.env.NODE_ENV;
  const prevApiOrigin = process.env.ADMIN_API_ORIGIN;
  const prevInternalBase = process.env.INTERNAL_API_BASE_URL;

  let setTestSessionStore:
    ((store: import('@sumistore/admin-server').AdminSessionStore | null) => void) | null = null;

  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
    process.env.ADMIN_API_ORIGIN = `http://127.0.0.1:${addr.port}`;
    process.env.INTERNAL_API_BASE_URL = `http://127.0.0.1:${addr.port}`;

    const sessionMod = await import('./server/session');
    const routeMod = await import('../app/api/admin/[...path]/route');
    const { DevMemorySessionStore, getAdminSessionManager } = sessionMod;
    setTestSessionStore = sessionMod.setTestSessionStore;
    const { GET } = routeMod;

    const store = new DevMemorySessionStore();
    setTestSessionStore(store);
    const manager = getAdminSessionManager();
    const established = await manager.establish({
      subject: '00000000-0000-4000-8000-000000000001',
      role: 'OWNER',
      accessToken: 'test_access_token_12345678901234567890',
      refreshToken: 'test_refresh_token',
      expiresAt: Date.now() + 60_000,
    });
    const cookiePair = established.cookie.split(';')[0]!;

    const makeReq = (withCookie = true) =>
      new NextRequest('http://localhost:3000/api/admin/badges', {
        method: 'GET',
        headers: withCookie ? { cookie: cookiePair } : {},
      });

    // 1. Unauthenticated -> 401
    const unauthRes = await GET(makeReq(false), { params: Promise.resolve({ path: ['badges'] }) });
    assert.equal(unauthRes.status, 401);

    // 2. All 4 ok -> 200 with full counts
    mode = 'ok';
    const okRes = await GET(makeReq(true), { params: Promise.resolve({ path: ['badges'] }) });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.deepEqual(okJson.data, {
      attentionCount: 2,
      paymentReviewCount: 3,
      fulfillmentAttentionCount: 5,
      isLowBalance: true,
    });

    // 3. Partial 503 -> 200 with null only for failed subsystem
    mode = 'partial_503';
    const partialRes = await GET(makeReq(true), { params: Promise.resolve({ path: ['badges'] }) });
    assert.equal(partialRes.status, 200);
    const partialJson = await partialRes.json();
    assert.deepEqual(partialJson.data, {
      attentionCount: 2,
      paymentReviewCount: null,
      fulfillmentAttentionCount: 5,
      isLowBalance: true,
    });

    // 4. All 503 -> 503
    mode = 'all_503';
    const downRes = await GET(makeReq(true), { params: Promise.resolve({ path: ['badges'] }) });
    assert.equal(downRes.status, 503);

    // 5. Upstream 401 -> 401
    mode = 'upstream_401';
    const authErrRes = await GET(makeReq(true), { params: Promise.resolve({ path: ['badges'] }) });
    assert.equal(authErrRes.status, 401);
  } finally {
    setTestSessionStore?.(null);
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    if (prevApiOrigin === undefined) delete process.env.ADMIN_API_ORIGIN;
    else process.env.ADMIN_API_ORIGIN = prevApiOrigin;
    if (prevInternalBase === undefined) delete process.env.INTERNAL_API_BASE_URL;
    else process.env.INTERNAL_API_BASE_URL = prevInternalBase;
    upstream.close();
  }
});
