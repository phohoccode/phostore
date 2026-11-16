import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from './server.js';
import { SupplierReadError } from '@sumistore/catalog';

test('CanBoSo read routes remain admin-scoped and never expose credentials', async () => {
  const calls: string[] = [];
  const service = {
    snapshot: async (endpoint: string) => {
      calls.push('snapshot:' + endpoint);
      return {
        supplier_id: 'canboso',
        fetched_at: '2026-11-16T00:00:00.000Z',
        is_stale: false,
        error_code: null,
        data: { items: [{ supplierOrderId: 'O1', status: 'paid' }] },
      };
    },
    refresh: async (endpoint: string) => {
      calls.push('refresh:' + endpoint);
      return {
        supplier_id: 'canboso',
        fetched_at: '2026-11-16T00:00:00.000Z',
        is_stale: false,
        error_code: null,
        data: [],
      };
    },
  } as never;
  const app = createApi({
    canbosoRead: service,
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer test-owner'
        ? { subject: 'owner', role: 'owner' }
        : null,
  });
  try {
    const denied = await app.inject({ method: 'GET', url: '/admin/suppliers/canboso/products' });
    assert.equal(denied.statusCode, 401);
    const products = await app.inject({
      method: 'GET',
      url: '/admin/suppliers/canboso/products?page=1&limit=10',
      headers: { authorization: 'Bearer test-owner' },
    });
    assert.equal(products.statusCode, 200);
    assert.equal(products.json().data.snapshot.supplier_id, 'canboso');
    assert.equal(products.headers['cache-control'], 'no-store');
    const origin = await app.inject({
      method: 'POST',
      url: '/admin/suppliers/canboso/refresh',
      headers: { authorization: 'Bearer test-owner', origin: 'https://evil.invalid' },
      payload: { endpoint: 'products' },
    });
    assert.equal(origin.statusCode, 403);
    const refreshed = await app.inject({
      method: 'POST',
      url: '/admin/suppliers/canboso/refresh',
      headers: { authorization: 'Bearer test-owner' },
      payload: { endpoint: 'products' },
    });
    assert.equal(refreshed.statusCode, 200);
    assert.deepEqual(calls, ['snapshot:products', 'refresh:products']);
    assert.doesNotMatch(JSON.stringify(products.json()), /password|delivery|customer/);
  } finally {
    await app.close();
  }
});

test('CanBoSo routes reject non-admin identities, invalid pagination and browser refreshes before reading data', async () => {
  let calls = 0;
  const service = {
    snapshot: async () => {
      calls++;
      throw new SupplierReadError('CANBOSO_NOT_CONFIGURED');
    },
    refresh: async () => {
      calls++;
      throw new Error('PRIVATE_BUYER_KEY_SHOULD_NEVER_LEAK');
    },
  } as never;
  const app = createApi({
    canbosoRead: service,
    verifyAdmin: async (request) => {
      if (request.headers.authorization === 'Bearer admin')
        return { subject: 'admin', role: 'admin' };
      if (request.headers.authorization === 'Bearer support') return { denied: 'FORBIDDEN' };
      return null;
    },
  });
  try {
    const support = await app.inject({
      method: 'GET',
      url: '/admin/suppliers/canboso/balance',
      headers: { authorization: 'Bearer support' },
    });
    assert.equal(support.statusCode, 403);
    for (const url of [
      '/admin/suppliers/canboso/products?page=0',
      '/admin/suppliers/canboso/orders?limit=101',
      '/admin/suppliers/canboso/balance?key=private',
    ]) {
      const bad = await app.inject({
        method: 'GET',
        url,
        headers: { authorization: 'Bearer admin' },
      });
      assert.equal(bad.statusCode, 400);
    }
    const crossSite = await app.inject({
      method: 'POST',
      url: '/admin/suppliers/canboso/refresh',
      headers: { authorization: 'Bearer admin', 'sec-fetch-site': 'cross-site' },
      payload: { endpoint: 'balance' },
    });
    assert.equal(crossSite.statusCode, 403);
    assert.equal(calls, 0);
    const missing = await app.inject({
      method: 'GET',
      url: '/admin/suppliers/canboso/balance',
      headers: { authorization: 'Bearer admin' },
    });
    assert.equal(missing.statusCode, 503);
    assert.equal(missing.json().error.code, 'CANBOSO_NOT_CONFIGURED');
    const failed = await app.inject({
      method: 'POST',
      url: '/admin/suppliers/canboso/refresh',
      headers: { authorization: 'Bearer admin' },
      payload: { endpoint: 'balance' },
    });
    assert.equal(failed.statusCode, 503);
    assert.doesNotMatch(failed.body, /PRIVATE|BUYER_KEY/);
    assert.equal(failed.headers['cache-control'], 'no-store');
    assert.equal(
      (await app.inject({ method: 'GET', url: '/suppliers/canboso/balance' })).statusCode,
      404,
    );
  } finally {
    await app.close();
  }
});

test('CanBoSo cooldown exposes bounded retry metadata without leaking supplier details', async () => {
  const app = createApi({
    canbosoRead: {
      snapshot: async () => {
        throw new SupplierReadError('CANBOSO_REFRESH_COOLDOWN', 429, 4123);
      },
      refresh: async () => {
        throw new SupplierReadError('CANBOSO_REFRESH_COOLDOWN', 429, 4123);
      },
    } as never,
    verifyAdmin: async () => ({ subject: 'admin', role: 'admin' }),
  });
  try {
    const response = await app.inject({
      method: 'GET',
      url: '/admin/suppliers/canboso/balance',
      headers: { authorization: 'Bearer admin' },
    });
    assert.equal(response.statusCode, 429);
    assert.equal(response.headers['retry-after'], '5');
    assert.equal(response.json().error.retryAfterSeconds, 5);
  } finally {
    await app.close();
  }
});
