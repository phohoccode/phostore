import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  CatalogRepository,
  CatalogSync,
  CanbosoReadService,
  SupplierReadError,
} from '@sumistore/catalog';
import { SupplierRegistry } from '@sumistore/sumistore';
import { createApi } from './server.js';

test('catalog source routes enforce auth, validate requests and dispatch the selected supplier only', async () => {
  const db = await isolatedTestDatabase();
  const actor = randomUUID();
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 10000,
  });
  const sync = new CatalogSync(
    db.pool,
    {
      categories: async () => {
        throw new Error('not dispatched');
      },
      products: async () => {
        throw new Error('not dispatched');
      },
      product: async () => {
        throw new Error('not dispatched');
      },
      balance: async () => {
        throw new Error('not dispatched');
      },
    },
    { batchSize: 10, maxPages: 10, timeoutMs: 5000, lowBalanceVnd: 10000, maxMissingBps: 6000 },
    true,
  );
  const service = new CanbosoReadService(db.pool, new SupplierRegistry(), false);
  let refreshCalls = 0;
  service.refresh = async (endpoint) => {
    assert.equal(endpoint, 'products');
    refreshCalls++;
    if (refreshCalls > 1) throw new SupplierReadError('CANBOSO_REFRESH_COOLDOWN', 429, 12000);
    return {
      supplier_id: 'canboso',
      fetched_at: new Date().toISOString(),
      last_attempt_at: new Date().toISOString(),
      is_stale: false,
      error_code: null,
      data: { items: [], total: 0, page: 1, limit: 50 },
    };
  };
  const app = createApi({
    logger: pino({ level: 'silent' }),
    catalog: { repository, sync },
    canbosoRead: service,
    verifyAdmin: async (req) =>
      req.headers.authorization === 'Bearer test' ? { subject: actor, role: 'admin' } : null,
  });
  const headers = { authorization: 'Bearer test' };
  try {
    for (const url of ['/admin/catalog/offers', '/admin/catalog/suppliers/canboso/health']) {
      assert.equal((await app.inject({ url })).statusCode, 401);
    }
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: `/admin/catalog/offers/${randomUUID()}/import`,
          payload: {},
        })
      ).statusCode,
      401,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/catalog/suppliers/canboso/sync',
          payload: {},
        })
      ).statusCode,
      401,
    );
    const health = await app.inject({ url: '/admin/catalog/suppliers/canboso/health', headers });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().data.errorCode, 'CANBOSO_NOT_CONFIGURED');
    assert.equal(health.json().data.freshness, 'UNKNOWN');
    assert.equal(health.headers['cache-control'], 'no-store');
    assert.equal(
      (await app.inject({ url: '/admin/catalog/offers?supplierId=canboso', headers })).json().data
        .total,
      0,
    );
    for (const url of [
      '/admin/catalog/products?supplierId=bogus',
      '/admin/catalog/products/stats?supplierId=bogus',
      '/admin/catalog/offers?imported=yes',
      '/admin/catalog/categories?supplierId=bogus',
      '/admin/catalog/offers?raw=true',
    ]) {
      assert.equal((await app.inject({ url, headers })).statusCode, 400, url);
    }
    for (const payload of [
      { kind: 'PRODUCT', productId: 'same-id' },
      { supplierId: 'sumistore' },
      [],
    ]) {
      assert.equal(
        (
          await app.inject({
            method: 'POST',
            url: '/admin/catalog/suppliers/canboso/sync',
            headers,
            payload,
          })
        ).statusCode,
        400,
      );
    }
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/catalog/suppliers/bogus/sync',
          headers,
          payload: {},
        })
      ).statusCode,
      400,
    );
    const canboso = await app.inject({
      method: 'POST',
      url: '/admin/catalog/suppliers/canboso/sync',
      headers,
      payload: {},
    });
    assert.equal(canboso.statusCode, 200);
    assert.equal(canboso.json().data.mode, 'SNAPSHOT');
    assert.equal(canboso.json().data.supplierId, 'canboso');
    assert.equal(
      (await db.pool.query('SELECT count(*)::int n FROM catalog_sync_runs')).rows[0].n,
      0,
    );
    const cooldown = await app.inject({
      method: 'POST',
      url: '/admin/catalog/suppliers/canboso/sync',
      headers,
      payload: {},
    });
    assert.equal(cooldown.statusCode, 429);
    assert.equal(cooldown.headers['retry-after'], '12');
    assert.equal(cooldown.json().error.retryAfterSeconds, 12);
    const sumi = await app.inject({
      method: 'POST',
      url: '/admin/catalog/suppliers/sumistore/sync',
      headers,
      payload: {},
    });
    assert.equal(sumi.statusCode, 202);
    assert.equal(sumi.json().data.mode, 'RUN');
    assert.equal(sumi.json().data.supplierId, 'sumistore');
    assert.equal(refreshCalls, 2);
    const offerId = (
      await db.pool
        .query(`INSERT INTO supplier_offers(supplier_id,external_product_id,title,last_synced_at)
      VALUES('canboso','api-import','Source',now()) RETURNING id`)
    ).rows[0].id;
    const importUrl = `/admin/catalog/offers/${offerId}/import`;
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: importUrl,
          headers,
          payload: { salePriceVnd: 1000 },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: importUrl,
          headers: { ...headers, origin: 'https://browser.test' },
          payload: {},
        })
      ).statusCode,
      403,
    );
    const imported = await app.inject({ method: 'POST', url: importUrl, headers, payload: {} });
    assert.equal(imported.statusCode, 200);
    assert.equal(imported.json().data.created, true);
    const again = await app.inject({ method: 'POST', url: importUrl, headers, payload: {} });
    assert.deepEqual(again.json().data, {
      storeProductId: imported.json().data.storeProductId,
      created: false,
    });
    assert.equal(
      (await app.inject({ url: '/admin/catalog/products?supplierId=canboso', headers })).json().data
        .total,
      1,
    );
    assert.equal(
      (
        await app.inject({ url: '/admin/catalog/products/stats?supplierId=canboso', headers })
      ).json().data.total,
      1,
    );
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM payment_intents')).rows[0].n, 0);
  } finally {
    await app.close();
    await db.close();
  }
});
