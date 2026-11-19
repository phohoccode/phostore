import test from 'node:test';
import assert from 'node:assert/strict';
import { currentPerformanceTrace } from '@sumistore/config';
import {
  AdminServerApiError,
  AdminServerAuthError,
  createAdminServerClient,
  getAdminSession,
  requireAdmin,
} from './index.js';

const token = 'synthetic.session.token_for_server_tests';
const session = { getAccessToken: async () => token };
test('Vuavia sales SDK forwards explicit approval and never retries the sales mutation',async()=>{
  let calls=0;
  const approval={currency:'VND' as const,confirmedNonIdempotentPurchase:true as const,verificationReference:'Supplier ticket TEST-VND'};
  const client=createAdminServerClient({apiOrigin:'http://127.0.0.1:3001',session,maxGetRetries:2,
    fetchImpl:async(url,init)=>{
      calls++;assert.equal(new URL(String(url)).pathname,'/admin/catalog/suppliers/vuavia/sales');
      assert.equal(init?.method,'POST');assert.deepEqual(JSON.parse(String(init?.body)),{action:'enable',approval});
      return response({error:{code:'UPSTREAM_UNAVAILABLE'}},503);
    },
  });
  await assert.rejects(client.setSupplierSalesEnabled('vuavia',true,approval),/UPSTREAM_UNAVAILABLE/);
  assert.equal(calls,1);
});
test('Vuavia server SDK uses inherited bearer auth and metadata paths; mutations never retry', async () => {
  const calls: Array<{ path: string; method: string }> = [];
  const client = createAdminServerClient({ apiOrigin: 'http://127.0.0.1:3001', session, maxGetRetries: 2,
    fetchImpl: async (url, init) => {
      assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${token}`);
      assert.equal(new Headers(init?.headers).has('X-Api-Key'), false);
      calls.push({ path: new URL(String(url)).pathname, method: init!.method! });
      return response({ data: {} });
    } });
  await client.getVuaviaStatus(); await client.getVuaviaBalance(); await client.getVuaviaProducts({ page: 0, size: 20 });
  await client.getVuaviaOrders(); await client.getVuaviaOrder(101); await client.getVuaviaReconciliation();
  await client.refreshVuavia('products');
  await client.bindVuaviaReference('00000000-0000-4000-8000-000000000001', { externalOrderId: 101, verificationReference: 'TEST supplier confirmation', confirmedWithSupplier: true });
  assert.equal(calls.length, 8);
  assert.equal(calls.filter(call => call.method === 'POST').length, 2);
  assert.ok(calls.every(call => call.path.startsWith('/admin/suppliers/vuavia/')));
  await assert.rejects(client.getVuaviaOrder(0), /INVALID_ORDER_ID/);
});
test('BFF telemetry covers body consumption and retry using the same redacted correlation ID', async () => {
  const logs: string[] = [];
  const originalInfo = console.info;
  console.info = (line: string) => logs.push(line);
  const ids: string[] = [];
  let calls = 0;
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (_url, init) => {
      const id = new Headers(init?.headers).get('x-request-id')!;
      assert.equal(currentPerformanceTrace()?.correlationId, id);
      ids.push(id);
      if (++calls === 1) return response({ error: 'PRIVATE_FAILURE' }, 503);
      return new Response(
        new ReadableStream({
          start(controller) {
            setTimeout(() => {
              controller.enqueue(new TextEncoder().encode('{"data":[]}'));
              controller.close();
            }, 25);
          },
        }),
      );
    },
  });
  try {
    assert.deepEqual(await client.getCatalogCategories(), []);
    assert.equal(ids.length, 2);
    assert.equal(ids[0], ids[1]);
    const summary = JSON.parse(logs[0]!);
    assert.equal(summary.correlationId, ids[0]);
    assert.equal(summary.bffApiCount, 1);
    assert.equal(summary.bffApiFailed, 0);
    assert.ok(summary.bffApiTotalMs >= 110);
    assert.doesNotMatch(logs.join('\n'), /PRIVATE_FAILURE|synthetic.session|catalog\/categories/);
    assert.equal(currentPerformanceTrace(), undefined);
  } finally {
    console.info = originalInfo;
  }
});
test('P17 server client preserves revisions and evidence without retrying Owner mutations', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const payload = { revision: 3, reference: 'isolated-reference', hash: 'a'.repeat(64) };
  let calls = 0;
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    maxGetRetries: 2,
    fetchImpl: async (url, init) => {
      calls++;
      assert.equal(
        new URL(String(url)).pathname,
        `/admin/order-resolutions/${id}/PENDING_CONFIRMATION`,
      );
      assert.equal(init?.method, 'POST');
      assert.equal(init?.cache, 'no-store');
      assert.deepEqual(JSON.parse(String(init?.body)), payload);
      assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${token}`);
      return response({ error: { code: 'REVISION_CONFLICT' }, requestId: 'p17-test' }, 409);
    },
  });
  await assert.rejects(client.updateOrderResolution(id, 'PENDING_CONFIRMATION', payload), {
    statusCode: 409,
    code: 'REVISION_CONFLICT',
    requestId: 'p17-test',
  });
  assert.equal(calls, 1);
});

