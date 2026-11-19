import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminServerClient } from './index.js';
import { AdminServerTransport } from './transport.js';
import { composeAdminServerApi } from './domains/compose.js';

const token = 'synthetic-domain-server-token-1234567890';
const session = { getAccessToken: async () => token };

test('domain composition keeps server bearer auth and detached methods', async () => {
  const calls: { path: string; method: string; auth: string | null; apiKey: string | null }[] = [];
  const transport = new AdminServerTransport({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    maxGetRetries: 0,
    fetchImpl: async (url, init) => {
      const headers = new Headers(init?.headers);
      const parsed = new URL(String(url));
      calls.push({
        path: parsed.pathname + parsed.search,
        method: init?.method ?? 'GET',
        auth: headers.get('authorization'),
        apiKey: headers.get('x-api-key'),
      });
      assert.equal(init?.cache, 'no-store');
      return Response.json({ data: { items: [], total: 0, marker: String(url) } });
    },
  });
  const api = composeAdminServerApi(transport);
  const { listPayments } = api;
  await listPayments({ page: 2, limit: 20, search: 'a & b' });
  await api.listCustomers({ page: 1, search: 'user@example.test' });
  assert.deepEqual(calls, [
    {
      path: '/admin/payments?page=2&limit=20&search=a+%26+b',
      method: 'GET',
      auth: 'Bearer ' + token,
      apiKey: null,
    },
    {
      path: '/admin/customers?page=1&search=user%40example.test',
      method: 'GET',
      auth: 'Bearer ' + token,
      apiKey: null,
    },
  ]);
});

test('supplier domain rejects invalid generic paths before transport I/O', async () => {
  let calls = 0;
  const api = composeAdminServerApi(
    new AdminServerTransport({
      apiOrigin: 'http://127.0.0.1:3001',
      session,
      maxGetRetries: 0,
      fetchImpl: async () => {
        calls++;
        return Response.json({ data: {} });
      },
    }),
  );
  await assert.rejects(api.getSupplierRead('../fourth', 'balance'), /INVALID_SUPPLIER_ID/);
  await assert.rejects(api.getSupplierRead('fourth', 'products', { raw: 'true' }), /INVALID_QUERY/);
  assert.equal(calls, 0);
});

test('catalog image domain preserves binary bodies, content type and optimistic versions', async () => {
  const calls: {
    method: string;
    body: unknown;
    contentType: string | null;
    version: string | null;
  }[] = [];
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session,
    fetchImpl: async (_url, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        method: init?.method ?? 'GET',
        body: init?.body,
        contentType: headers.get('content-type'),
        version: headers.get('if-match'),
      });
      return Response.json({ data: { version: 8 } });
    },
  });
  const id = '00000000-0000-4000-8000-000000000001';
  const bytes = new Uint8Array([0, 255, 1, 2]);
  const { uploadCatalogProductImage, removeCatalogProductImage } = client;
  await uploadCatalogProductImage(id, 7, bytes, 'image/png');
  await removeCatalogProductImage(id, 8);
  assert.deepEqual(calls, [
    { method: 'PUT', body: bytes, contentType: 'image/png', version: '"7"' },
    { method: 'DELETE', body: undefined, contentType: null, version: '"8"' },
  ]);
  await assert.rejects(
    uploadCatalogProductImage(id, 8, new Uint8Array(), 'image/png'),
    /INVALID_PRODUCT_IMAGE_REQUEST/,
  );
  assert.equal(calls.length, 2);
});

test('public server SDK factory rejects browser execution before session or network access', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
  try {
    assert.throws(
      () => createAdminServerClient({ apiOrigin: 'http://127.0.0.1:3001', session }),
      /ADMIN_SERVER_ONLY/,
    );
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
