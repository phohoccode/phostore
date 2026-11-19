import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  SupplierRegistry,
  SUPPLIER_CONTRACT_VERSION,
  type RegisteredSupplierAdapter,
  type SupplierOfferSnapshot,
} from '@sumistore/sumistore';
import { CatalogRepository } from './repository.js';
import { CanbosoReadService } from './canboso-read.js';

test('CanBoSo refresh follows SumiStore: it creates unpublished store drafts and preserves admin overrides', async () => {
  const db = await isolatedTestDatabase();
  const repo = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 10000,
  });
  let offers: SupplierOfferSnapshot[] = Array.from({ length: 27 }, (_, i) => ({
    supplierId: 'canboso',
    externalId: `same-${i}`,
    title: `CanBoSo ${i.toString().padStart(2, '0')}`,
    description: 'source',
    productType: 'account',
    price: { amount: '1000', currency: 'VND' },
    stockCount: 10,
    stockStatus: 'IN_STOCK',
    metadata: {},
  }));
  offers[0] = {
    ...offers[0]!,
    metadata: { categoryId: 'emoji:grok', categoryName: 'Grok' },
  };
  offers[0] = { ...offers[0]!, price: { amount: '1.123456789012345678', currency: 'USD' } };
  offers[1] = { ...offers[1]!, price: { amount: '1000.5', currency: 'VND' } };
  offers[2] = {
    ...offers[2]!,
    price: { amount: '0', currency: 'VND' },
    stockCount: 0,
    stockStatus: 'OUT_OF_STOCK',
  };
  offers[3] = {
    ...offers[3]!,
    price: { amount: '9007199254740992', currency: 'VND' },
    stockCount: null,
    stockStatus: 'UNKNOWN',
  };
  const adapter: RegisteredSupplierAdapter = {
    contractVersion: SUPPLIER_CONTRACT_VERSION,
    id: 'canboso',
    status: 'enabled',
    capabilities: {
      pagination: false,
      stockSemantics: 'unknown',
      productTypes: ['account'],
      fulfillment: 'unknown',
      orderLookup: 'supported',
      idempotency: 'unverified',
      currency: 'multi',
      retryAfter: true,
    },
    getProducts: async () => ({ products: [], page: 1, limit: 1, total: 0 }),
    getBalance: async () => 0,
    getOffers: async () => offers,
  };
  const service = new CanbosoReadService(db.pool, new SupplierRegistry().register(adapter), true);
  try {
    await db.pool
      .query(`WITH p AS (INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
      SELECT 'same-'||i,'Sumi '||i,1000,5,'IN_STOCK',true FROM generate_series(0,26) i RETURNING id)
      INSERT INTO store_products(supplier_product_id,display_name) SELECT id,'Sumi' FROM p`);
    await service.refresh('products');
    const source = await repo.offers.list({ supplierId: 'canboso', limit: 100 });
    assert.equal(source.total, 27);
    assert.ok(source.items.every((o) => o.imported && o.storeProductId && !o.isStale));
    assert.deepEqual(source.items[0]!.price, offers[0]!.price);
    assert.equal(source.items[1]!.price!.amount, '1000.500000000000000000');
    assert.equal(source.items[2]!.stockCount, 0);
    assert.equal(source.items[3]!.stockCount, null);
    assert.equal(source.items[3]!.price!.amount, '9007199254740992.000000000000000000');
    const page1 = await repo.list({ supplierId: 'canboso', limit: 25 });
    const page2 = await repo.list({ supplierId: 'canboso', page: 2, limit: 25 });
    assert.equal(page1.total, 27);
    assert.equal(page1.items.length, 25);
    assert.equal(page2.items.length, 2);
    assert.equal(new Set([...page1.items, ...page2.items].map((p) => p.id)).size, 27);
    assert.ok(page1.items.every((p) => p.supplierId === 'canboso'));
    assert.ok(
      page1.items.every((p) => !p.isPublished && !p.effectiveSellable && p.salePriceVnd === null),
    );
    for (const item of source.items.slice(0, 4)) {
      const product = await repo.detail(item.storeProductId!);
      assert.equal(product.supplierCostVnd, item === source.items[2] ? 0 : null);
    }
    assert.equal((await repo.list({})).total, 54);
    assert.equal((await repo.stats({ supplierId: 'canboso' })).total, 27);
    assert.equal((await repo.stats({ supplierId: 'sumistore' })).total, 27);
    assert.equal((await repo.list({ supplierId: 'canboso', search: 'same-26' })).total, 1);
    assert.equal((await repo.stats({ supplierId: 'canboso', search: 'same-26' })).total, 1);
    assert.equal((await repo.offers.list({ supplierId: 'canboso', imported: 'false' })).total, 0);
    const canbosoCategories = await repo.categories({ supplierId: 'canboso' });
    assert.deepEqual(
      canbosoCategories.map(({ name, productCount }) => ({ name, productCount })),
      [{ name: 'Grok', productCount: 1 }],
    );
    const grok = canbosoCategories[0]!;
    assert.equal((await repo.list({ supplierId: 'canboso', categoryId: grok.id })).total, 1);
    const firstId = source.items[0]!.storeProductId!;
    const edited = await repo.update(
      firstId,
      { version: 1, title: 'My title', salePriceVnd: 5000 },
      'test-admin',
    );
    assert.equal(edited.title, 'My title');
    assert.equal(edited.isPublished, false);
    assert.equal(edited.salePriceVnd, 5000);
    const imagePath = `${firstId}/00000000-0000-4000-8000-000000000001.webp`;
    await db.pool.query('UPDATE store_products SET website_image_path=$2 WHERE id=$1', [
      firstId,
      imagePath,
    ]);
    offers = offers.map((o) => ({
      ...o,
      title: 'Changed supplier title',
      price: { amount: '2.25', currency: 'USD' },
    }));
    await db.pool.query(
      "UPDATE supplier_read_state SET fetched_at=now()-interval '2 minutes',last_attempt_at=now()-interval '2 minutes'",
    );
    await service.refresh('products');
    const after = await repo.detail(firstId);
    assert.equal(after.title, 'My title');
    assert.equal(after.salePriceVnd, 5000);
    assert.equal(after.version, 2);
    assert.equal(
      (await db.pool.query('SELECT website_image_path FROM store_products WHERE id=$1', [firstId]))
        .rows[0].website_image_path,
      imagePath,
    );
    assert.equal(
      (await repo.offers.list({ supplierId: 'canboso' })).items[0]!.price!.amount,
      '2.250000000000000000',
    );
  } finally {
    await db.close();
  }
});
