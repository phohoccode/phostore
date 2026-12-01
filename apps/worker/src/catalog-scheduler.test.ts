import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { claimJob, completeJob, isolatedTestDatabase } from '@sumistore/database';
import type { CatalogCategory, CatalogProduct, CatalogSource } from '@sumistore/sumistore';
import {
  CatalogSync,
  CatalogRepository,
  VuaviaReadService,
  type SyncPolicy,
} from '@sumistore/catalog';
import { createVuaviaSupplierAdapter } from '@sumistore/sumistore';
import { catalogJobHandler, createCatalogScheduler } from './catalog-scheduler.js';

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

test('slow Vuavia pagination cannot block legacy scheduling; shutdown drains its read task', async () => {
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let reads = 0;
  const vuaviaRead = new VuaviaReadService(
    db.pool,
    createVuaviaSupplierAdapter({
      apiKey: 'scheduler-fixture-only',
      fetchImpl: async (url) => {
        reads++;
        entered();
        await gate;
        return new Response(
          JSON.stringify({
            success: true,
            data: String(url).includes('/products')
              ? { content: [], number: 0, size: 100, totalPages: 0, totalElements: 0 }
              : { balance: 0 },
          }),
        );
      },
    }),
  );
  await db.pool.query(
    "UPDATE settings SET value='{\"seconds\":0}' WHERE key='catalog_sync_interval_seconds'",
  );
  const scheduler = createCatalogScheduler({
    pool: db.pool,
    sync: undefined,
    vuaviaRead,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('LEGACY_SCHEDULER_BLOCKED')), 3000);
    });
    await Promise.race([Promise.all([scheduler.tick(), started]), deadline]);
    assert.equal(reads, 1);
    assert.equal(
      (
        await db.pool.query(
          "SELECT value->>'status' status FROM settings WHERE key='catalog_sync_scheduler'",
        )
      ).rows[0].status,
      'DISABLED',
    );
    await scheduler.tick();
    assert.equal(reads, 1);
  } finally {
    clearTimeout(timer);
    release();
    await scheduler.stop();
  }
  assert.equal(reads, 2);
  assert.equal((await vuaviaRead.snapshot('products')).error_code, null);
});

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

test('enabled scheduler enqueues a balance job after the catalog job is free', async () => {
  await db.pool.query(
    "DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs; DELETE FROM settings WHERE key='catalog_sync_scheduler'; UPDATE settings SET value='{\"seconds\":300}',updated_by=NULL WHERE key='catalog_sync_interval_seconds'",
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
    now: () => 4_000_000,
  });

  await scheduler.tick();
  await db.pool.query(
    "UPDATE worker_jobs SET state='SUCCEEDED' WHERE kind='CATALOG_SYNC'; UPDATE catalog_sync_runs SET status='SUCCEEDED',completed_at=clock_timestamp() WHERE kind='FULL'",
  );
  await scheduler.tick();

  const queued = (
    await db.pool.query(
      "SELECT payload FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state='QUEUED' ORDER BY created_at DESC LIMIT 1",
    )
  ).rows[0];
  assert.equal(queued?.payload?.input?.kind, 'BALANCE');
  await scheduler.stop();
});

