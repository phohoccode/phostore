import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from './repository.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
const policy = { minMarginBps: 1000, maxAgeSeconds: 3600, lowBalanceVnd: 1000 };

async function fixture(categoryName = 'Public test') {
  const category = randomUUID(),
    supplier = randomUUID(),
    product = randomUUID();
  await db.pool.query(
    `INSERT INTO categories(id,supplier_category_id,name) VALUES($1,$2,$3)`,
    [category, randomUUID(), categoryName],
  );
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at)
    VALUES($1,$2,$3,'Private source',1000,5,'IN_STOCK',true,now())`,
    [supplier, randomUUID(), category],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at)
    VALUES($1,$2,'Public test',2000,true,now())`,
    [product, supplier],
  );
  await db.pool.query(
    `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    VALUES('STORE_PRODUCT_UPDATED','store_product',$1,'{"fields":["title"]}')`,
    [product],
  );
  return { category, supplier, product };
}

test('public stock uses the newest observation, expires after 45s and matches SQL filters', async () => {
  const { category, supplier, product } = await fixture();
  const repo = new CatalogRepository(db.pool, policy);
  const cases = [
    ['2 minutes', '60 seconds', 'OUT_OF_STOCK', 'UNKNOWN', 'STALE'],
    ['2 hours', '1 second', 'AVAILABLE', 'AVAILABLE', 'FRESH'],
    ['2 minutes', '1 second', 'OUT_OF_STOCK', 'OUT_OF_STOCK', 'FRESH'],
    ['1 second', '60 seconds', 'OUT_OF_STOCK', 'AVAILABLE', 'FRESH'],
    ['2 minutes', '-60 seconds', 'AVAILABLE', 'UNKNOWN', 'STALE'],
    ['2 minutes', '1 second', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN'],
    ['2 minutes', '1 second', 'UNRECOGNIZED', 'UNKNOWN', 'UNKNOWN'],
  ];
  for (const [syncAge, checkAge, status, availability, freshness] of cases) {
    await db.pool.query(
      `UPDATE supplier_products SET synced_at=now()-$2::interval,
      availability_checked_at=now()-$3::interval,availability_status=$4 WHERE id=$1`,
      [supplier, syncAge, checkAge, status],
    );
    const detail = await repo.publicDetail(`product-${product}`);
    assert.equal(
      detail.availability,
      availability,
      cases
        .indexOf(cases.find((c) => c[0] === syncAge && c[1] === checkAge && c[2] === status)!)
        .toString(),
    );
    assert.equal(detail.stockFreshness, freshness);
    for (const filter of ['AVAILABLE', 'OUT_OF_STOCK', 'UNKNOWN']) {
      const page = await repo.publicList({ category, availability: filter });
      assert.equal(page.total, filter === availability ? 1 : 0);
      if (page.items[0]) assert.equal(page.items[0].availability, availability);
    }
    const home = await repo.publicHome();
    assert.equal(home.products.items.find((p) => p.id === product)?.availability, availability);
  }
  // A zero-stock snapshot may not be overridden by a positive preflight,
  // even when that preflight is newer.
  await db.pool.query(
    `UPDATE supplier_products SET stock_qty=0,stock_status='OUT_OF_STOCK',
      synced_at=now()-interval '2 seconds',availability_checked_at=now()-interval '1 second',
      availability_status='AVAILABLE' WHERE id=$1`,
    [supplier],
  );
  assert.equal((await repo.publicDetail(`product-${product}`)).availability, 'OUT_OF_STOCK');
  const outOfStock = await repo.publicList({ category, availability: 'OUT_OF_STOCK' });
  assert.equal(outOfStock.total, 1);
  assert.equal(outOfStock.items[0]?.availability, 'OUT_OF_STOCK');
  assert.equal((await repo.publicList({ category, availability: 'AVAILABLE' })).total, 0);
  const home = await repo.publicHome();
  assert.equal(home.products.items.find((p) => p.id === product)?.availability, 'OUT_OF_STOCK');
});

test('public quantities follow the same fresh inventory observation across detail, list and home', async () => {
  const { category, supplier, product } = await fixture();
  const repo = new CatalogRepository(db.pool, policy);
  const assertQuantity = async (quantity: number | null) => {
    assert.equal((await repo.publicDetail(`product-${product}`)).stockQuantity, quantity);
    assert.equal((await repo.publicList({ category })).items[0]?.stockQuantity, quantity);
    assert.equal(
      (await repo.publicHome()).products.items.find((p) => p.id === product)?.stockQuantity,
      quantity,
    );
  };
  await assertQuantity(5);
  await db.pool.query(
    `UPDATE supplier_products SET synced_at=now()-interval '2 minutes',
      availability_checked_at=now()-interval '1 second',availability_status='AVAILABLE',
      availability_stock_qty=2 WHERE id=$1`,
    [supplier],
  );
  await assertQuantity(2);
  await db.pool.query(`UPDATE supplier_products SET availability_stock_qty=NULL WHERE id=$1`, [supplier]);
  // A fresh availability check with no count must not fall back to an older count.
  await assertQuantity(null);
  await db.pool.query(
    `UPDATE supplier_products SET availability_stock_qty=2,availability_status='UNKNOWN' WHERE id=$1`,
    [supplier],
  );
  await assertQuantity(null);
  await db.pool.query(
    `UPDATE supplier_products SET availability_status='AVAILABLE',
      availability_checked_at=now()-interval '60 seconds' WHERE id=$1`,
    [supplier],
  );
  await assertQuantity(null);
  await db.pool.query(
    `UPDATE supplier_products SET availability_checked_at=now()-interval '1 second',
      availability_status='OUT_OF_STOCK',availability_stock_qty=0 WHERE id=$1`,
    [supplier],
  );
  await assertQuantity(0);
  await db.pool.query(
    `UPDATE supplier_products SET stock_qty=0,stock_status='OUT_OF_STOCK',synced_at=now()-interval '2 seconds',
      availability_status='AVAILABLE',availability_stock_qty=2 WHERE id=$1`,
    [supplier],
  );
  await assertQuantity(0);
  await db.pool.query(`UPDATE supplier_products SET synced_at=now()-interval '2 hours' WHERE id=$1`, [supplier]);
  await assertQuantity(null);
});

test('public catalog hides SumiStore products when the source sales gate is disabled', async () => {
  const { category, product } = await fixture();
  const repo = new CatalogRepository(db.pool, policy);
  await db.pool.query("UPDATE suppliers SET status='DISABLED' WHERE id='sumistore'");
  try {
    assert.equal((await repo.publicList({ category })).total, 0);
    await assert.rejects(repo.publicDetail(`product-${product}`), /PRODUCT_NOT_FOUND/);
    assert.equal((await repo.publicHome()).products.items.some((item) => item.id === product), false);
  } finally {
    await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='sumistore'");
  }
});

test('home categories and products share a repeatable snapshot during concurrent catalog changes', async () => {
  const { category, supplier, product } = await fixture('Public snapshot test');
  let changed = false;
  const wrapped = {
    async connect() {
      const client = await db.pool.connect();
      return {
        async query(sql: string, values?: unknown[]) {
          const result = await client.query(sql, values);
          if (sql.includes('COUNT(s.id)::integer AS product_count') && !changed) {
            changed = true;
            await db.pool.query('UPDATE categories SET active=false WHERE id=$1', [category]);
          }
          return result;
        },
        release() {
          client.release();
        },
      };
    },
  } as unknown as Pool;
  const home = await new CatalogRepository(wrapped, policy).publicHome();
  assert.equal(changed, true);
  assert.equal(home.categories.find((c) => c.id === category)?.productCount, 1);
  assert.ok(home.products.items.some((p) => p.id === product));
  assert.equal((await new CatalogRepository(db.pool, policy).publicList({ category })).total, 0);
  await db.pool.query('DELETE FROM store_products WHERE id=$1', [product]);
  await db.pool.query('DELETE FROM supplier_products WHERE id=$1', [supplier]);
});

test('traffic counters and 16 request leases are shared across repository instances and expire safely', async () => {
  const a = new CatalogRepository(db.pool, policy),
    b = new CatalogRepository(db.pool, policy);
  const ip = '192.0.2.1';
  await db.pool.query(
    `INSERT INTO public_catalog_rate_limits(bucket_start,client_ip,request_count)
    VALUES(date_trunc('minute',clock_timestamp()),$1,599)`,
    [ip],
  );
  const limit = await Promise.all([
    a.claimPublicCatalogRequest(ip),
    b.claimPublicCatalogRequest(ip),
  ]);
  assert.equal(limit.filter(Boolean).length, 1, 'the 600th request is atomic across instances');
  for (const token of limit) if (token) await a.releasePublicCatalogRequest(token);
  const tokens = await Promise.all(
    Array.from({ length: 32 }, (_, i) =>
      (i % 2 ? a : b).claimPublicCatalogRequest(`192.0.2.${i + 10}`),
    ),
  );
  assert.equal(tokens.filter(Boolean).length, 16);
  const old = tokens.find(Boolean)!;
  await db.pool.query(
    `UPDATE public_catalog_request_slots SET leased_until=clock_timestamp()-interval '1 second' WHERE lease_token=$1`,
    [old],
  );
  const replacement = await b.claimPublicCatalogRequest('192.0.2.100');
  assert.ok(replacement);
  await a.releasePublicCatalogRequest(old);
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int AS n FROM public_catalog_request_slots WHERE lease_token=$1',
        [replacement],
      )
    ).rows[0].n,
    1,
  );
  for (const token of [...tokens, replacement])
    if (token) await b.releasePublicCatalogRequest(token);
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int AS n FROM public_catalog_request_slots WHERE lease_token IS NOT NULL',
      )
    ).rows[0].n,
    0,
  );
});

