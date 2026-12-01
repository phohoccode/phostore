import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { createVuaviaSupplierAdapter } from '@sumistore/sumistore';
import { VuaviaReadService } from './vuavia-read.js';
import { CatalogRepository } from './repository.js';
import { CatalogSyncPersistence } from './sync-persistence.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
const source = (id: number, price = 1000, stockCount = 5) => ({
  id,
  name: `Source ${id}`,
  price,
  stockCount,
  deliveryType: 'AUTO',
  categoryId: 1,
  categoryName: 'Category',
});
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
async function age() {
  await db.pool.query(
    "UPDATE supplier_read_state SET last_attempt_at=now()-interval '2 minutes',fetched_at=now()-interval '2 minutes' WHERE supplier_id='vuavia'",
  );
}
function service(fetchImpl: typeof fetch) {
  return new VuaviaReadService(
    db.pool,
    createVuaviaSupplierAdapter({ apiKey: 'fixture-only', fetchImpl, maxRetries: 0 }),
  );
}

test('migration defaults disabled, independently gates currency and offers, hides drafts from customers', async () => {
  const row = (
    await db.pool.query(
      "SELECT s.status,pc.* FROM suppliers s CROSS JOIN vuavia_purchase_control pc WHERE s.id='vuavia'",
    )
  ).rows[0]!;
  assert.equal(row.status, 'DISABLED');
  assert.equal(row.enabled, false);
  assert.equal(row.currency_verified, false);
  await assert.rejects(
    db.pool.query('UPDATE vuavia_purchase_control SET enabled=true'),
    /check constraint/,
  );
  await assert.rejects(
    db.pool.query(
      "INSERT INTO supplier_offers(supplier_id,external_product_id,enabled) VALUES('vuavia','999',true)",
    ),
    /VUAVIA_OFFER_NOT_APPROVED/,
  );
});

test('metadata refresh persists Vuavia data without reading the JSONB snapshot back', async () => {
  await db.pool.query(
    "DELETE FROM store_products WHERE supplier_offer_id IN (SELECT id FROM supplier_offers WHERE supplier_id='vuavia')",
  );
  await db.pool.query("DELETE FROM supplier_offers WHERE supplier_id='vuavia'");
  await db.pool.query("DELETE FROM supplier_read_state WHERE supplier_id='vuavia'");
  const queries: string[] = [];
  const originalQuery = db.pool.query.bind(db.pool) as (
    input: unknown,
    values?: unknown[],
  ) => Promise<unknown>;
  db.pool.query = (async (input: unknown, values?: unknown[]) => {
    queries.push(
      typeof input === 'string' ? input : String((input as { text?: string }).text ?? ''),
    );
    return originalQuery(input, values);
  }) as typeof db.pool.query;
  try {
    const read = service(async () =>
      ok({ content: [source(701)], totalElements: 1, totalPages: 1, number: 0, size: 100 }),
    );
    const metadata = await read.refreshMetadata('products');
    assert.equal('data' in metadata, false);
    assert.equal(
      queries.some((query) => /SELECT\s+data[,\s]/i.test(query)),
      false,
    );
    const snapshot = await read.snapshot('products');
    assert.equal(Array.isArray(snapshot.data), true);
    assert.equal((snapshot.data as Array<{ externalId: string }>)[0]?.externalId, '701');
    await age();
  } finally {
    db.pool.query = originalQuery as typeof db.pool.query;
    await db.pool.query(
      "DELETE FROM store_products WHERE supplier_offer_id IN (SELECT id FROM supplier_offers WHERE supplier_id='vuavia')",
    );
    await db.pool.query("DELETE FROM supplier_offers WHERE supplier_id='vuavia'");
    await db.pool.query("DELETE FROM supplier_read_state WHERE supplier_id='vuavia'");
  }
});

