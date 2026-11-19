import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from './repository.js';

test('0062 backfills Vuavia cost and namespaced categories without enabling or repricing the store', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0061_vuavia_integration.sql' });
  try {
    const sumi = (await db.pool.query("INSERT INTO categories(supplier_category_id,name) VALUES('5','Sumi original') RETURNING id")).rows[0]!;
    const offer = (await db.pool.query(`INSERT INTO supplier_offers(supplier_id,external_product_id,title,product_type,
      price_amount,price_currency,stock_count,stock_status,last_synced_at,metadata)
      VALUES('vuavia','8','Acc Việt Nữ 50-1000 Bạn Bè Trên 18 Tuổi','opaque',160000,'UNVERIFIED',4,'IN_STOCK',now(),
      '{"deliveryType":"AUTO","categoryId":5,"categoryName":"Via"}') RETURNING id,last_synced_at`)).rows[0]!;
    const store = (await db.pool.query(`INSERT INTO store_products(supplier_offer_id,display_name,sale_price_vnd,sellable)
      VALUES($1,'Admin approved title',200000,false) RETURNING id,version`, [offer.id])).rows[0]!;
    const gates = (await db.pool.query("SELECT s.status,pc.* FROM suppliers s CROSS JOIN vuavia_purchase_control pc WHERE s.id='vuavia'")).rows;
    const repository = new CatalogRepository(db.pool, { minMarginBps: 1000, maxAgeSeconds: 60, lowBalanceVnd: 1 });
    // During rollout the Admin cost is readable even before old rows are relabelled.
    assert.equal((await repository.detail(store.id)).supplierCostVnd, 160000);
    const sql = await readFile(new URL('../../../supabase/migrations/0062_vuavia_catalog_metadata.sql', import.meta.url), 'utf8');
    await db.pool.query(sql);
    const detail = await repository.detail(store.id);
    assert.equal(detail.categoryName, 'Via');
    assert.notEqual(detail.categoryId, sumi.id);
    assert.equal(detail.deliveryType, 'AUTO');
    assert.equal(detail.supplierCostVnd, 160000);
    assert.equal(detail.availableStock, 4);
    assert.equal(detail.title, 'Admin approved title');
    assert.equal(detail.salePriceVnd, 200000);
    assert.equal(detail.version, store.version);
    assert.equal(detail.isPublished, false);
    assert.equal(detail.effectiveSellable, false);
    const categories = await repository.categories({ supplierId: 'vuavia' });
    assert.equal(categories[0]!.name, 'Via');
    assert.equal(categories[0]!.productCount, 1);
    assert.equal((await repository.categories({ supplierId: 'sumistore' }))[0]!.id, sumi.id);
    assert.equal((await repository.categories()).length, 2);
    assert.equal((await repository.list({ supplierId: 'vuavia', categoryId: detail.categoryId })).total, 1);
    assert.equal((await repository.list({ supplierId: 'sumistore', categoryId: detail.categoryId })).total, 0);
    const projection = (await db.pool.query('SELECT * FROM catalog_supplier_projection WHERE id=$1', [offer.id])).rows[0]!;
    assert.equal(projection.category_id, detail.categoryId);
    assert.equal(projection.cost_price_vnd, '160000');
    assert.equal(projection.supplier_active, false);
    assert.deepEqual(projection.synced_at, offer.last_synced_at);
    assert.deepEqual((await db.pool.query("SELECT s.status,pc.* FROM suppliers s CROSS JOIN vuavia_purchase_control pc WHERE s.id='vuavia'")).rows, gates);
    assert.equal((await repository.publicList({})).total, 0);
    assert.deepEqual(await repository.publicCategories(), []);
  } finally {
    await db.close();
  }
});
