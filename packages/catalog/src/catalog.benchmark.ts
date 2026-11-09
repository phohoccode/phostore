/* eslint-disable @typescript-eslint/no-explicit-any */
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogSync } from './sync.js';

// Local-only benchmark. It uses an isolated PostgreSQL schema and synthetic fixtures;
// it never targets DATABASE_URL in a deployment runtime.
const db = await isolatedTestDatabase();
let queryCount = 0;
const simulatedRttMs = Math.max(0, Number(process.env.CATALOG_BENCHMARK_RTT_MS ?? 0) || 0);
const pool = db.pool as typeof db.pool & { connect: typeof db.pool.connect };
const originalConnect = pool.connect.bind(pool);
const wrap = (client: any) => {
  const query = client.query.bind(client);
  client.query = async (...args: unknown[]) => {
    queryCount++;
    if (simulatedRttMs) await new Promise((resolve) => setTimeout(resolve, simulatedRttMs));
    return query(...args);
  };
  return client;
};
pool.connect = ((...args: unknown[]) => {
  if (typeof args[0] === 'function')
    return originalConnect((error, client, release) =>
      (args[0] as (e: unknown, c: unknown, r: () => void) => void)(
        error,
        client ? wrap(client) : client,
        release,
      ),
    );
  return originalConnect().then(wrap);
}) as typeof pool.connect;

const products = Array.from({ length: 527 }, (_, i) => ({
  externalId: `benchmark-product-${i}`,
  title: `Benchmark product ${i}`,
  description: 'benchmark',
  categoryId: `benchmark-category-${i % 111}`,
  categoryName: `Benchmark category ${i % 111}`,
  costVnd: 10_000,
  stockCount: 5,
  stockStatus: 'IN_STOCK' as const,
  active: true,
}));
const categories = Array.from({ length: 111 }, (_, i) => ({
  externalId: `benchmark-category-${i}`,
  name: `Benchmark category ${i}`,
}));
const source = {
  async categories() {
    return categories;
  },
  async products(query: { page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 100;
    return {
      page,
      limit,
      total: products.length,
      products: products.slice((page - 1) * limit, page * limit),
    };
  },
  async product(id: string) {
    return products.find((product) => product.externalId === id)!;
  },
  async balance() {
    return 1_000;
  },
};

try {
  const sync = new CatalogSync(db.pool, source, {
    batchSize: 100,
    maxPages: 10,
    timeoutMs: 120_000,
    lowBalanceVnd: 10_000,
    maxMissingBps: 6_000,
  });
  const startedAt = Date.now();
  const runId = await sync.start({ kind: 'FULL' }, 'benchmark:local');
  await sync.drain();
  const client = await originalConnect();
  try {
    const run = (
      await client.query(
        'SELECT status,inserted_count,updated_count,unchanged_count,pages,products_written,categories_seen FROM catalog_sync_runs WHERE id=$1',
        [runId],
      )
    ).rows[0];
    console.log(
      JSON.stringify({
        environment: 'local-isolated-postgresql',
        elapsedMs: Date.now() - startedAt,
        queryCount,
        legacyRoundTripsEstimate: 1_712,
        simulatedRttMs,
        legacyRttOnlyEstimateMs: 1_712 * simulatedRttMs,
        run,
        heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      }),
    );
  } finally {
    client.release();
  }
} finally {
  await db.close();
}
