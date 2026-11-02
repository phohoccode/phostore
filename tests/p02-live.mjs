import assert from 'node:assert/strict';
import { loadEnvFile } from '../packages/config/dist/index.js';
import { createCatalogRuntime } from '../packages/catalog/dist/index.js';
if (!process.argv.includes('--live-read-only')) throw new Error('Consent flag required');
loadEnvFile();
let runtime;
try {
  runtime = createCatalogRuntime();
  if (!runtime.sync) throw new Error('Supplier config or consent missing');
  const before = await runtime.pool.query('SELECT count(*)::integer AS n FROM supplier_products');
  const overrides = await runtime.pool.query(
    'SELECT id,display_name,display_description,sale_price_vnd,sellable,version,sort_order FROM store_products ORDER BY id',
  );
  const fullId = await runtime.sync.start({ kind: 'FULL' }, 'operator:p02-live-smoke');
  await runtime.sync.drain();
  const run = (await runtime.repository.runs(fullId))[0];
  assert.equal(run.status, 'SUCCEEDED');
  const rows = await runtime.pool.query(
    'SELECT count(*)::integer AS n,count(DISTINCT supplier_product_id)::integer AS unique_ids FROM supplier_products',
  );
  assert.equal(rows.rows[0].n, rows.rows[0].unique_ids);
  const afterOverrides = await runtime.pool.query(
    'SELECT id,display_name,display_description,sale_price_vnd,sellable,version,sort_order FROM store_products WHERE id=ANY($1::uuid[]) ORDER BY id',
    [overrides.rows.map((r) => r.id)],
  );
  assert.deepEqual(afterOverrides.rows, overrides.rows);
  console.log(
    JSON.stringify({
      check: 'live_full_sync',
      status: 'pass',
      pages: run.pages,
      products: run.productsSeen,
      previousRows: before.rows[0].n,
      currentRows: rows.rows[0].n,
    }),
  );
  const selected = (
    await runtime.pool.query(
      'SELECT supplier_product_id FROM supplier_products WHERE supplier_active ORDER BY id LIMIT 1',
    )
  ).rows[0];
  if (selected) {
    const id = await runtime.sync.start(
      { kind: 'PRODUCT', productId: selected.supplier_product_id },
      'operator:p02-live-smoke',
    );
    await runtime.sync.drain();
    assert.equal((await runtime.repository.runs(id))[0].status, 'SUCCEEDED');
    console.log(JSON.stringify({ check: 'live_product_detail_sync', status: 'pass' }));
  }
  const balanceId = await runtime.sync.start({ kind: 'BALANCE' }, 'operator:p02-live-smoke');
  await runtime.sync.drain();
  assert.equal((await runtime.repository.runs(balanceId))[0].status, 'SUCCEEDED');
  const wallet = await runtime.repository.wallet();
  assert.equal(typeof wallet.supplierBalanceVnd, 'number');
  console.log(JSON.stringify({ check: 'live_balance_schema_sync', status: 'pass' }));
  const products = await runtime.repository.list({ limit: 2 });
  assert.ok(products.total > 0);
  console.log(
    JSON.stringify({ check: 'local_admin_read_model', status: 'pass', total: products.total }),
  );
} catch {
  console.error(
    JSON.stringify({
      check: 'p02_live_smoke',
      status: 'failed',
      reason: 'Inspect authenticated sync-run status locally; no provider payload logged',
    }),
  );
  process.exitCode = 1;
} finally {
  await runtime?.close();
}
