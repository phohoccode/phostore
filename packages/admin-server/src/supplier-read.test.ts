import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminServerClient } from './index.js';

test('generic supplier SDK uses bounded metadata routes and server credentials for a fourth source', async () => {
  const calls: string[] = [];
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    maxGetRetries: 0,
    session: { getAccessToken: async () => 'synthetic-supplier-read-server-token' },
    fetchImpl: async (url, init) => {
      const path = new URL(String(url));
      calls.push(path.pathname + path.search);
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('authorization'), 'Bearer synthetic-supplier-read-server-token');
      assert.equal(headers.has('x-api-key'), false);
      assert.equal(init?.cache, 'no-store');
      assert.equal(init?.method, 'GET');
      return Response.json({ data: { source: 'fourth' } });
    },
  });
  assert.deepEqual(await client.getSupplierRead('fourth', 'products', { page: 2, limit: 25 }), {
    source: 'fourth',
  });
  await client.getSupplierRead('fourth', 'orders', {}, 123);
  assert.deepEqual(calls, [
    '/admin/suppliers/fourth/products?page=2&limit=25',
    '/admin/suppliers/fourth/orders/123',
  ]);
  await assert.rejects(client.getSupplierRead('../fourth', 'balance'), /INVALID_SUPPLIER_ID/);
  await assert.rejects(
    client.getSupplierRead('fourth', 'products', { raw: 'true' }),
    /INVALID_QUERY/,
  );
  assert.equal(calls.length, 2);
});