test('P17 server client exposes the bounded overdue review queue', async () => {
  let path = '';
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (url) => {
      path = new URL(String(url)).pathname + new URL(String(url)).search;
      return response({ data: { items: [], page: 1, limit: 25, total: 0 } });
    },
  });
  await client.listOrderResolutions({ overdue: true });
  assert.equal(path, '/admin/order-resolutions?overdue=true');
});
test('P16C recovery actions use exact authenticated paths, bounded request and no mutation retry', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  for (const action of ['manualReviewFulfillment', 'retryFulfillmentDelivery'] as const) {
    let calls = 0;
    const client = createAdminServerClient({
      apiOrigin: 'http://127.0.0.1:3001',
      session,
      fetchImpl: async (url, init) => {
        calls++;
        assert.equal(
          new URL(String(url)).pathname,
          `/admin/fulfillment/${id}/${action === 'manualReviewFulfillment' ? 'manual-review' : 'retry-delivery'}`,
        );
        assert.equal(init?.body, '{}');
        assert.equal(init?.method, 'POST');
        assert.ok(init?.signal);
        assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${token}`);
        return response(
          { error: { code: 'DELIVERY_RETRY_UNSAFE' }, requestId: 'qa-correlation' },
          409,
        );
      },
    });
    await assert.rejects(client[action](id), {
      code: 'DELIVERY_RETRY_UNSAFE',
      statusCode: 409,
      requestId: 'qa-correlation',
    });
    assert.equal(calls, 1);
  }
  const malformed = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async () => response({ success: true }),
  });
  await assert.rejects(malformed.manualReviewFulfillment(id), { code: 'ADMIN_INVALID_RESPONSE' });
});
test('wallet refresh uses a single authenticated server POST and never retries upstream errors', async () => {
  let calls = 0;
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    maxGetRetries: 2,
    fetchImpl: async (input, init) => {
      calls++;
      assert.equal(String(input), 'http://127.0.0.1:3001/admin/supplier/wallet/refresh');
      assert.equal(init?.method, 'POST');
      assert.equal(init?.cache, 'no-store');
      assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${token}`);
      return response({ error: { code: 'SUPPLIER_HTTP_500' }, requestId: 'safe-wallet-id' }, 502);
    },
  });
  await assert.rejects(client.refreshWallet(), { code: 'SUPPLIER_HTTP_500', statusCode: 502 });
  assert.equal(calls, 1);
});
test('server client preserves bounded supplier retry metadata', async () => {
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async () =>
      response({ error: { code: 'CANBOSO_REFRESH_COOLDOWN', retryAfterSeconds: 7 }, requestId: 'retry-id' }, 429, {
        'retry-after': '7',
      }),
  });
  await assert.rejects(client.getCanbosoBalance(), (error: unknown) => {
    assert.ok(error instanceof AdminServerApiError);
    assert.equal(error.code, 'CANBOSO_REFRESH_COOLDOWN');
    assert.equal(error.retryAfterSeconds, 7);
    return true;
  });
});
test('CanBoSo GET and refresh unwrap only the generic envelope and preserve domain snapshot', async () => {
  const snapshot = {
    supplier_id: 'canboso', fetched_at: '2026-11-16T00:00:00.000Z',
    last_attempt_at: '2026-11-16T00:00:00.000Z', is_stale: false, error_code: null,
    data: { supplierId: 'canboso', money: { amount: '18.259259123456789123', currency: 'USD' }, updatedAt: null },
  };
  const methods: string[] = [];
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001', session,
    fetchImpl: async (_input, init) => {
      methods.push(init!.method!);
      return response({ data: { snapshot }, requestId: 'contract-test' });
    },
  });
  assert.deepEqual(await client.getCanbosoBalance(), { snapshot });
  assert.deepEqual(await client.refreshCanboso('balance'), { snapshot });
  assert.deepEqual(methods, ['GET', 'POST']);
});
function response(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}
test('session helpers fail closed and do not treat browser role headers as authority', async () => {
  assert.equal(await getAdminSession({ getAccessToken: async () => null }), null);
  await assert.rejects(requireAdmin({ getAccessToken: async () => 'short' }), AdminServerAuthError);
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (_url, init) => {
      assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${token}`);
      assert.equal(new Headers(init?.headers).get('x-admin-role'), null);
      return response({
        data: {
          botHealth: 'UNKNOWN',
          supplierHealth: 'UNKNOWN',
          lastSuccessfulSyncAt: null,
          latestRun: null,
        },
        requestId: 'r1',
      });
    },
  });
  assert.equal((await client.requireAdmin()).source, 'SERVER_SESSION');
});
test('catalog reads, versioned PATCH and sync polling use exact paths, no-store and only GET retries', async () => {
  const calls: Array<{ method: string; path: string; body?: string | undefined }> = [];
  let first = true;
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (url, init) => {
      const target =
        typeof url === 'string' || url instanceof URL ? new URL(url) : new URL(url.url);
      calls.push({
        method: init?.method ?? 'GET',
        path: target.pathname + target.search,
        ...(init?.body === undefined ? {} : { body: init.body as string }),
      });
      assert.equal(init?.cache, 'no-store');
      if (first && init?.method === 'GET') {
        first = false;
        return response({ error: { code: 'TEMPORARY' }, requestId: 'r-retry' }, 503);
      }
      if (init?.method === 'PATCH')
        return response({
          data: { id: '00000000-0000-4000-8000-000000000001' },
          requestId: 'r-patch',
        });
      if (init?.method === 'POST')
        return response(
          {
            data: { id: '00000000-0000-4000-8000-000000000002', status: 'RUNNING' },
            requestId: 'r-post',
          },
          202,
        );
      return response({
        data: {
          id: '00000000-0000-4000-8000-000000000002',
          kind: 'FULL',
          status: 'SUCCEEDED',
          startedAt: '2026-11-03T00:00:00.000Z',
          completedAt: '2026-11-03T00:00:01.000Z',
          pages: 1,
          productsSeen: 0,
          productsWritten: 0,
          categoriesSeen: 0,
          unavailableCount: 0,
          errorCode: null,
          durationMs: 1000,
        },
        requestId: 'r-get',
      });
    },
  });
  const run = await client.getCatalogSyncRun('00000000-0000-4000-8000-000000000002');
  assert.equal(run.status, 'SUCCEEDED');
  await client.updateCatalogProduct('00000000-0000-4000-8000-000000000001', {
    version: 2,
    isPublished: false,
  });
  await client.startCatalogSync({ kind: 'FULL' });
  assert.equal(calls[0]!.method, 'GET');
  assert.equal(calls.filter((c) => c.method === 'GET').length, 2);
  assert.equal(
    calls.find((c) => c.method === 'PATCH')!.body,
    JSON.stringify({ version: 2, isPublished: false }),
  );
  assert.equal(calls.find((c) => c.method === 'POST')!.body, JSON.stringify({ kind: 'FULL' }));
});
test('API origin, IDs, errors and non-idempotent requests fail closed', async () => {
  assert.doesNotThrow(() => createAdminServerClient({ apiOrigin: 'http://api:3001', session }));
  for (const origin of [
    'http://api:3002',
    'http://api.evil.test:3001',
    'http://api:3001/path',
    'http://user:pass@api:3001',
  ])
    assert.throws(() => createAdminServerClient({ apiOrigin: origin, session }));
  assert.throws(() => createAdminServerClient({ apiOrigin: 'http://evil.test', session }));
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (_url, init) => {
      assert.equal(init?.method, 'POST');
      return response({ error: { code: 'SYNC_ALREADY_RUNNING' }, requestId: 'safe-id' }, 409);
    },
  });
  await assert.rejects(client.startCatalogSync({ kind: 'FULL' }), (error: unknown) => {
    assert.ok(error instanceof AdminServerApiError);
    assert.equal(error.code, 'SYNC_ALREADY_RUNNING');
    assert.equal(error.requestId, 'safe-id');
    return true;
  });
  await assert.rejects(client.getCatalogProduct('not-a-uuid'), /INVALID_PRODUCT_ID/);
});
test('catalog publish validation keeps safe reason codes for the admin UI', async () => {
  let calls = 0;
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    requestId: 'publish-safe-id',
    fetchImpl: async (_url, options) => {
      calls++;
      assert.equal(new Headers(options?.headers).get('x-request-id'), 'publish-safe-id');
      return response(
        {
          error: {
            code: 'PUBLISH_VALIDATION_FAILED',
            reasonCodes: ['SUPPLIER_DATA_STALE', 'TITLE_APPROVAL_REQUIRED', 'SECRET_LEAK'],
          },
          requestId: 'publish-safe-id',
        },
        422,
      );
    },
  });
  await assert.rejects(
    client.updateCatalogProduct('00000000-0000-4000-8000-000000000001', {
      version: 1,
      isPublished: true,
    }),
    (error: unknown) => {
      assert.ok(error instanceof AdminServerApiError);
      assert.deepEqual(error.reasonCodes, ['SUPPLIER_DATA_STALE', 'TITLE_APPROVAL_REQUIRED']);
      assert.equal(error.requestId, 'publish-safe-id');
      return true;
    },
  );
  assert.equal(calls, 1);
  assert.throws(
    () =>
      createAdminServerClient({
        apiOrigin: 'http://localhost:3001',
        session,
        requestId: 'unsafe\r\nheader',
      }),
    /ADMIN_REQUEST_ID_INVALID/,
  );
});
test('a GET may refresh an expired server session once; PATCH is never retried after auth failure', async () => {
  let tokenValue = 'initial.session.token_value_12345';
  let calls = 0;
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session: {
      getAccessToken: async () => tokenValue,
      refresh: async () => {
        tokenValue = 'refreshed.session.token_value_12345';
        return tokenValue;
      },
    },
    fetchImpl: async (_url, init) => {
      calls++;
      if (calls === 1) return response({ error: 'admin_auth_required', requestId: 'expired' }, 401);
      assert.equal(new Headers(init?.headers).get('authorization'), `Bearer ${tokenValue}`);
      return response({
        data: {
          botHealth: 'UNKNOWN',
          supplierHealth: 'UNKNOWN',
          lastSuccessfulSyncAt: null,
          latestRun: null,
        },
      });
    },
  });
  await client.getCatalogHealth();
  assert.equal(calls, 2);

  const patch = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async () =>
      response({ error: 'admin_auth_required', requestId: 'expired-patch' }, 401),
  });
  await assert.rejects(
    patch.updateCatalogProduct('00000000-0000-4000-8000-000000000001', {
      version: 1,
      isPublished: false,
    }),
    (error: unknown) =>
      error instanceof AdminServerAuthError && error.requestId === 'expired-patch',
  );
});

test('orders, customers, overview and settings use allowlisted read paths', async () => {
  const paths: string[] = [];
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (url) => {
      const target =
        typeof url === 'string' || url instanceof URL ? new URL(url) : new URL(url.url);
      paths.push(target.pathname + target.search);
      if (target.pathname === '/admin/orders')
        return response({ data: { items: [], page: 1, limit: 10, total: 0 } });
      if (target.pathname === '/admin/customers')
        return response({ data: { items: [], page: 1, limit: 10, total: 0 } });
      if (target.pathname === '/admin/overview')
        return response({ data: { workerState: 'UNKNOWN' } });
      return response({ data: { available: false, values: null, updatedAt: null } });
    },
  });
  await client.listOrders({ page: 1, limit: 10, status: 'PAID' });
  await client.listCustomers({ page: 1, limit: 10 });
  await client.getOverview();
  await client.getSettings();
  assert.deepEqual(paths, [
    '/admin/orders?page=1&limit=10&status=PAID',
    '/admin/customers?page=1&limit=10',
    '/admin/overview',
    '/admin/settings',
  ]);
  await assert.rejects(client.getOrder('not-a-uuid'), /INVALID_ORDER_ID/);
});

test('null query values from Next URLSearchParams are omitted instead of serialized as null', async () => {
  const paths: string[] = [];
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (url) => {
      const target =
        typeof url === 'string' || url instanceof URL ? new URL(url) : new URL(url.url);
      paths.push(target.pathname + target.search);
      if (target.pathname === '/admin/catalog/products')
        return response({ data: { items: [], page: 1, limit: 25, total: 0 } });
      return response({ data: { items: [], page: 1, limit: 15, total: 0 } });
    },
  });
  // The BFF's URLSearchParams.get() returns null when a filter is absent.
  await client.getCatalogProducts({ page: 1, limit: 25, status: null as never });
  await client.listPayments({ page: 1, limit: 15, status: null as never });
  await client.listFulfillments({ page: 1, limit: 15, status: null as never });
  assert.deepEqual(paths, [
    '/admin/catalog/products?page=1&limit=25',
    '/admin/payments?page=1&limit=15',
    '/admin/fulfillment?page=1&limit=15',
  ]);
});
