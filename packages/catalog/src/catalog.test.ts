import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import type { CatalogProduct, CatalogSource, CatalogCategory } from '@sumistore/sumistore';
import { CatalogSync, type SyncPolicy } from './sync.js';
import { CatalogRepository, CatalogPublishValidationError } from './repository.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
const policy: SyncPolicy = {
  batchSize: 2,
  maxPages: 10,
  timeoutMs: 5000,
  lowBalanceVnd: 10000,
  maxMissingBps: 6000,
};
const item = (id: string, extra: Partial<CatalogProduct> = {}): CatalogProduct => ({
  externalId: id,
  title: `Supplier ${id}`,
  description: 'source description',
  categoryId: '1',
  categoryName: 'Source category',
  costVnd: 10000,
  stockCount: 5,
  stockStatus: 'IN_STOCK',
  active: true,
  ...extra,
});
let products = [item('a'), item('b'), item('c')],
  balance = 5000;
let categories: CatalogCategory[] = [{ externalId: '1', name: 'Source category' }];
let pageError = 0;
const source: CatalogSource = {
  async products(q) {
    if (q.page === pageError) throw new Error('PRIVATE_KEY_MUST_NOT_LEAK');
    const page = q.page ?? 1,
      limit = q.limit ?? 2;
    return {
      page,
      limit,
      total: products.length,
      products: products.slice((page - 1) * limit, page * limit),
    };
  },
  async product(id) {
    return products.find((p) => p.externalId === id)!;
  },
  async categories() {
    return categories;
  },
  async balance() {
    return balance;
  },
};
const sync = () => new CatalogSync(db.pool, source, policy);
const repo = () =>
  new CatalogRepository(db.pool, { minMarginBps: 1000, maxAgeSeconds: 3600, lowBalanceVnd: 10000 });
