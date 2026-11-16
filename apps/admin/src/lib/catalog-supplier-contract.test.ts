import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminServerClient } from '@sumistore/admin-server';
import { LiveAdminDataProvider } from './admin-data-provider';
import { dispatchAdminReadRoute } from './server/admin-bff-read-handler';

test('provider forwards supplier scope, abort options, source ids and CSRF-protected mutations', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method: string; csrf: string | null; body: unknown }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method ?? 'GET',
      csrf: new Headers(init?.headers).get('x-csrf-token'),
      body: init?.body,
    });
    return Response.json({ data: { total: 0, items: [] }, requestId: 'catalog-test' });
  };
  try {
    const provider = new LiveAdminDataProvider('test-csrf');
    const options = { signal: new AbortController().signal };
    await provider.getCatalogProducts({ supplierId: 'canboso', page: 2 });
    await provider.getCatalogProductStats({ supplierId: 'canboso', search: 'sample' }, options);
    await provider.getCatalogProductStats(options);
    await provider.getCatalogOffers({ supplierId: 'canboso', imported: 'false', limit: 25 });
    await provider.getCatalogCategories({ supplierId: 'canboso' }, options);
    await provider.getCatalogSupplierHealth('canboso', options);
    await provider.syncCatalogSupplier('canboso', options);
    await provider.importCatalogOffer('00000000-0000-4000-8000-000000000001', options);
    const urls = calls.map((c) => c.url);
    assert.match(urls[0]!, /page=2&supplierId=canboso/);
    assert.equal(urls[1], '/api/admin/catalog/products/stats?supplierId=canboso&search=sample');
    assert.equal(urls[2], '/api/admin/catalog/products/stats');
    assert.equal(urls[3], '/api/admin/catalog/offers?supplierId=canboso&imported=false&limit=25');
    assert.equal(urls[4], '/api/admin/catalog/categories?supplierId=canboso');
    assert.equal(urls[5], '/api/admin/catalog/suppliers/canboso/health');
    assert.equal(urls[6], '/api/admin/catalog/suppliers/canboso/sync');
    for (const call of calls.slice(6)) {
      assert.equal(call.method, 'POST');
      assert.equal(call.csrf, 'test-csrf');
      assert.equal(call.body, '{}');
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('BFF reads preserve catalog scope and reject unknown, duplicate or invalid filter keys', async () => {
  const requests: URL[] = [];
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session: { getAccessToken: async () => 'synthetic-test-token-1234567890' },
    fetchImpl: async (url: RequestInfo | URL) => {
      requests.push(new URL(String(url)));
      return Response.json({ data: { total: 0, items: [] } });
    },
  });
  const read = (suffix: string) => {
    const request = new NextRequest(`https://admin.test/api/admin/${suffix}`);
    const key = new URL(request.url).pathname.replace('/api/admin/', '');
    return dispatchAdminReadRoute({
      request,
      key,
      path: key.split('/'),
      requestId: 'test',
      client,
      errorResponse: (status, code) => NextResponse.json({ error: { code } }, { status }),
      successResponse: (data) => NextResponse.json({ data }),
    });
  };
  assert.equal((await read('catalog/products?supplierId=canboso&page=2')).status, 200);
  assert.equal(requests[0]!.searchParams.get('supplierId'), 'canboso');
  assert.equal(requests[0]!.searchParams.get('page'), '2');
  await read('catalog/products/stats?supplierId=canboso&search=test');
  assert.equal(requests[1]!.searchParams.get('search'), 'test');
  await read('catalog/offers?supplierId=canboso&imported=false');
  assert.equal(requests[2]!.searchParams.get('imported'), 'false');
  await read('catalog/suppliers/canboso/health');
  assert.equal(requests[3]!.pathname, '/admin/catalog/suppliers/canboso/health');
  const before = requests.length;
  for (const path of [
    'catalog/products?supplierId=unknown',
    'catalog/products?supplierId=canboso&supplierId=sumistore',
    'catalog/products?supplier=canboso',
    'catalog/offers?imported=yes',
    'catalog/suppliers/canboso/health?raw=true',
  ])
    assert.equal((await read(path)).status, 400);
  assert.equal(requests.length, before);
});
