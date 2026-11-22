import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  CanbosoError,
  SupplierRegistry,
  SUPPLIER_CONTRACT_VERSION,
  type RegisteredSupplierAdapter,
  type SupplierOfferSnapshot,
} from '@sumistore/sumistore';
import { CanbosoDatabaseQuota, CanbosoReadService, SupplierReadError } from './canboso-read.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

const offer = (externalId: string): SupplierOfferSnapshot => ({
  supplierId: 'canboso',
  externalId,
  title: `CanBoSo ${externalId}`,
  description: 'read-only fixture',
  productType: 'account',
  price: { amount: '1.25', currency: 'USD' },
  stockCount: null,
  stockStatus: 'UNKNOWN',
  metadata: {},
});

function harness(source: {
  offers:
    | readonly SupplierOfferSnapshot[]
    | (() => readonly SupplierOfferSnapshot[])
    | (() => Promise<readonly SupplierOfferSnapshot[]>);
}) {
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
    getOffers: async () =>
      typeof source.offers === 'function' ? await source.offers() : source.offers,
  };
  return new CanbosoReadService(db.pool, new SupplierRegistry().register(adapter), true);
}

async function ageProducts() {
  await db.pool.query(
    "UPDATE supplier_read_state SET fetched_at=clock_timestamp()-interval '2 minutes', last_attempt_at=clock_timestamp()-interval '2 minutes', error_code=NULL WHERE supplier_id='canboso' AND endpoint='products'",
  );
}

async function clearCanboso() {
  await db.pool.query(
    "DELETE FROM store_products WHERE supplier_offer_id IN (SELECT id FROM supplier_offers WHERE supplier_id='canboso')",
  );
  await db.pool.query("DELETE FROM supplier_offers WHERE supplier_id='canboso'");
  await db.pool.query("DELETE FROM supplier_read_state WHERE supplier_id='canboso'");
}

test('CanBoSo product refresh commits atomically and retains the previous snapshot on a batch failure', async () => {
  await clearCanboso();
  let current: readonly SupplierOfferSnapshot[] = [offer('stable')];
  const service = harness({ offers: () => current });
  await service.refresh('products');
  await ageProducts();

  const malformed = Array.from({ length: 100 }, (_, index) => offer(`batch-${index}`));
  current = [
    ...malformed,
    { ...offer('ignored'), externalId: null } as unknown as SupplierOfferSnapshot,
  ];
  await assert.rejects(
    service.refresh('products'),
    (error: unknown) => error instanceof SupplierReadError && error.code === 'CANBOSO_READ_FAILED',
  );

  assert.deepEqual(
    (
      await db.pool.query(
        "SELECT external_product_id FROM supplier_offers WHERE supplier_id='canboso' ORDER BY external_product_id",
      )
    ).rows.map((row) => row.external_product_id),
    ['stable'],
  );
  const snapshot = await service.snapshot('products');
  assert.equal(snapshot.is_stale, true);
  assert.equal(snapshot.error_code, 'CANBOSO_READ_FAILED');
  assert.deepEqual(snapshot.data, { items: [offer('stable')], total: 1, page: 1, limit: 50 });
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM store_products')).rows[0].n, 1);
});

test('metadata refresh persists CanBoSo data without reading the JSONB snapshot back', async () => {
  await clearCanboso();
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
    const service = harness({ offers: [offer('metadata-only')] });
    const metadata = await service.refreshMetadata('products');
    assert.equal('data' in metadata, false);
    assert.equal(
      queries.some((query) => /SELECT\s+data[,\s]/i.test(query)),
      false,
    );
    assert.deepEqual((await service.snapshot('products')).data, {
      items: [offer('metadata-only')],
      total: 1,
      page: 1,
      limit: 50,
    });
  } finally {
    db.pool.query = originalQuery as typeof db.pool.query;
  }
});

test('CanBoSo timeout keeps offers and marks the durable read snapshot stale', async () => {
  await clearCanboso();
  let fail = false;
  const service = harness({
    offers: async () => {
      if (fail) throw new CanbosoError('TIMEOUT_UNKNOWN');
      return [offer('timeout-stable')];
    },
  });
  await service.refresh('products');
  await ageProducts();
  fail = true;
  await assert.rejects(service.refreshMetadata('products'), /CANBOSO_TIMEOUT_UNKNOWN/);
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS n FROM supplier_offers WHERE supplier_id='canboso' AND external_product_id='timeout-stable'",
      )
    ).rows[0]!.n,
    1,
  );
  const snapshot = await service.snapshot('products');
  assert.equal(snapshot.is_stale, true);
  assert.equal(snapshot.error_code, 'CANBOSO_TIMEOUT_UNKNOWN');
});