test('atomic multipage upsert keeps supplier identity, Admin overrides, publication and prices intact', async () => {
  await db.pool.query(
    "INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status) VALUES('8','Sumi collision',500,2,'IN_STOCK')",
  );
  let price = 1000,
    stock = 5;
  const read = service(async (url) => {
    const page = Number(new URL(String(url)).searchParams.get('page'));
    return ok({
      content: [source(page ? 9 : 8, price, stock)],
      totalElements: 2,
      totalPages: 2,
      number: page,
      size: 100,
    });
  });
  await read.refresh('products', 'test:owner');
  const products = (
    await db.pool.query(
      "SELECT s.*,o.external_product_id,o.price_currency FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id WHERE o.supplier_id='vuavia' ORDER BY o.external_product_id",
    )
  ).rows;
  assert.equal(products.length, 2);
  assert.equal(products[0]!.sale_price_vnd, null);
  assert.equal(products[0]!.sellable, false);
  assert.equal(products[0]!.price_currency, 'VND');
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 60,
    lowBalanceVnd: 1,
  });
  await repository.update(
    products[0]!.id,
    { version: 1, title: 'Admin title', description: 'Admin description', salePriceVnd: 5000 },
    'test:admin',
  );
  await age();
  price = 1500;
  stock = 3;
  await read.refresh('products');
  const updated = (
    await db.pool.query(
      'SELECT s.*,o.price_amount,o.stock_count FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id WHERE s.id=$1',
      [products[0]!.id],
    )
  ).rows[0]!;
  assert.equal(updated.display_name, 'Admin title');
  assert.equal(updated.display_description, 'Admin description');
  assert.equal(updated.sale_price_vnd, '5000');
  assert.equal(Number(updated.price_amount), 1500);
  assert.equal(updated.stock_count, 3);
  assert.equal(updated.sellable, false);
  assert.equal(
    (await db.pool.query("SELECT name FROM supplier_products WHERE supplier_product_id='8'"))
      .rows[0]!.name,
    'Sumi collision',
  );
  assert.equal((await repository.offers.list({ supplierId: 'vuavia' })).total, 2);
  assert.equal((await repository.list({ supplierId: 'vuavia' })).total, 2);
  const view = await repository.detail(products[0]!.id);
  assert.equal(view.supplierCostVnd, 1500);
  assert.equal(view.categoryName, 'Category');
  assert.equal(view.deliveryType, 'AUTO');
  assert.equal(view.supplierId, 'vuavia');
  assert.equal(view.effectiveSellable, false);
  assert.ok(view.warnings.includes('SUPPLIER_UNAVAILABLE'));
  const categories = await repository.categories({ supplierId: 'vuavia' });
  assert.equal(categories.length, 1);
  assert.equal(categories[0]!.name, 'Category');
  assert.equal(categories[0]!.productCount, 2);
  assert.equal(view.categoryId, categories[0]!.id);
  assert.equal((await repository.list({ supplierId: 'vuavia', categoryId: view.categoryId })).total, 2);
  assert.equal((await repository.stats({ supplierId: 'vuavia', categoryId: view.categoryId })).total, 2);
  assert.deepEqual(await repository.categories({ supplierId: 'canboso' }), []);
  assert.equal((await repository.publicList({})).total, 0);
});

