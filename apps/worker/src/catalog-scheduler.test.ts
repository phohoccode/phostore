import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import type { CatalogCategory, CatalogProduct, CatalogSource } from '@sumistore/sumistore';
import { CatalogSync, CatalogRepository, type SyncPolicy } from '@sumistore/catalog';
import { createCatalogScheduler } from './catalog-scheduler.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

const policy: SyncPolicy = {
  batchSize: 2,
  maxPages: 4,
  timeoutMs: 5000,
  lowBalanceVnd: 1,
  maxMissingBps: 6000,
};
const product: CatalogProduct = {
  externalId: 'scheduled-product',
  title: 'Scheduled product',
  description: null,
  categoryId: 'scheduled-category',
  categoryName: 'Scheduled category',
  costVnd: 1000,
  stockCount: 2,
  stockStatus: 'IN_STOCK',
  active: true,
};
const source: CatalogSource = {
  async categories(): Promise<CatalogCategory[]> {
    return [{ externalId: 'scheduled-category', name: 'Scheduled category' }];
  },
  async products(query) {
    return { page: query.page ?? 1, limit: query.limit ?? 2, total: 1, products: [product] };
  },
  async product() {
    return product;
  },
  async balance() {
    return 100;
  },
};

test('enabled scheduler enqueues one startup job, preserves trigger and disables cleanly', async () => {
  await db.pool.query(
    "INSERT INTO settings(key,value) VALUES('catalog_sync_interval_seconds','{\"seconds\":300}') ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  );
  const sync = new CatalogSync(db.pool, source, policy, true);
  const scheduler = createCatalogScheduler({
    pool: db.pool,
    sync,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
    now: () => 1_000_000,
  });
  await scheduler.tick();
  const run = (
    await db.pool.query("SELECT trigger_source,status FROM catalog_sync_runs WHERE kind='FULL'")
  ).rows[0];
  assert.deepEqual(run, { trigger_source: 'startup', status: 'RUNNING' });
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS n FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state='QUEUED'",
      )
    ).rows[0].n,
    1,
  );
  await scheduler.tick();
  assert.equal(
    (await db.pool.query("SELECT count(*)::int AS n FROM catalog_sync_runs WHERE kind='FULL'"))
      .rows[0].n,
    1,
  );
  await db.pool.query(
    "UPDATE settings SET value='{\"seconds\":0}' WHERE key='catalog_sync_interval_seconds'",
  );
  await scheduler.tick();
  const state = (
    await db.pool.query("SELECT value FROM settings WHERE key='catalog_sync_scheduler'")
  ).rows[0].value;
  assert.equal(state.status, 'DISABLED');
  await scheduler.stop();
});

test('two scheduler instances coalesce through the database advisory lock', async () => {
  await db.pool.query(
    "DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs; UPDATE settings SET value='{\"seconds\":300}' WHERE key='catalog_sync_interval_seconds'",
  );
  const make = () =>
    createCatalogScheduler({
      pool: db.pool,
      sync: new CatalogSync(db.pool, source, policy, true),
      repository: new CatalogRepository(db.pool, {
        minMarginBps: 1000,
        maxAgeSeconds: 3600,
        lowBalanceVnd: 1,
      }),
      now: () => 2_000_000,
    });
  const [a, b] = [make(), make()];
  await Promise.all([a.tick(), b.tick()]);
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS n FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state='QUEUED'",
      )
    ).rows[0].n,
    1,
  );
  await a.stop();
  await b.stop();
});
