import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, basename, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import type { Pool, QueryResult } from 'pg';
import { egressFixture } from './egress-test-fixture.js';
import { CatalogSupplierRegistry } from './catalog-supplier-registry.js';
import type { CatalogAdminRead } from './catalog-admin-read.js';

if (
  process.env.APP_ENV !== 'test' ||
  process.env.PURCHASE_RUNTIME_MODE !== 'disabled' ||
  process.env.PAYMENT_RUNTIME_MODE !== 'disabled'
)
  throw new Error('BENCHMARK_REQUIRES_DISABLED_TEST_ENVIRONMENT');
const baseline = 'de08f09';
const samples = 10;
const scratch = await mkdtemp(join(tmpdir(), 'phostore-admin-read-'));
if (
  !resolve(scratch).startsWith(resolve(tmpdir()) + sep) ||
  !basename(scratch).startsWith('phostore-admin-read-')
)
  throw new Error('INVALID_BENCHMARK_SCRATCH');
const fixture = await egressFixture();
const original = execFileSync(
  'git',
  ['show', `${baseline}:packages/catalog/src/catalog-admin-read.ts`],
  { encoding: 'utf8' },
);
const historical = original.replace(
  /from '(\.\/[^']+)'/g,
  (_match, specifier: string) =>
    `from '${new URL(specifier.replace(/\.js$/, '.ts'), import.meta.url).href}'`,
);
type Statement = { text: string; values: unknown[] };
let captured: Statement[] | undefined;
let returnedRows = 0,
  returnedBytes = 0;