test('supplier category IDs stay isolated across syncs and fractional VND is not rounded into cost', async () => {
  const repository = new CatalogRepository(db.pool, { minMarginBps: 1000, maxAgeSeconds: 60, lowBalanceVnd: 1 });
  await db.pool.query("INSERT INTO categories(supplier_category_id,name) VALUES('1','Sumi category')");
  const sumi = await repository.categories({ supplierId: 'sumistore' });
  assert.equal(sumi.length, 1);
  assert.equal(sumi[0]!.name, 'Sumi category');
  assert.notEqual(sumi[0]!.id, (await repository.categories({ supplierId: 'vuavia' }))[0]!.id);
  // A full SumiStore sync must not deactivate another supplier's category.
  await db.pool.query("INSERT INTO catalog_sync_runs(id,kind,status,actor_subject,completed_at) VALUES(gen_random_uuid(),'FULL','SUCCEEDED','test:owner',now())");
  const run = (await db.pool.query("INSERT INTO catalog_sync_runs(id,kind,status,actor_subject) VALUES(gen_random_uuid(),'FULL','RUNNING','test:owner') RETURNING id")).rows[0]!.id;
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await new CatalogSyncPersistence({ batchSize: 100, maxMissingBps: 10000 }).persist(client, run,
      [{ externalId: '8', title: 'Sumi updated', description: null, costVnd: 500, stockCount: 2, stockStatus: 'IN_STOCK', active: true, categoryId: '1', categoryName: 'Sumi category' }],
      [{ externalId: '1', name: 'Sumi category' }], 'FULL', new AbortController().signal);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK'); throw error;
  } finally { client.release(); }
  assert.equal((await repository.categories({ supplierId: 'vuavia' }))[0]!.active, true);
  await age();
  await service(async () => ok({ content: [source(8, 160000, 4), { ...source(9, 1.5), categoryId: null, categoryName: null, deliveryType: 'MANUAL' }], totalElements: 2, totalPages: 1, number: 0, size: 100 })).refresh('products');
  const items = (await repository.list({ supplierId: 'vuavia' })).items;
  const whole = items.find(p => p.supplier.externalId === '8')!;
  const fraction = items.find(p => p.supplier.externalId === '9')!;
  assert.equal(whole.supplierCostVnd, 160000);
  assert.equal(whole.availableStock, 4);
  assert.equal(whole.salePriceVnd, 5000);
  assert.equal(fraction.supplierCostVnd, null);
  assert.equal(fraction.categoryName, 'Chưa phân loại');
  assert.equal(fraction.deliveryType, 'MANUAL');
  assert.equal((await repository.list({ supplierId: 'vuavia', categoryId: whole.categoryId })).total, 1);
  assert.equal((await repository.publicList({})).total, 0);
});
test('a later page failure, duplicate IDs or draft insert failure cannot erase stock or commit a partial catalog', async () => {
  for (const outcome of ['network', 'duplicate', 'database']) {
    await age();
    const previous = (
      await db.pool.query(
        "SELECT external_product_id,price_amount,stock_count,last_synced_at FROM supplier_offers WHERE supplier_id='vuavia' ORDER BY external_product_id",
      )
    ).rows;
    if (outcome === 'database')
      await db.pool
        .query(`CREATE FUNCTION reject_vuavia_draft() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'TEST_FAIL'; END $$;
      CREATE TRIGGER reject_vuavia_draft BEFORE INSERT ON store_products FOR EACH ROW EXECUTE FUNCTION reject_vuavia_draft()`);
    try {
      const read = service(async (url) => {
        const page = Number(new URL(String(url)).searchParams.get('page'));
        if (page && outcome === 'network') throw new Error('connection reset');
        return ok({
          content: [source(outcome === 'duplicate' ? 8 : page ? 10 : 8, 3000, 0)],
          totalElements: 2,
          totalPages: 2,
          number: page,
          size: 100,
        });
      });
      await assert.rejects(
        outcome === 'network' ? read.refreshMetadata('products') : read.refresh('products'),
      );
      assert.deepEqual(
        (
          await db.pool.query(
            "SELECT external_product_id,price_amount,stock_count,last_synced_at FROM supplier_offers WHERE supplier_id='vuavia' ORDER BY external_product_id",
          )
        ).rows,
        previous,
      );
      assert.equal((await read.snapshot('products')).is_stale, true);
    } finally {
      if (outcome === 'database')
        await db.pool.query(
          'DROP TRIGGER reject_vuavia_draft ON store_products; DROP FUNCTION reject_vuavia_draft()',
        );
    }
  }
});
test('wallet VND confirmation preserves amount and purchase gates; detail/history cannot expose delivery payload', async () => {
  await age();
  const data = {
    id: 1,
    status: 'DELIVERED',
    quantity: 1,
    totalAmount: 10,
    createdAt: '2024-01-15T10:30:00Z',
    deliveredItems: ['private-account|private-password'],
    deliveryNote: 'private-note',
    apiKey: 'echo-secret',
  };
  const read = service(async (url) =>
    ok(
      String(url).includes('/wallet/')
        ? { balance: 10.5 }
        : String(url).endsWith('/orders/1')
          ? data
          : { content: [data], totalElements: 1, totalPages: 1, number: 0 },
    ),
  );
  const balance = await read.refresh('balance');
  assert.deepEqual(balance.data.money, { amount: '10.5', currency: 'VND' });
  // Existing cached balances need no supplier call or data migration to show VND.
  await db.pool.query(`UPDATE supplier_read_state SET data=jsonb_set(data,'{money,currency}','"UNVERIFIED"')
    WHERE supplier_id='vuavia' AND endpoint='balance'`);
  const cached = await read.snapshot('balance');
  assert.deepEqual(cached.data.money, { amount: '10.5', currency: 'VND' });
  assert.deepEqual(cached.fetched_at, balance.fetched_at);
  assert.deepEqual(cached.last_attempt_at, balance.last_attempt_at);
  assert.equal(cached.is_stale, false);
  const control = (await db.pool.query('SELECT * FROM vuavia_purchase_control WHERE singleton')).rows[0];
  assert.equal(control.enabled, false);
  assert.equal(control.currency_verified, false);
  const detail = await read.order(1),
    history = await read.listOrders({});
  assert.equal(detail.deliveredCount, 1);
  assert.doesNotMatch(
    JSON.stringify({ detail, history }),
    /private-account|private-password|private-note|echo-secret|deliveredItems/,
  );
});