test('public categories deduplicate matching names across suppliers and list returns all matching products', async () => {
  await db.pool.query('TRUNCATE categories, audit_logs CASCADE');
  const catA = randomUUID(),
    catB = randomUUID(),
    supA = randomUUID(),
    supB = randomUUID(),
    prodA = randomUUID(),
    prodB = randomUUID();
  await db.pool.query(
    `INSERT INTO categories(id,supplier_category_id,name) VALUES($1,$2,'CapCut'),($3,$4,'  capcut  ')`,
    [catA, randomUUID(), catB, randomUUID()],
  );
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at)
     VALUES($1,$2,$3,'Source A',1000,5,'IN_STOCK',true,now()),
           ($4,$5,$6,'Source B',1000,5,'IN_STOCK',true,now())`,
    [supA, randomUUID(), catA, supB, randomUUID(), catB],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at)
     VALUES($1,$2,'CapCut Pro A',2000,true,now()),
           ($3,$4,'CapCut Pro B',2000,true,now())`,
    [prodA, supA, prodB, supB],
  );
  await db.pool.query(
    `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
     VALUES('STORE_PRODUCT_UPDATED','store_product',$1,'{"fields":["title"]}'),
           ('STORE_PRODUCT_UPDATED','store_product',$2,'{"fields":["title"]}')`,
    [prodA, prodB],
  );
  const repo = new CatalogRepository(db.pool, policy);
  const categories = await repo.publicCategories();
  assert.equal(categories.length, 1);
  assert.equal(categories[0]?.name, 'CapCut');
  assert.equal(categories[0]?.productCount, 2);

  const page = await repo.publicList({ category: categories[0]!.slug });
  assert.equal(page.total, 2);
  assert.deepEqual(
    page.items.map((item) => item.id).sort(),
    [prodA, prodB].sort(),
  );
});