const query = fixture.pool.query.bind(fixture.pool) as (...args: unknown[]) => Promise<QueryResult>;
fixture.pool.query = (async (...args: unknown[]) => {
  const result = await query(...args);
  if (captured) {
    const input = args[0] as string | { text: string; values?: unknown[] };
    captured.push({
      text: typeof input === 'string' ? input : input.text,
      values: ((typeof input === 'string' ? args[1] : input.values) as unknown[]) ?? [],
    });
    returnedRows += result.rows.length;
    returnedBytes += Buffer.byteLength(JSON.stringify(result.rows));
  }
  return result;
}) as Pool['query'];
try {
  await writeFile(join(scratch, 'package.json'), '{"type":"module"}');
  const modulePath = join(scratch, 'catalog-admin-read.ts');
  await writeFile(modulePath, historical);
  const OldAdmin = (
    (await import(pathToFileURL(modulePath).href)) as { CatalogAdminRead: typeof CatalogAdminRead }
  ).CatalogAdminRead;
  const before = new OldAdmin(
    fixture.pool,
    fixture.policy,
    new CatalogSupplierRegistry(fixture.pool),
  );
  await query(`INSERT INTO categories(supplier_category_id,name)
    SELECT 'egress-cat-'||g,'Legacy category '||g FROM generate_series(1,50) g
    UNION ALL SELECT source||':'||g,source||' category '||g
      FROM unnest(ARRAY['canboso','vuavia']) source CROSS JOIN generate_series(1,63) g`);
  await query(`UPDATE supplier_products p SET category_id=c.id FROM categories c
    WHERE c.supplier_category_id='egress-cat-'||((split_part(p.supplier_product_id,'-',2)::int%50)+1)`);
  await query(`INSERT INTO supplier_offers(supplier_id,external_product_id,title,price_amount,price_currency,
    stock_count,stock_status,product_type,metadata,last_synced_at)
    SELECT CASE WHEN g<=704 THEN 'canboso' ELSE 'vuavia' END,'bench-'||g,'Offer '||g,1000,'VND',10,'IN_STOCK','account',
      jsonb_build_object('categoryId',((g%63)+1)::text,'deliveryType','AUTO'),now()-interval '2 hours'
    FROM generate_series(1,1404) g`);
  await query(`INSERT INTO store_products(supplier_offer_id,display_name,sale_price_vnd,sort_order)
    SELECT id,title,2000,0 FROM supplier_offers WHERE supplier_id IN ('canboso','vuavia') AND external_product_id LIKE 'bench-%'`);
  await query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    SELECT 'CATALOG_SYNC','supplier',gen_random_uuid(),'{"fixture":true}' FROM generate_series(1,20000)`);
  for (const table of [
    'categories',
    'store_products',
    'supplier_products',
    'supplier_offers',
    'audit_logs',
  ])
    await query('ANALYZE ' + table);
  // Deliberately leave the rarely updated singleton controls without ANALYZE.
  // This reproduces a bad estimate without changing JIT/pool/runtime settings.
  const files = [
    '0065_fail_closed_unknown_supplier_catalog.sql',
    '0066_catalog_projection_read_plan.sql',
  ];
  const migrations = await Promise.all(
    files.map((file) =>
      readFile(new URL('../../../supabase/migrations/' + file, import.meta.url), 'utf8'),
    ),
  );
  const cases = [
    { name: 'product-stats', call: (read: CatalogAdminRead) => read.stats() },
    {
      name: 'product-list-default',
      call: (read: CatalogAdminRead) => read.list({ page: 1, limit: 25 }),
    },
    {
      name: 'product-list-attention',
      call: (read: CatalogAdminRead) => read.list({ status: 'ATTENTION', page: 1, limit: 25 }),
    },
    { name: 'categories', call: (read: CatalogAdminRead) => read.categories() },
  ];
  const expected = new Map<string, unknown>();
  const results: Array<{ operation: string; before?: unknown; after?: unknown }> = cases.map(
    (entry) => ({ operation: entry.name }),
  );
  for (const [variant, reader, migration] of [
    ['before', before, migrations[0]!],
    ['after', fixture.admin, migrations[1]!],
  ] as const) {
    await query(
      migration.slice(
        migration.indexOf('CREATE OR REPLACE VIEW'),
        migration.lastIndexOf('COMMIT;'),
      ),
    );
    for (const [caseIndex, entry] of cases.entries()) {
      const dto = await entry.call(reader);
      if (variant === 'before') expected.set(entry.name, dto);
      else assert.deepEqual(dto, expected.get(entry.name), entry.name + ' parity');
      for (let warmup = 0; warmup < 2; warmup++) await entry.call(reader);
      const timings: number[] = [];
      let statements: Statement[] = [];
      let rows = 0,
        bytes = 0,
        count = 0;
      for (let i = 0; i < samples; i++) {
        captured = [];
        returnedRows = 0;
        returnedBytes = 0;
        const start = performance.now();
        await entry.call(reader);
        timings.push(performance.now() - start);
        statements = captured;
        captured = undefined;
        rows += returnedRows;
        bytes += returnedBytes;
        count += statements.length;
      }
      const plans = [];
      for (const statement of statements) {
        const plan = (
          await query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ' + statement.text, statement.values)
        ).rows[0]!['QUERY PLAN'][0];
        plans.push({
          estimatedCost: plan.Plan['Total Cost'],
          executionMs: plan['Execution Time'],
          planningMs: plan['Planning Time'],
          estimatedRows: plan.Plan['Plan Rows'],
          actualRows: plan.Plan['Actual Rows'],
          sharedHitBlocks: plan.Plan['Shared Hit Blocks'],
          tempWrittenBlocks: plan.Plan['Temp Written Blocks'],
          jitMs: plan.JIT?.Timing?.Total ?? 0,
        });
      }
      timings.sort((a, b) => a - b);
      results[caseIndex]![variant] = {
        queries: count / samples,
        rows: rows / samples,
        jsonBytes: bytes / samples,
        p50Ms: Number(timings[4]!.toFixed(3)),
        p95Ms: Number(timings[9]!.toFixed(3)),
        plans,
      };
      console.info(
        JSON.stringify({
          operation: entry.name,
          variant,
          ...(results[caseIndex]![variant] as object),
        }),
      );
    }
  }
  const output = {
    baseline,
    scope: 'isolated-local-postgresql',
    sourceSha256: createHash('sha256').update(original).digest('hex'),
    migrationSha256: Object.fromEntries(
      files.map((file, index) => [
        file,
        createHash('sha256').update(migrations[index]!).digest('hex'),
      ]),
    ),
    fixture: {
      products: 1654,
      categories: 176,
      extraAuditRows: 20000,
      singletonControlsAnalyzed: false,
    },
    samples,
    warmups: 2,
    concurrency: 1,
    productionMeasured: false,
    measurement:
      'Exact UTF-8 JSON bytes of decoded SQL row arrays; local latency includes DTO mapping; no Auth, VPS or provider latency.',
    results,
  };
  const outputPath = process.argv.find((arg) => arg.startsWith('--output='))?.slice(9);
  if (outputPath) await writeFile(resolve(outputPath), JSON.stringify(output, null, 2) + '\n');
} finally {
  await fixture.close();
  await rm(resolve(scratch), { recursive: true, force: true });
}