test('refreshing Vuavia products reactivates previously deactivated vuavia categories for storefront visibility', async () => {
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 60,
    lowBalanceVnd: 1,
  });
  await age();
  await service(async () =>
    ok({ content: [source(8, 10000, 10)], totalElements: 1, totalPages: 1, number: 0, size: 100 }),
  ).refresh('products');

  await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='vuavia'");
  await db.pool.query(
    "UPDATE vuavia_purchase_control SET enabled=true,currency_verified=true,approved_by='test:owner',approved_at=now(),verification_reference='test-ref' WHERE singleton",
  );
  await db.pool.query(
    "UPDATE supplier_offers SET enabled=true WHERE supplier_id='vuavia' AND external_product_id='8'",
  );

  const productRow = (
    await db.pool.query(
      "SELECT s.id FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id WHERE o.supplier_id='vuavia' AND o.external_product_id='8'",
    )
  ).rows[0]!;
  await db.pool.query(
    "UPDATE store_products SET display_name='TikTok Demo',sale_price_vnd=15000,sellable=true,overrides_updated_at=now() WHERE id=$1",
    [productRow.id],
  );
  await db.pool.query(
    "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED','store_product',$1,'{\"fields\":[\"title\"]}')",
    [productRow.id],
  );

  // Simulate historical deactivation of vuavia:* category
  await db.pool.query("UPDATE categories SET active=false WHERE supplier_category_id='vuavia:1'");
  assert.equal((await repository.publicList({ q: 'TikTok Demo' })).total, 0);

  // Syncing Vuavia products must restore active=true on returned categories
  await age();
  await service(async () =>
    ok({ content: [source(8, 10000, 10)], totalElements: 1, totalPages: 1, number: 0, size: 100 }),
  ).refresh('products');

  const vuaviaCategories = await repository.categories({ supplierId: 'vuavia' });
  assert.equal(vuaviaCategories[0]!.active, true);
  assert.equal((await repository.publicList({ q: 'TikTok Demo' })).total, 1);
  assert.equal((await repository.publicCategories()).some((c) => c.name === 'Category'), true);
});