test('P16C source out-of-stock filter includes disabled stock-zero products and excludes unknown stock', async () => {
  const sourceId = randomUUID();
  const sourceRow = (await db.pool.query("INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,'QA stock',10000,0,'OUT_OF_STOCK',true) RETURNING id", [sourceId])).rows[0];
  const shop = (await db.pool.query("INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'QA stock') RETURNING id", [sourceRow.id])).rows[0];
  try {
    assert.equal((await repo().detail(shop.id)).isPublished, false);
    assert.ok((await repo().list({ status: 'OUT_OF_STOCK' })).items.some(p => p.id === shop.id));
    const before = (await repo().stats()).outOfStock;
    await db.pool.query("UPDATE supplier_products SET stock_qty=NULL,stock_status='UNKNOWN' WHERE id=$1", [sourceRow.id]);
    assert.equal((await repo().detail(shop.id)).availableStock, null);
    assert.ok(!(await repo().list({ status: 'OUT_OF_STOCK' })).items.some(p => p.id === shop.id));
    assert.equal((await repo().stats()).outOfStock, before - 1);
  } finally {
    await db.pool.query('DELETE FROM store_products WHERE id=$1', [shop.id]);
    await db.pool.query('DELETE FROM supplier_products WHERE id=$1', [sourceRow.id]);
  }
});
test('failed activation reports the exact gate and rolls back product, version and audit writes', async () => {
  for (const [reason, supplierChange, price] of [
    ['PRICE_REQUIRED', null, null],
    ['COST_UNKNOWN', 'cost_price_vnd=NULL', 20000],
    ['MARGIN_BELOW_MINIMUM', null, 10001],
    ['COST_INCREASE_REVIEW_REQUIRED', 'cost_price_vnd=12000', 30000],
    ['SUPPLIER_DATA_STALE', "synced_at=now()-interval '2 hours'", 20000],
    ['SUPPLIER_UNAVAILABLE', 'supplier_active=false', 20000],
    ['STOCK_UNKNOWN', "stock_qty=NULL,stock_status='UNKNOWN'", 20000],
    ['OUT_OF_STOCK', "stock_qty=0,stock_status='OUT_OF_STOCK'", 20000],
  ] as const) {
    const supplier = (await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,'fixture',10000,5,'IN_STOCK',true) RETURNING id",
      [randomUUID()],
    )).rows[0].id;
    const shop = (await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'fixture') RETURNING id",
      [supplier],
    )).rows[0].id as string;
    if (reason === 'COST_INCREASE_REVIEW_REQUIRED')
      await db.pool.query('UPDATE store_products SET reviewed_cost_price_vnd=10000 WHERE id=$1', [shop]);
    // All interpolated fragments above are fixed test constants in an isolated schema.
    if (supplierChange) await db.pool.query(`UPDATE supplier_products SET ${supplierChange} WHERE id=$1`, [supplier]);
    await assert.rejects(
      repo().update(shop, { version: 1, title: 'edited', salePriceVnd: price, isPublished: true }, 'test:rejected'),
      (error: unknown) => {
        assert.ok(error instanceof CatalogPublishValidationError, reason);
        assert.equal(error.httpStatus, 422);
        assert.deepEqual(error.reasonCodes, [reason]);
        assert.equal(error.diagnostics.persistedPublished, false);
        assert.equal(error.diagnostics.effectiveSellable, false);
        assert.equal(error.diagnostics.maxAgeSeconds, 3600);
        return true;
      },
    );
    const persisted = await repo().detail(shop);
    assert.equal(persisted.version, 1, reason);
    assert.equal(persisted.isPublished, false, reason);
    assert.equal(persisted.salePriceVnd, null, reason);
    assert.equal(persisted.title, 'fixture', reason);
    assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM audit_logs WHERE aggregate_id=$1', [shop])).rows[0].n, 0);
    // The remaining suite deliberately asserts exact catalog totals for its own source fixtures.
    await db.pool.query('DELETE FROM store_products WHERE id=$1', [shop]);
    await db.pool.query('DELETE FROM supplier_products WHERE id=$1', [supplier]);
  }
});
async function run(kind: 'FULL' | 'BALANCE' = 'FULL') {
  const engine = sync();
  const id = await engine.start({ kind }, 'test:operator');
  await engine.drain();
  return (await repo().runs(id))[0]!;
}
test('full sync twice is idempotent and defaults new products to unpublished', async () => {
  assert.equal((await run()).status, 'SUCCEEDED');
  assert.equal((await run()).status, 'SUCCEEDED');
  const list = await repo().list({});
  assert.equal(list.total, 3);
  assert.ok(list.items.every((p) => !p.isPublished && p.salePriceVnd === null));
  assert.equal(
    (await db.pool.query('SELECT count(*)::integer AS n FROM supplier_products')).rows[0].n,
    3,
  );
});
test('shop overrides survive supplier rename, category and cost update; margin warning changes without price edits', async () => {
  const row = (await repo().list({})).items.find((p) => p.supplier.externalId === 'a')!;
  const changed = await repo().update(
    row.id,
    {
      version: row.version,
      title: 'Shop custom name',
      description: 'Shop custom description',
      salePriceVnd: 20000,
      isPublished: true,
    },
    'test:admin',
  );
  assert.equal(changed.version, 2);
  assert.equal(changed.marginBps, 5000);
  categories = [{ externalId: '2', name: 'New category' }];
  products[0] = item('a', {
    title: 'Renamed source',
    costVnd: 19500,
    categoryId: '2',
    categoryName: 'New category',
  });
  assert.equal((await run()).status, 'SUCCEEDED');
  const next = await repo().detail(row.id);
  assert.equal(next.title, 'Shop custom name');
  assert.equal(next.description, 'Shop custom description');
  assert.equal(next.salePriceVnd, 20000);
  assert.equal(next.isPublished, true);
  assert.equal(next.categoryName, 'New category');
  assert.equal(next.supplier.title, 'Renamed source');
  assert.equal(next.marginVnd, 500);
  assert.equal(next.marginBps, 250);
  assert.equal(next.effectiveSellable, false);
  assert.ok(next.warnings.includes('COST_INCREASE_REVIEW_REQUIRED'));
  assert.ok(next.warnings.includes('MARGIN_BELOW_MINIMUM'));
  await assert.rejects(
    repo().update(row.id, { version: 1, salePriceVnd: 25000 }, 'test:admin'),
    /STALE_PRODUCT_VERSION/,
  );
  const republishedEdit = await repo().update(row.id, { version: 2, isPublished: true }, 'test:admin');
  assert.equal(republishedEdit.version, 3);
  assert.equal(republishedEdit.isPublished, true);
  assert.equal(republishedEdit.effectiveSellable, false);
  const editedWhileStale = await repo().update(
    row.id,
    { version: 3, title: 'Shop custom name edited' },
    'test:admin-edit',
  );
  assert.equal(editedWhileStale.title, 'Shop custom name edited');
  assert.equal(editedWhileStale.isPublished, true);
  const audit = (
    await db.pool.query(
      "SELECT actor_subject,metadata FROM audit_logs WHERE action='STORE_PRODUCT_UPDATED' AND aggregate_id=$1",
      [row.id],
    )
  ).rows;
  assert.equal(audit.length, 3);
  assert.ok(audit.some((entry) => entry.actor_subject === 'test:admin'));
});
test('failed mid-page full sync never disables or partly updates prior catalog; safe failure details', async () => {
  const before = (
    await db.pool.query(
      'SELECT id,payload_fingerprint,supplier_active FROM supplier_products ORDER BY id',
    )
  ).rows;
  products[0] = item('a', { title: 'Never committed' });
  pageError = 2;
  const failed = await run();
  pageError = 0;
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.pages, 1);
  assert.equal(failed.errorCode, 'SYNC_INTERNAL_ERROR');
  assert.doesNotMatch(JSON.stringify(failed), /PRIVATE/);
  assert.deepEqual(
    (
      await db.pool.query(
        'SELECT id,payload_fingerprint,supplier_active FROM supplier_products ORDER BY id',
      )
    ).rows,
    before,
  );
});
test('two sync workers contend for one lock and interrupted runs recover safely', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slow = new CatalogSync(
    db.pool,
    {
      ...source,
      async categories() {
        await gate;
        return categories;
      },
    },
    policy,
  );
  const id = await slow.start({ kind: 'FULL' }, 'test:first');
  try {
    await assert.rejects(sync().start({ kind: 'FULL' }, 'test:second'), /SYNC_ALREADY_RUNNING/);
  } finally {
    release();
    await slow.drain();
  }
  assert.equal((await repo().runs(id))[0]?.status, 'SUCCEEDED');
  await db.pool.query("INSERT INTO catalog_sync_runs(kind,actor_subject) VALUES('FULL','crashed')");
  await run();
  assert.equal(
    (await db.pool.query("SELECT error_code FROM catalog_sync_runs WHERE actor_subject='crashed'"))
      .rows[0].error_code,
    'PROCESS_INTERRUPTED',
  );
});
test('zero vs unknown stock, partial disappearance, empty/shrunk full safety and complete missing mark', async () => {
  products = [
    item('a', { stockCount: 0, stockStatus: 'OUT_OF_STOCK' }),
    item('b', { stockCount: null, stockStatus: 'UNKNOWN' }),
    item('c'),
  ];
  await run();
  const list = await repo().list({});
  assert.equal(list.items.find((p) => p.supplier.externalId === 'a')?.availableStock, 0);
  assert.equal(list.items.find((p) => p.supplier.externalId === 'b')?.availableStock, null);
  products = [item('a'), item('b')];
  const engine = sync();
  const partial = await engine.start({ kind: 'PARTIAL', search: 'x' }, 'test');
  await engine.drain();
  assert.equal((await repo().runs(partial))[0]?.status, 'SUCCEEDED');
  assert.equal(
    (
      await db.pool.query(
        "SELECT supplier_active FROM supplier_products WHERE supplier_product_id='c'",
      )
    ).rows[0].supplier_active,
    true,
  );
  assert.equal((await run()).status, 'SUCCEEDED');
  assert.equal(
    (
      await db.pool.query(
        "SELECT supplier_active FROM supplier_products WHERE supplier_product_id='c'",
      )
    ).rows[0].supplier_active,
    false,
  );
  products = [];
  assert.equal((await run()).errorCode, 'EMPTY_CATALOG');
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::integer AS n FROM supplier_products WHERE supplier_active',
      )
    ).rows[0].n,
    2,
  );
});
test('duplicate IDs and changed pagination/page limit fail without writes', async () => {
  products = [item('a'), item('a')];
  assert.equal((await run()).errorCode, 'DUPLICATE_EXTERNAL_ID');
  products = [item('a'), item('b'), item('c')];
  const limited = new CatalogSync(db.pool, source, { ...policy, maxPages: 1 });
  const id = await limited.start({ kind: 'FULL' }, 'test');
  await limited.drain();
  assert.equal((await repo().runs(id))[0]?.errorCode, 'PAGE_LIMIT_REACHED');
  const changing = new CatalogSync(
    db.pool,
    {
      ...source,
      async products(q) {
        const r = await source.products(q);
        return { ...r, total: q.page === 2 ? 4 : 3 };
      },
    },
    policy,
  );
  const changed = await changing.start({ kind: 'FULL' }, 'test');
  await changing.drain();
  assert.equal((await repo().runs(changed))[0]?.errorCode, 'PAGINATION_CHANGED');
});
test('wallet low balance and freshness reflect validated snapshots; failures do not replace balances', async () => {
  assert.equal((await repo().wallet()).freshness, 'UNKNOWN');
  assert.equal((await run('BALANCE')).status, 'SUCCEEDED');
  assert.equal((await repo().wallet()).isLowBalance, true);
  balance = 20000;
  await run('BALANCE');
  assert.equal((await repo().wallet()).isLowBalance, false);
  const engine = new CatalogSync(
    db.pool,
    {
      ...source,
      async balance() {
        throw new Error('PRIVATE');
      },
    },
    policy,
  );
  await engine.start({ kind: 'BALANCE' }, 'test');
  await engine.drain();
  const wallet = await repo().wallet();
  assert.equal(wallet.supplierBalanceVnd, 20000);
  assert.equal(wallet.freshness, 'STALE');
  assert.doesNotMatch(JSON.stringify(wallet), /PRIVATE/);
});
test('input, publication rules, version race, audit, RLS and null stock constraints are enforced', async () => {
  products = [item('a'), item('b'), item('c')];
  await run();
  const row = (await repo().list({})).items.find((p) => p.supplier.externalId === 'b')!;
  await assert.rejects(
    repo().update(row.id, { version: row.version, salePriceVnd: -1 }, 'test'),
    /INVALID_PRODUCT_PATCH/,
  );
  await assert.rejects(
    repo().update(row.id, { version: row.version, isPublished: true }, 'test'),
    /PUBLISH_VALIDATION_FAILED/,
  );
  const outcomes = await Promise.allSettled([
    repo().update(row.id, { version: row.version, salePriceVnd: 20000 }, 'one'),
    repo().update(row.id, { version: row.version, salePriceVnd: 25000 }, 'two'),
  ]);
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
  const current = await repo().detail(row.id);
  const loss = await repo().update(
    row.id,
    { version: current.version, salePriceVnd: 5000, isPublished: false },
    'test:loss',
  );
  assert.equal(loss.marginVnd, -5000);
  assert.equal(loss.marginBps, -10000);
  assert.ok(loss.warnings.includes('MARGIN_BELOW_MINIMUM'));
  await db.pool.query(
    "UPDATE supplier_products SET synced_at=now()-interval '2 hours' WHERE supplier_product_id='c'",
  );
  const stale = (await repo().list({})).items.find((p) => p.supplier.externalId === 'c')!;
  assert.ok(stale.warnings.includes('SUPPLIER_DATA_STALE'));
  await assert.rejects(
    repo().update(
      stale.id,
      { version: stale.version, salePriceVnd: 20000, isPublished: true },
      'test:stale',
    ),
    /PUBLISH_VALIDATION_FAILED/,
  );
  const flags = await db.pool.query(
    "SELECT relname,relrowsecurity FROM pg_class WHERE relnamespace=$1::regnamespace AND relname IN ('catalog_sync_runs','supplier_balance_snapshots')",
    [db.schema],
  );
  assert.equal(flags.rows.length, 2);
  assert.ok(flags.rows.every((r) => r.relrowsecurity));
  await assert.rejects(
    db.pool.query("UPDATE supplier_products SET stock_qty=0,stock_status='UNKNOWN'"),
  );
  const health = await repo().health();
  assert.equal(health.botHealth, 'UNKNOWN');
  assert.ok(health.lastSuccessfulSyncAt);
});
test('RLS denies an otherwise granted non-backend role and the synthetic seed remains repeatable', async () => {
  const role = `role_${db.schema}`;
  const client = await db.pool.connect();
  try {
    await client.query(`CREATE ROLE ${role} NOLOGIN`);
    await client.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
    await client.query(`GRANT SELECT ON catalog_sync_runs,supplier_balance_snapshots TO ${role}`);
    await client.query('BEGIN');
    await client.query(`SET LOCAL ROLE ${role}`);
    assert.equal((await client.query('SELECT * FROM catalog_sync_runs')).rowCount, 0);
    assert.equal((await client.query('SELECT * FROM supplier_balance_snapshots')).rowCount, 0);
    await client.query('ROLLBACK');
    const seed = await readFile(new URL('../../../supabase/seed.sql', import.meta.url), 'utf8');
    await client.query(seed);
    await client.query(seed);
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::integer AS n FROM supplier_products WHERE supplier_product_id='seed-product'",
        )
      ).rows[0].n,
      1,
    );
  } finally {
    await client.query('ROLLBACK');
    await client.query(`DROP OWNED BY ${role}`);
    await client.query(`DROP ROLE ${role}`);
    client.release();
  }
});
test('shutdown aborts an active GET sync, records a safe failure and releases its lock', async () => {
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const blocked = new CatalogSync(
    db.pool,
    {
      ...source,
      async categories(signal) {
        started();
        return new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('private')), { once: true });
        });
      },
    },
    policy,
  );
  const id = await blocked.start({ kind: 'FULL' }, 'test:shutdown');
  await ready;
  await blocked.close();
  assert.equal((await repo().runs(id))[0]?.errorCode, 'SYNC_ABORTED');
  assert.equal((await run()).status, 'SUCCEEDED');
});
test('nonempty suspicious shrink and premature empty pages never commit source changes', async () => {
  products = [item('a')];
  const shrink = new CatalogSync(db.pool, source, { ...policy, maxMissingBps: 1000 });
  const id = await shrink.start({ kind: 'FULL' }, 'test:shrink');
  await shrink.drain();
  assert.equal((await repo().runs(id))[0]?.errorCode, 'SUSPICIOUS_CATALOG_SHRINK');
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::integer AS n FROM supplier_products WHERE supplier_active',
      )
    ).rows[0].n,
    3,
  );
  const empty = new CatalogSync(
    db.pool,
    {
      ...source,
      async products(q) {
        return { page: q.page ?? 1, limit: q.limit ?? 2, total: 3, products: [] };
      },
    },
    policy,
  );
  const emptyId = await empty.start({ kind: 'FULL' }, 'test:empty');
  await empty.drain();
  assert.equal((await repo().runs(emptyId))[0]?.errorCode, 'INCOMPLETE_PAGE');
});
test('supplier refresh, published edits, disabling and recovery preserve the activation gate', async () => {
  const externalId = randomUUID();
  let current = item(externalId);
  const engine = new CatalogSync(db.pool, {
    ...source,
    async categories() { return [{ externalId: '1', name: 'Fixture category' }]; },
    async product() { return current; },
  }, policy);
  const refresh = async () => {
    const id = await engine.start({ kind: 'PRODUCT', productId: externalId }, 'test:refresh');
    await engine.drain();
    assert.equal((await repo().runs(id))[0]?.status, 'SUCCEEDED');
  };
  try {
    await refresh();
    const shop = (await db.pool.query(
      'SELECT s.id FROM store_products s JOIN supplier_products p ON p.id=s.supplier_product_id WHERE p.supplier_product_id=$1', [externalId],
    )).rows[0].id as string;
    let saved = await repo().update(shop, { version: 1, title: 'Shop title', salePriceVnd: 20000, isPublished: true }, 'test:admin');
    assert.equal(saved.effectiveSellable, true);
    current = item(externalId, { active: false, stockCount: 0, stockStatus: 'OUT_OF_STOCK' });
    await refresh();
    saved = await repo().detail(shop);
    assert.equal(saved.version, 2);
    assert.equal(saved.isPublished, true);
    assert.equal(saved.effectiveSellable, false);
    saved = await repo().update(shop, { version: saved.version, isPublished: true, title: 'Edited', description: '', salePriceVnd: 22000 }, 'test:edit');
    assert.equal(saved.effectiveSellable, false);
    assert.equal(saved.version, 3);
    saved = await repo().update(shop, { version: saved.version, description: 'Edited again' }, 'test:edit');
    assert.equal(saved.isPublished, true);
    assert.equal(saved.effectiveSellable, false);
    saved = await repo().update(shop, { version: saved.version, isPublished: false }, 'test:disable');
    await assert.rejects(repo().update(shop, { version: saved.version, isPublished: true }, 'test:activate'), CatalogPublishValidationError);
    assert.equal((await repo().detail(shop)).version, saved.version);
    current = item(externalId);
    await refresh();
    saved = await repo().update(shop, { version: saved.version, isPublished: true }, 'test:activate');
    assert.equal(saved.title, 'Edited');
    assert.equal(saved.salePriceVnd, 22000);
    assert.equal(saved.effectiveSellable, true);
  } finally {
    await engine.close();
  }
});