test('a store-product write failure rolls back new offers and retains the prior catalog snapshot', async () => {
  await clearCanboso();
  let current = [offer('prior')];
  const service = harness({ offers: () => current });
  await service.refresh('products');
  const before = (
    await db.pool.query(
      "SELECT s.* FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id WHERE o.supplier_id='canboso'",
    )
  ).rows;
  await ageProducts();
  await db.pool.query(`CREATE FUNCTION reject_auto_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.supplier_offer_id IS NOT NULL THEN RAISE EXCEPTION 'TEST_STORE_FAILURE'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_auto_catalog BEFORE INSERT ON store_products FOR EACH ROW EXECUTE FUNCTION reject_auto_catalog()`);
  try {
    current = [offer('new-after-failure')];
    await assert.rejects(service.refresh('products'), /CANBOSO_READ_FAILED/);
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM supplier_offers WHERE external_product_id='new-after-failure'",
        )
      ).rows[0].n,
      0,
    );
    assert.deepEqual(
      (
        await db.pool.query(
          "SELECT s.* FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id WHERE o.supplier_id='canboso'",
        )
      ).rows,
      before,
    );
    assert.deepEqual((await service.snapshot('products')).data, {
      items: [offer('prior')],
      total: 1,
      page: 1,
      limit: 50,
    });
  } finally {
    await db.pool.query(
      'DROP TRIGGER reject_auto_catalog ON store_products; DROP FUNCTION reject_auto_catalog()',
    );
  }
});

test('CanBoSo offer upsert remains idempotent across service instances', async () => {
  await clearCanboso();
  const source = { offers: [offer('durable-id')] };
  const first = harness(source);
  const second = harness(source);
  await first.refresh('products');
  await ageProducts();
  await second.refresh('products');
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS n FROM supplier_offers WHERE supplier_id='canboso' AND external_product_id='durable-id'",
      )
    ).rows[0]!.n,
    1,
  );
});

test('CanBoSo cooldown and advisory lease coalesce refreshes across service instances', async () => {
  await clearCanboso();
  let release!: () => void,
    started!: () => void,
    calls = 0;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const source = {
    offers: async () => {
      calls++;
      started();
      await wait;
      return [offer('coalesced')];
    },
  };
  const a = harness(source),
    b = harness(source);
  const first = a.refresh('products'),
    same = a.refresh('products');
  await ready;
  try {
    await assert.rejects(b.refresh('products'), /CANBOSO_REFRESH_IN_PROGRESS/);
  } finally {
    release();
  }
  assert.deepEqual(await first, await same);
  await b.refresh('products');
  assert.equal(calls, 1, 'fresh DB snapshot must suppress a new vendor GET after restart');
});

test('CanBoSo never publishes a colliding source ID or overwrites SumiStore catalog overrides', async () => {
  await clearCanboso();
  const product = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES('collision','SumiStore',1000,4,'IN_STOCK',true) RETURNING id",
    )
  ).rows[0]!.id;
  const store = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name,display_description,sale_price_vnd) VALUES($1,'Admin title','Admin text',2500) RETURNING id",
      [product],
    )
  ).rows[0]!.id;
  const before = (await db.pool.query('SELECT * FROM store_products WHERE id=$1', [store])).rows[0];
  const counts = (
    await db.pool.query(
      'SELECT (SELECT count(*) FROM store_products) store_count,(SELECT count(*) FROM orders) order_count,(SELECT count(*) FROM fulfillments) fulfillment_count',
    )
  ).rows[0];
  await harness({ offers: [offer('collision')] }).refresh('products');
  assert.deepEqual(
    (await db.pool.query('SELECT * FROM store_products WHERE id=$1', [store])).rows[0],
    before,
  );
  assert.deepEqual(
    (
      await db.pool.query(
        'SELECT (SELECT count(*) FROM store_products) store_count,(SELECT count(*) FROM orders) order_count,(SELECT count(*) FROM fulfillments) fulfillment_count',
      )
    ).rows[0],
    { ...counts, store_count: String(Number(counts.store_count) + 1) },
  );
  const rows = (
    await db.pool.query(
      "SELECT supplier_id,enabled,store_product_id FROM supplier_offers WHERE external_product_id='collision' ORDER BY supplier_id",
    )
  ).rows;
  const canbosoStore = rows[0]!.store_product_id;
  assert.ok(canbosoStore);
  assert.notEqual(canbosoStore, store);
  assert.deepEqual(rows, [
    { supplier_id: 'canboso', enabled: false, store_product_id: canbosoStore },
    { supplier_id: 'sumistore', enabled: true, store_product_id: store },
  ]);
});

test('CanBoSo wallet snapshots stay isolated and become explicitly NOT_CONFIGURED after disable', async () => {
  await clearCanboso();
  const wallet = {
    supplierId: 'canboso',
    money: { amount: '18.259259123456789123', currency: 'USD' },
    updatedAt: null,
  };
  await db.pool.query(
    "INSERT INTO supplier_read_state(supplier_id,endpoint,data,fetched_at) VALUES('canboso','balance',$1,clock_timestamp()),('sumistore','balance',$2,clock_timestamp())",
    [
      JSON.stringify(wallet),
      JSON.stringify({
        supplierId: 'sumistore',
        money: { amount: '99', currency: 'VND' },
        updatedAt: null,
      }),
    ],
  );
  const disabled = new CanbosoReadService(db.pool, new SupplierRegistry(), false);
  const result = await disabled.snapshot('balance');
  assert.equal(result.is_stale, true);
  assert.equal(result.error_code, 'CANBOSO_NOT_CONFIGURED');
  assert.deepEqual(result.data, wallet);
  await assert.rejects(disabled.refresh('balance'), /CANBOSO_NOT_CONFIGURED/);
});

