import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  SupplierRegistry,
  SUPPLIER_CONTRACT_VERSION,
  type RegisteredSupplierAdapter,
  type SupplierOfferSnapshot,
} from '@sumistore/sumistore';
import { CatalogRepository, CatalogPublishValidationError } from './repository.js';
import { CanbosoReadService } from './canboso-read.js';

test('multi-supplier catalog separates sources, pages store products, and imports one safe draft per offer', async (t) => {
  const db = await isolatedTestDatabase();
  const actor = randomUUID();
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
    await t.test(
      'unbound offers retain exact source currency and are absent from the store list',
      async () => {
        const source = await repo.offers.list({ supplierId: 'canboso', limit: 100 });
        assert.equal(source.total, 27);
        assert.deepEqual(source.items[0]!.price, offers[0]!.price);
        assert.equal(source.items[1]!.price!.amount, '1000.500000000000000000');
        assert.equal(source.items[2]!.stockCount, 0);
        assert.equal(source.items[3]!.stockCount, null);
        assert.equal(source.items[3]!.price!.amount, '9007199254740992.000000000000000000');
        assert.ok(
          source.items.every((o) => !o.imported && o.storeProductId === null && !o.isStale),
        );
        assert.equal((await repo.list({ supplierId: 'canboso' })).total, 0);
        assert.equal((await repo.list({})).total, 27);
        assert.equal((await repo.offers.list({ supplierId: 'canboso', page: 999 })).total, 27);
      },
    );
    const source = (await repo.offers.list({ supplierId: 'canboso', limit: 100 })).items;
    let storeId = '';
    await t.test(
      'concurrent import creates one unpublished draft, no enablement, one audit',
      async () => {
        const results = await Promise.all(
          Array.from({ length: 5 }, () => repo.offers.importDraft(source[0]!.offerId, actor)),
        );
        assert.equal(results.filter((r) => r.created).length, 1);
        assert.equal(new Set(results.map((r) => r.storeProductId)).size, 1);
        storeId = results[0]!.storeProductId;
        assert.notEqual(storeId, source[0]!.offerId);
        const draft = await repo.detail(storeId);
        assert.equal(draft.supplierId, 'canboso');
        assert.equal(draft.salePriceVnd, null);
        assert.equal(draft.supplierCostVnd, null);
        assert.equal(draft.isPublished, false);
        assert.equal(draft.effectiveSellable, false);
        assert.equal(
          (
            await db.pool.query(
              "SELECT count(*)::int n FROM audit_logs WHERE action='STORE_PRODUCT_IMPORTED' AND aggregate_id=$1",
              [storeId],
            )
          ).rows[0].n,
          1,
        );
        assert.equal(
          (
            await db.pool.query('SELECT enabled FROM supplier_offers WHERE id=$1', [
              source[0]!.offerId,
            ])
          ).rows[0].enabled,
          false,
        );
        assert.equal(
          (await db.pool.query('SELECT enabled FROM canboso_purchase_control')).rows[0].enabled,
          false,
        );
        await assert.rejects(
          repo.update(
            storeId,
            { version: 1, title: 'Approved', salePriceVnd: 2000, isPublished: true },
            actor,
          ),
          CatalogPublishValidationError,
        );
        assert.equal((await repo.publicList({})).total, 0);
      },
    );
    await t.test(
      'supplier filters apply before pagination and stats/search scopes agree',
      async () => {
        for (const offer of source.slice(1)) await repo.offers.importDraft(offer.offerId, actor);
        const page1 = await repo.list({ supplierId: 'canboso', limit: 25 });
        const page2 = await repo.list({ supplierId: 'canboso', page: 2, limit: 25 });
        assert.equal(page1.total, 27);
        assert.equal(page1.items.length, 25);
        assert.equal(page2.items.length, 2);
        assert.equal(new Set([...page1.items, ...page2.items].map((p) => p.id)).size, 27);
        assert.ok(page1.items.every((p) => p.supplierId === 'canboso'));
        assert.equal((await repo.stats({ supplierId: 'canboso' })).total, 27);
        assert.equal((await repo.stats({ supplierId: 'sumistore' })).total, 27);
        assert.equal((await repo.list({})).total, 54);
        const query = { supplierId: 'canboso', search: 'same-26' };
        assert.equal((await repo.list(query)).total, 1);
        assert.equal((await repo.stats(query)).total, 1);
        assert.equal(
          (await repo.offers.list({ supplierId: 'canboso', imported: 'false' })).total,
          0,
        );
        assert.deepEqual(await repo.categories({ supplierId: 'canboso' }), []);
        for (const product of [source[0]!, source[1]!, source[3]!])
          assert.equal(
            (
              await repo.detail(
                (await repo.offers.importDraft(product.offerId, actor)).storeProductId,
              )
            ).supplierCostVnd,
            null,
          );
        await assert.rejects(repo.list({ supplierId: 'bogus' }), /INVALID_QUERY/);
        await assert.rejects(repo.stats({ supplierId: 'bogus' }), /INVALID_QUERY/);
        await assert.rejects(repo.offers.list({ imported: 'yes' }), /INVALID_QUERY/);
      },
    );
    await t.test('refresh and reimport preserve store overrides and source identity', async () => {
      await repo.update(
        storeId,
        { version: 1, title: 'My title', salePriceVnd: 5000, description: 'My description' },
        actor,
      );
      const imagePath = `${storeId}/${randomUUID()}.webp`;
      // Use a valid storage path without any storage/network operation.
      await db.pool.query('UPDATE store_products SET website_image_path=$2 WHERE id=$1', [
        storeId,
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
      assert.equal((await repo.offers.importDraft(source[0]!.offerId, actor)).created, false);
      const product = await repo.detail(storeId);
      assert.equal(product.title, 'My title');
      assert.equal(product.description, 'My description');
      assert.equal(product.salePriceVnd, 5000);
      assert.equal(product.version, 2);
      assert.equal(
        (
          await db.pool.query('SELECT website_image_path FROM store_products WHERE id=$1', [
            storeId,
          ])
        ).rows[0].website_image_path,
        imagePath,
      );
      assert.equal(
        (await repo.offers.list({ supplierId: 'canboso' })).items[0]!.price!.amount,
        '2.250000000000000000',
      );
      assert.equal((await service.catalogHealth()).freshness, 'FRESH');
      await db.pool.query(
        "UPDATE supplier_offers SET last_synced_at=now()-interval '2 minutes' WHERE id=$1",
        [source[0]!.offerId],
      );
      assert.ok((await repo.detail(storeId)).warnings.includes('SUPPLIER_DATA_STALE'));
      assert.equal(
        (await repo.offers.list({ supplierId: 'canboso' })).items.find(
          (o) => o.offerId === source[0]!.offerId,
        )!.isStale,
        true,
      );
    });
  } finally {
    await db.close();
  }
});