test('two scheduler instances coalesce through the database advisory lock', async () => {
  await db.pool.query(
    "DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs; DELETE FROM settings WHERE key='catalog_sync_scheduler'; UPDATE settings SET value='{\"seconds\":300}' WHERE key='catalog_sync_interval_seconds'",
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

test('deployment ENV default is persisted while owner overrides remain authoritative', async () => {
  await db.pool.query(
    "DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs; UPDATE settings SET value='{\"seconds\":300}',updated_by=NULL WHERE key='catalog_sync_interval_seconds'",
  );
  const scheduler = createCatalogScheduler({
    pool: db.pool,
    sync: undefined,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
    intervalSeconds: 900,
    now: () => 3_000_000,
  });
  await scheduler.tick();
  assert.equal(
    (
      await db.pool.query(
        "SELECT value->>'seconds' AS seconds FROM settings WHERE key='catalog_sync_interval_seconds'",
      )
    ).rows[0].seconds,
    '900',
  );
  assert.equal(
    (
      await db.pool.query(
        "SELECT value->>'configSource' AS source FROM settings WHERE key='catalog_sync_scheduler'",
      )
    ).rows[0].source,
    'env',
  );
  await scheduler.stop();

  const owner = (
    await db.pool.query(
      "INSERT INTO admin_users(auth_subject,role) VALUES('scheduler-owner','OWNER') RETURNING id",
    )
  ).rows[0].id;
  await db.pool.query(
    "UPDATE settings SET value='{\"seconds\":600}',updated_by=$1 WHERE key='catalog_sync_interval_seconds'",
    [owner],
  );
  const overridden = createCatalogScheduler({
    pool: db.pool,
    sync: undefined,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
    intervalSeconds: 900,
    now: () => 3_000_000,
  });
  await overridden.tick();
  assert.equal(
    (
      await db.pool.query(
        "SELECT value->>'seconds' AS seconds FROM settings WHERE key='catalog_sync_interval_seconds'",
      )
    ).rows[0].seconds,
    '600',
  );
  await overridden.stop();
});

test('CanBoSo read snapshots refresh independently of the legacy catalog cadence', async () => {
  await db.pool.query(
    "DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs; DELETE FROM settings WHERE key='catalog_sync_scheduler'; UPDATE settings SET value='{\"seconds\":0}',updated_by=NULL WHERE key='catalog_sync_interval_seconds'",
  );
  let now = 5_000_000;
  const endpoints: string[] = [];
  const canbosoRead = {
    refreshMetadata: async (endpoint: 'products' | 'balance') => {
      endpoints.push(endpoint);
      return {};
    },
  } as never;
  const scheduler = createCatalogScheduler({
    pool: db.pool,
    sync: undefined,
    canbosoRead,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
    now: () => now,
  });
  await scheduler.tick();
  assert.deepEqual(endpoints, ['products', 'balance']);
  await scheduler.tick();
  assert.deepEqual(endpoints, ['products', 'balance']);
  now += 60_000;
  await scheduler.tick();
  assert.deepEqual(endpoints, ['products', 'balance', 'products', 'balance']);
  await scheduler.stop();
});

test('all registered supplier balances refresh together without the legacy single-source job', async () => {
  await db.pool.query(
    `DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs; DELETE FROM settings WHERE key='catalog_sync_scheduler'; UPDATE settings SET value='{"seconds":300}',updated_by=NULL WHERE key='catalog_sync_interval_seconds'`,
  );
  let now = 6_000_000;
  let calls = 0;
  const balanceSync = {
    refreshAll: async () => {
      calls++;
      return [
        { supplierId: 'sumistore', status: 'SUCCEEDED', errorCode: null },
        { supplierId: 'canboso', status: 'SUCCEEDED', errorCode: null },
      ];
    },
  } as never;
  const scheduler = createCatalogScheduler({
    pool: db.pool,
    sync: undefined,
    balanceSync,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
    now: () => now,
  });
  await scheduler.tick();
  await scheduler.tick();
  assert.equal(calls, 1);
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS n FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state IN ('QUEUED','RUNNING')",
      )
    ).rows[0].n,
    0,
  );
  now += 60_000;
  await scheduler.tick();
  assert.equal(calls, 2);
  await scheduler.stop();
});