test('wallet no-data state preserves first failure and remaining cooldown without live requests', async () => {
  await clearCanboso();
  const registry = new SupplierRegistry();
  registry.wallet = async () => {
    throw new CanbosoError('AUTH_FAILED', undefined, 401);
  };
  const service = new CanbosoReadService(db.pool, registry, true);
  const empty = await service.snapshot('balance');
  assert.equal(empty.data, null);
  assert.equal(empty.is_stale, true);
  assert.equal(empty.error_code, 'CANBOSO_SNAPSHOT_NOT_AVAILABLE');
  await assert.rejects(service.refresh('balance'), {
    code: 'CANBOSO_AUTH_FAILED',
    httpStatus: 503,
  });
  const failed = await service.snapshot('balance');
  assert.equal(failed.data, null);
  assert.equal(failed.fetched_at, null);
  assert.equal(failed.error_code, 'CANBOSO_AUTH_FAILED');
  assert.ok(failed.last_attempt_at);
  assert.ok(failed.refresh_available_at);
  await db.pool.query(
    "UPDATE supplier_read_state SET last_attempt_at=clock_timestamp()-interval '30 seconds' WHERE supplier_id='canboso' AND endpoint='balance'",
  );
  await assert.rejects(service.refresh('balance'), (error: unknown) => {
    assert.ok(error instanceof SupplierReadError);
    assert.equal(error.code, 'CANBOSO_REFRESH_COOLDOWN');
    assert.ok(error.retryAfterMs > 25000 && error.retryAfterMs <= 30000);
    return true;
  });
});

test('failed wallet refresh retains exact last good values and reports shared quota deadline', async () => {
  await clearCanboso();
  const wallet = {
    supplierId: 'canboso',
    money: { amount: '0', currency: 'USD' },
    balanceVnd: '9007199254740993',
    usdtBalance: '0.000000000000000001',
    updatedAt: null,
  };
  await db.pool.query(
    "INSERT INTO supplier_read_state(supplier_id,endpoint,data,fetched_at) VALUES('canboso','balance',$1,clock_timestamp()-interval '2 minutes')",
    [JSON.stringify(wallet)],
  );
  const registry = new SupplierRegistry();
  registry.wallet = async () => {
    throw new CanbosoError('RATE_LIMITED', undefined, 429, 120000);
  };
  const service = new CanbosoReadService(db.pool, registry, true);
  const before = await service.snapshot('balance');
  await new CanbosoDatabaseQuota(db.pool).penalize(120000);
  await assert.rejects(service.refresh('balance'), {
    code: 'CANBOSO_RATE_LIMITED',
    httpStatus: 429,
    retryAfterMs: 120000,
  });
  const after = await service.snapshot('balance');
  assert.deepEqual(after.data, wallet);
  assert.equal(after.fetched_at, before.fetched_at);
  assert.equal(after.error_code, 'CANBOSO_RATE_LIMITED');
  assert.equal(after.is_stale, true);
  assert.ok(Date.parse(after.refresh_available_at!) - Date.now() > 110000);
  await db.pool.query(
    "UPDATE supplier_read_quota SET blocked_until='-infinity' WHERE supplier_id='canboso'",
  );
});

test('CanBoSo database quota persists 429 penalties and serializes concurrent reservations', async () => {
  const a = new CanbosoDatabaseQuota(db.pool),
    b = new CanbosoDatabaseQuota(db.pool);
  await db.pool.query(
    "UPDATE supplier_read_quota SET next_request_at='-infinity',blocked_until='-infinity' WHERE supplier_id='canboso'",
  );
  const signal = AbortSignal.timeout(10000),
    starts: number[] = [];
  await Promise.all(
    [a, b].map(async (quota) => {
      await quota.reserve(signal);
      starts.push(Date.now());
    }),
  );
  starts.sort((x, y) => x - y);
  assert.ok(
    starts[1]! - starts[0]! >= 2100,
    'the persisted reservation must pace separate runtime clients',
  );
  await a.penalize(300000);
  await assert.rejects(
    b.reserve(signal),
    (e: unknown) =>
      e instanceof CanbosoError &&
      e.canbosoCode === 'RATE_LIMITED' &&
      (e.retryAfterMs ?? 0) > 290000,
  );
  await a.penalize(1000);
  await assert.rejects(
    b.reserve(signal),
    (e: unknown) => e instanceof CanbosoError && (e.retryAfterMs ?? 0) > 290000,
  );
});
