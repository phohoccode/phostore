/* eslint-disable @typescript-eslint/no-explicit-any */
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogSync } from './sync.js';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, basename, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

// Local-only benchmark. It uses an isolated PostgreSQL schema and synthetic fixtures;
// it never targets DATABASE_URL in a deployment runtime.
const simulatedRttMs = Number(process.env.CATALOG_BENCHMARK_RTT_MS ?? 0);
if (!Number.isInteger(simulatedRttMs) || simulatedRttMs < 0 || simulatedRttMs > 250)
  throw new Error('CATALOG_BENCHMARK_RTT_MS must be an integer in 0..250');
const db = await isolatedTestDatabase();
let queryCount = 0;
let persistStartedAt = 0,
  persistMs = 0,
  commitMs = 0;
const legacy = process.argv.includes('--legacy');
let scratch: string | undefined;
let Sync = CatalogSync;
let implementationRevision = 'worktree';
let legacySourceHash: string | undefined;
try {
  if (legacy) {
    // Reproduce the actual historical implementation, rather than a RTT estimate.
    // Only this local test entrypoint loads it; no runtime fallback exists.
    implementationRevision = execFileSync('git', ['rev-parse', 'd99792e^'], {
      encoding: 'utf8',
    }).trim();
    const original = execFileSync(
      'git',
      ['show', `${implementationRevision}:packages/catalog/src/sync.ts`],
      { encoding: 'utf8' },
    );
    legacySourceHash = createHash('sha256').update(original).digest('hex');
    scratch = await mkdtemp(join(tmpdir(), 'sumistore-catalog-benchmark-'));
    if (
      !resolve(scratch).startsWith(resolve(tmpdir()) + sep) ||
      !basename(scratch).startsWith('sumistore-catalog-benchmark-')
    )
      throw new Error('INVALID_BENCHMARK_SCRATCH');
    await writeFile(join(scratch, 'package.json'), '{"type":"module"}');
    await writeFile(
      join(scratch, 'sync.ts'),
      original.replace(
        "'@sumistore/sumistore'",
        JSON.stringify(new URL('../../sumistore/src/index.ts', import.meta.url).href),
      ),
    );
    Sync = (await import(pathToFileURL(join(scratch, 'sync.ts')).href)).CatalogSync;
  }
  const pool = db.pool as typeof db.pool & { connect: typeof db.pool.connect };
  const originalConnect = pool.connect.bind(pool);
  const wrappedClients = new WeakSet<object>();
  const wrap = (client: any) => {
    if (wrappedClients.has(client)) return client;
    wrappedClients.add(client);
    const query = client.query.bind(client);
    client.query = (...args: any[]) => {
      queryCount++;
      const text = typeof args[0] === 'string' ? args[0] : (args[0]?.text ?? '');
      const startedAt = Date.now();
      if (!persistStartedAt && /INSERT INTO categories/.test(text)) persistStartedAt = startedAt;
      if (/SET status='SUCCEEDED'/.test(text) && persistStartedAt)
        persistMs = startedAt - persistStartedAt;
      const callback = typeof args.at(-1) === 'function' ? args.pop() : undefined;
      if (callback) {
        const invoke = () => {
          try {
            query(...args, callback);
          } catch (error) {
            callback(error);
          }
        };
        if (simulatedRttMs) setTimeout(invoke, simulatedRttMs);
        else invoke();
        return client;
      }
      return (async () => {
        if (simulatedRttMs) await new Promise((resolve) => setTimeout(resolve, simulatedRttMs));
        const result = await query(...args);
        if (text === 'COMMIT') commitMs += Date.now() - startedAt;
        return result;
      })();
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
  let supplierFetchMs = 0;
  const source = {
    async categories() {
      const started = performance.now();
      supplierFetchMs += performance.now() - started;
      return categories;
    },
    async products(query: { page?: number; limit?: number }) {
      const started = performance.now();
      const page = query.page ?? 1;
      const limit = query.limit ?? 100;
      const result = {
        page,
        limit,
        total: products.length,
        products: products.slice((page - 1) * limit, page * limit),
      };
      supplierFetchMs += performance.now() - started;
      return result;
    },
    async product(id: string) {
      return products.find((product) => product.externalId === id)!;
    },
    async balance() {
      return 1_000;
    },
  };

  const sync = new Sync(db.pool, source, {
    batchSize: 100,
    maxPages: 10,
    timeoutMs: 120_000,
    lowBalanceVnd: 10_000,
    maxMissingBps: 6_000,
  });
  const startedAt = Date.now();
  const runId = await sync.start({ kind: 'FULL' }, 'benchmark:local');
  await sync.drain();
  const elapsedMs = Date.now() - startedAt;
  const syncQueryCount = queryCount;
  const client = await originalConnect();
  try {
    const run = (
      await client.query(
        'SELECT status,inserted_count,updated_count,unchanged_count,pages,products_written,categories_seen FROM catalog_sync_runs WHERE id=$1',
        [runId],
      )
    ).rows[0];
    assert.equal(run.status, 'SUCCEEDED');
    assert.equal(run.inserted_count, 527);
    assert.equal(run.products_written, 527);
    assert.equal(run.categories_seen, 111);
    assert.equal(run.pages, 6);
    console.log(
      JSON.stringify({
        environment: 'local-isolated-postgresql',
        at: new Date().toISOString(),
        elapsedMs,
        implementation: legacy ? 'legacy-per-row' : 'bulk-current',
        implementationRevision,
        ...(legacySourceHash ? { legacySourceHash } : {}),
        queryCount: syncQueryCount,
        simulatedRttMs,
        persistMs,
        commitMs,
        supplierFetchMs,
        run,
        heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      }),
    );
  } finally {
    client.release();
  }
} finally {
  await db.close();
  if (scratch) await rm(scratch, { recursive: true, force: true });
}
