import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, basename, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import type { QueryResult, Pool } from 'pg';
import {
  createPerformanceTrace,
  performanceSummary,
  runWithPerformanceTrace,
} from '@sumistore/config';
import { egressFixture } from './egress-test-fixture.js';
import { CatalogSupplierRegistry } from './catalog-supplier-registry.js';
import { CatalogAdminRead } from './catalog-admin-read.js';
import { CatalogOperationsRead } from './catalog-operations-read.js';
import { CanbosoReadService } from './canboso-read.js';
import { VuaviaReadService } from './vuavia-read.js';

// Explicitly local-only. isolatedTestDatabase rejects all non-local DB targets.
if (
  process.env.APP_ENV !== 'test' ||
  process.env.PURCHASE_RUNTIME_MODE !== 'disabled' ||
  process.env.PAYMENT_RUNTIME_MODE !== 'disabled'
)
  throw new Error('EGRESS_BENCHMARK_REQUIRES_DISABLED_TEST_ENVIRONMENT');
const baseline = '05dabc3';
const samples = 10;
const scratch = await mkdtemp(join(tmpdir(), 'phostore-egress-baseline-'));
if (
  !resolve(scratch).startsWith(resolve(tmpdir()) + sep) ||
  !basename(scratch).startsWith('phostore-egress-baseline-')
)
  throw new Error('INVALID_BENCHMARK_SCRATCH');
const fixture = await egressFixture();
const sourceHashes: Record<string, string> = {};
const dependencies: Record<string, string> = {
  '@sumistore/contracts': new URL('../../contracts/src/index.ts', import.meta.url).href,
  '@sumistore/sumistore': new URL('../../sumistore/src/index.ts', import.meta.url).href,
};
async function historical<T>(name: string): Promise<T> {
  const original = execFileSync('git', ['show', `${baseline}:packages/catalog/src/${name}.ts`], {
    encoding: 'utf8',
  });
  sourceHashes[name] = createHash('sha256').update(original).digest('hex');
  const source = original
    .replace(
      /from '(\.\/[^']+)'/g,
      (_match, specifier: string) =>
        `from '${new URL(specifier.replace(/\.js$/, '.ts'), import.meta.url).href}'`,
    )
    .replace(/from '(@sumistore\/[^']+)'/g, (match, specifier: string) =>
      dependencies[specifier] ? `from '${dependencies[specifier]}'` : match,
    );
  const path = join(scratch, name + '.ts');
  await writeFile(path, source);
  return import(pathToFileURL(path).href) as Promise<T>;
}
type CapturedQuery = { text: string; values: unknown[] };
let captured: CapturedQuery[] | undefined;
let rows = 0;
let bytes = 0;
const query = fixture.pool.query.bind(fixture.pool) as (...args: unknown[]) => Promise<QueryResult>;
fixture.pool.query = (async (...args: unknown[]) => {
  const result = await query(...args);
  if (captured) {
    const first = args[0] as string | { text: string; values?: unknown[] };
    captured.push({
      text: typeof first === 'string' ? first : first.text,
      values: ((typeof first === 'string' ? args[1] : first.values) as unknown[]) ?? [],
    });
    rows += result.rows.length;
    bytes += Buffer.byteLength(JSON.stringify(result.rows));
  }
  return result;
}) as Pool['query'];