test('durable catalog job claims, persists atomically and completes its lease', async () => {
  await db.pool.query(
    'DELETE FROM store_products; DELETE FROM supplier_products; DELETE FROM categories; DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs',
  );
  const durableProduct: CatalogProduct = {
    ...product,
    externalId: 'durable-worker-product',
    categoryId: 'durable-worker-category',
    categoryName: 'Durable worker category',
  };
  const durableSource: CatalogSource = {
    async categories() {
      return [{ externalId: durableProduct.categoryId!, name: durableProduct.categoryName! }];
    },
    async products(query) {
      return {
        page: query.page ?? 1,
        limit: query.limit ?? 2,
        total: 1,
        products: [durableProduct],
      };
    },
    async product() {
      return durableProduct;
    },
    async balance() {
      return 100;
    },
  };
  const sync = new CatalogSync(db.pool, durableSource, policy, true);
  const runId = await sync.start({ kind: 'FULL', trigger: 'manual' }, 'test:durable');
  const job = await claimJob(db.pool, 'worker-test', ['CATALOG_SYNC'], 60);
  assert.ok(job);
  await catalogJobHandler({
    pool: db.pool,
    sync,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
  })(job);
  assert.equal(await completeJob(db.pool, job), true);
  await sync.executeQueued(runId, { kind: 'FULL' });
  const run = (
    await db.pool.query(
      'SELECT status,error_code,products_written FROM catalog_sync_runs WHERE id=$1',
      [runId],
    )
  ).rows[0];
  const state = (
    await db.pool.query('SELECT state,attempts,last_error_code FROM worker_jobs WHERE id=$1', [
      job.id,
    ])
  ).rows[0];
  assert.deepEqual(run, { status: 'SUCCEEDED', error_code: null, products_written: 1 });
  assert.deepEqual(state, { state: 'SUCCEEDED', attempts: 1, last_error_code: null });
});

test('durable catalog supplier failure records FAILED run and FAILED queue job', async () => {
  await db.pool.query(
    'DELETE FROM store_products; DELETE FROM supplier_products; DELETE FROM worker_jobs; DELETE FROM catalog_sync_runs',
  );
  const failing = new CatalogSync(
    db.pool,
    {
      async categories() {
        throw new Error('supplier unavailable');
      },
      async products() {
        throw new Error('unreachable');
      },
      async product() {
        throw new Error('unreachable');
      },
      async balance() {
        return 100;
      },
    },
    policy,
    true,
  );
  const runId = await failing.start({ kind: 'FULL' }, 'test:failure');
  const job = await claimJob(db.pool, 'worker-test-failure', ['CATALOG_SYNC'], 60);
  assert.ok(job);
  await catalogJobHandler({
    pool: db.pool,
    sync: failing,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
  })(job);
  const run = (
    await db.pool.query(
      'SELECT status,error_code,completed_at FROM catalog_sync_runs WHERE id=$1',
      [runId],
    )
  ).rows[0];
  const state = (
    await db.pool.query('SELECT state,last_error_code,lease_token FROM worker_jobs WHERE id=$1', [
      job.id,
    ])
  ).rows[0];
  assert.equal(run.status, 'FAILED');
  assert.equal(run.error_code, 'SYNC_INTERNAL_ERROR');
  assert.ok(run.completed_at);
  assert.deepEqual(state, {
    state: 'FAILED',
    last_error_code: 'SYNC_INTERNAL_ERROR',
    lease_token: null,
  });
});

test('partner suppliers honor custom intervals and disable toggle from supplier_sync_intervals', async () => {
  await db.pool.query(
    "DELETE FROM settings WHERE key IN ('catalog_sync_scheduler','supplier_sync_intervals')",
  );
  let now = 2_000_000;
  let canbosoCalls = 0;
  let nghienaiCalls = 0;
  const scheduler = createCatalogScheduler({
    pool: db.pool,
    sync: undefined,
    repository: new CatalogRepository(db.pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 1,
    }),
    canbosoRead: {
      async refreshMetadata() {
        canbosoCalls++;
      },
    } as never,
    nghienaiRead: {
      isConfigured: true,
      async refreshMetadata() {
        nghienaiCalls++;
      },
    } as never,
    now: () => now,
  });

  await db.pool.query(
    `INSERT INTO settings(key,value)
     VALUES('supplier_sync_intervals','{"canboso":300,"nghienai":0}'::jsonb)
     ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
  );
  await scheduler.tick();
  assert.equal(canbosoCalls, 2); // products + balance on initial 300s slot
  assert.equal(nghienaiCalls, 0); // disabled when 0

  now += 120_000;
  await scheduler.tick();
  assert.equal(canbosoCalls, 2); // waits full 300s before next tick

  now += 180_000;
  await scheduler.tick();
  await scheduler.stop();
  assert.equal(canbosoCalls, 4); // refreshed after 300s elapsed
});
