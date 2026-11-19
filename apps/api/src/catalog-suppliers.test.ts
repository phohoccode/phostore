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
  CanbosoSalesControl,
  SupplierSalesControl,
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
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM payment_intents')).rows[0].n, 0);
  } finally {
    await app.close();
    await db.close();
  }
});

test('CanBoSo sales route performs one authenticated activation action', async () => {
  const db = await isolatedTestDatabase();
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 10000,
  });
  const offer = (
    await db.pool.query(
      `INSERT INTO supplier_offers(supplier_id,external_product_id,enabled,title,product_type,
        price_amount,price_currency,stock_count,stock_status,metadata,last_synced_at)
       VALUES('canboso','route-ready',false,'Ready','account',10000,'VND',3,'IN_STOCK','{}',now())
       RETURNING id`,
    )
  ).rows[0]!.id;
  await db.pool.query(
    "INSERT INTO store_products(supplier_offer_id,display_name,sale_price_vnd,sellable) VALUES($1,'Ready',15000,true)",
    [offer],
  );
  const read = {
    isConfigured: true,
    refresh: async (endpoint: string) =>
      endpoint === 'balance'
        ? { data: { money: { currency: 'VND', amount: '100000' } } }
        : { data: { items: [], total: 0, page: 1, limit: 50 } },
  } as unknown as CanbosoReadService;
  const sales = new CanbosoSalesControl(db.pool, read, true);
  const supplierSales = new SupplierSalesControl([['canboso', sales]]);
  const app = createApi({
    logger: pino({ level: 'silent' }),
    catalog: { repository, supplierSales },
    verifyAdmin: async () => ({ subject: 'route-owner', role: 'owner' }),
  });
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/admin/catalog/suppliers/canboso/sales',
      payload: { action: 'enable' },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.enabled, true);
    assert.equal(
      (await db.pool.query('SELECT enabled FROM supplier_offers WHERE id=$1', [offer])).rows[0]!
        .enabled,
      true,
    );
  } finally {
    await app.close();
    await db.close();
  }
});

test('supplier sync makes editable CanBoSo products available without an import request', async () => {
  const db = await isolatedTestDatabase();
  const registry = new SupplierRegistry();
  let vendorCalls = 0;
  registry.offers = async () => {
    vendorCalls++;
    return [
      {
        supplierId: 'canboso',
        externalId: 'api-auto',
        title: 'Source',
        description: null,
        productType: 'account',
        price: { amount: '1000', currency: 'VND' },
        stockCount: 10,
        stockStatus: 'IN_STOCK',
        metadata: {},
      },
    ];
  };
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 10000,
  });
  const service = new CanbosoReadService(db.pool, registry, true);
  const app = createApi({
    logger: pino({ level: 'silent' }),
    catalog: { repository },
    canbosoRead: service,
    verifyAdmin: async () => ({ subject: randomUUID(), role: 'admin' }),
  });
  try {
    const sync = await app.inject({
      method: 'POST',
      url: '/admin/catalog/suppliers/canboso/sync',
      payload: {},
    });
    assert.equal(sync.statusCode, 200);
    const products = (
      await app.inject({ url: '/admin/catalog/products?supplierId=canboso' })
    ).json().data;
    assert.equal(products.total, 1);
    const product = products.items[0];
    assert.equal(product.title, 'Source');
    assert.equal(product.isPublished, false);
    assert.equal(product.salePriceVnd, null);
    assert.equal(product.supplierCostVnd, 1000);
    const edit = await app.inject({
      method: 'PATCH',
      url: `/admin/catalog/products/${product.id}`,
      payload: { version: product.version, title: 'My product', salePriceVnd: 2000 },
    });
    assert.equal(edit.statusCode, 200);
    assert.equal(edit.json().data.title, 'My product');
    assert.equal(edit.json().data.salePriceVnd, 2000);
    assert.equal(edit.json().data.isPublished, false);
    await app.inject({ method: 'POST', url: '/admin/catalog/suppliers/canboso/sync', payload: {} });
    assert.equal(vendorCalls, 1);
    assert.equal((await repository.list({ supplierId: 'canboso' })).total, 1);
    assert.equal((await repository.stats({ supplierId: 'canboso' })).total, 1);
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: `/admin/catalog/offers/${randomUUID()}/import`,
          payload: {},
        })
      ).statusCode,
      404,
    );
  } finally {
    await app.close();
    await db.close();
  }
});