try {
  await writeFile(join(scratch, 'package.json'), '{"type":"module"}');
  const [adminModule, opsModule, canbosoModule, vuaviaModule] = await Promise.all([
    historical<{ CatalogAdminRead: typeof CatalogAdminRead }>('catalog-admin-read'),
    historical<{ CatalogOperationsRead: typeof CatalogOperationsRead }>('catalog-operations-read'),
    historical<{ CanbosoReadService: typeof CanbosoReadService }>('canboso-read'),
    historical<{ VuaviaReadService: typeof VuaviaReadService }>('vuavia-read'),
  ]);
  const oldAdmin = new adminModule.CatalogAdminRead(
    fixture.pool,
    fixture.policy,
    new CatalogSupplierRegistry(fixture.pool),
  );
  const oldOps = new opsModule.CatalogOperationsRead(fixture.pool, fixture.policy);
  const oldCanboso = new canbosoModule.CanbosoReadService(fixture.pool, fixture.registry, true);
  const oldVuavia = new vuaviaModule.VuaviaReadService(fixture.pool, fixture.vuaviaAdapter);
  const cases: Array<{
    name: string;
    before: () => Promise<unknown>;
    after: () => Promise<unknown>;
  }> = [
    {
      name: 'admin-list-default',
      before: () => oldAdmin.list({ page: 1, limit: 25 }),
      after: () => fixture.admin.list({ page: 1, limit: 25 }),
    },
    { name: 'admin-stats', before: () => oldAdmin.stats(), after: () => fixture.admin.stats() },
    {
      name: 'canboso-snapshot-page',
      before: () => oldCanboso.snapshot('products', 2, 25),
      after: () => fixture.canboso.snapshot('products', 2, 25),
    },
    {
      name: 'vuavia-catalog-health',
      before: () => oldVuavia.catalogHealth(),
      after: () => fixture.vuavia.catalogHealth(),
    },
    {
      name: 'catalog-health',
      before: () => oldOps.health(),
      after: () => fixture.operations.health(),
    },
  ];
  const results = [];
  for (const entry of cases) {
    assert.deepEqual(await entry.after(), await entry.before(), entry.name + ' DTO parity');
    const variants: Record<string, unknown> = {};
    for (const variant of ['before', 'after'] as const) {
      for (let warmup = 0; warmup < 2; warmup++) await entry[variant]();
      const durations: number[] = [];
      const records: Array<{
        queries: number;
        rows: number;
        returnedJsonBytes: number;
        poolAcquireMs: number;
      }> = [];
      let statements: CapturedQuery[] = [];
      for (let i = 0; i < samples; i++) {
        captured = [];
        rows = 0;
        bytes = 0;
        const trace = createPerformanceTrace(`egress-${variant}-${i}`);
        const start = performance.now();
        try {
          await runWithPerformanceTrace(trace, entry[variant]);
        } finally {
          durations.push(performance.now() - start);
          statements = captured;
          captured = undefined;
        }
        records.push({
          queries: statements.length,
          rows,
          returnedJsonBytes: bytes,
          poolAcquireMs: performanceSummary(trace).dbAcquireTotalMs ?? 0,
        });
      }
      const plans = [];
      for (const statement of statements) {
        const explained = await query(
          'EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + statement.text,
          statement.values,
        );
        const plan = explained.rows[0]!['QUERY PLAN'][0];
        plans.push({
          fingerprint: createHash('sha256').update(statement.text).digest('hex').slice(0, 16),
          executionMs: plan['Execution Time'],
          planningMs: plan['Planning Time'],
          actualRows: plan.Plan['Actual Rows'],
          sharedHitBlocks: plan.Plan['Shared Hit Blocks'],
          sharedReadBlocks: plan.Plan['Shared Read Blocks'],
          tempWrittenBlocks: plan.Plan['Temp Written Blocks'],
        });
      }
      durations.sort((a, b) => a - b);
      const average = (key: keyof (typeof records)[number]) =>
        Number((records.reduce((sum, item) => sum + item[key], 0) / records.length).toFixed(3));
      variants[variant] = {
        queries: average('queries'),
        rows: average('rows'),
        returnedJsonBytes: average('returnedJsonBytes'),
        poolAcquireMs: average('poolAcquireMs'),
        p50Ms: Number(durations[4]!.toFixed(3)),
        p95Ms: Number(durations[9]!.toFixed(3)),
        plans,
      };
    }
    results.push({ operation: entry.name, ...variants });
  }
  const output = {
    baseline,
    sourceHashes,
    scope: 'isolated-local-postgresql',
    fixture: { catalogProducts: 250, snapshotItems: 500, syncRuns: 60 },
    samples,
    concurrency: 1,
    warmup: 2,
    measurement:
      'Exact UTF-8 JSON bytes of all returned row arrays; not PostgreSQL protocol, TLS, supplier HTTP or Supabase billed egress.',
    productionEgressReductionVerified: false,
    results,
  };
  const path = process.argv.find((arg) => arg.startsWith('--output='))?.slice('--output='.length);
  if (path) await writeFile(resolve(path), JSON.stringify(output, null, 2) + '\n');
  console.log(JSON.stringify(output, null, 2));
} finally {
  await fixture.close();
  const target = resolve(scratch);
  await rm(target, { recursive: true, force: true });
}
