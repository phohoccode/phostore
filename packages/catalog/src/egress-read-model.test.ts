import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { egressFixture } from './egress-test-fixture.js';
import { catalogProductSelect } from './catalog-product-query.js';
import { catalogProductDto } from './catalog-product-model.js';
import { CanbosoReadService } from './canboso-read.js';
import { VuaviaReadService } from './vuavia-read.js';
import { createVuaviaSupplierAdapter } from '@sumistore/sumistore';
import type { CatalogProductDto } from '@sumistore/contracts';

let fixture: Awaited<ReturnType<typeof egressFixture>>;
before(async () => {
  fixture = await egressFixture();
});
after(async () => {
  await fixture?.close();
});
async function originalRows() {
  return (
    await fixture.pool.query(`${catalogProductSelect} ORDER BY s.sort_order,s.id LIMIT 10001`)
  ).rows.map((row) => catalogProductDto(row, fixture.policy));
}
function stats(rows: CatalogProductDto[]) {
  return {
    total: rows.length,
    active: rows.filter((row) => row.isPublished && row.supplier.active).length,
    disabled: rows.filter((row) => row.status === 'DISABLED').length,
    inStock: rows.filter((row) => row.stockStatus === 'IN_STOCK').length,
    outOfStock: rows.filter((row) => row.stockStatus === 'OUT_OF_STOCK').length,
    unpriced: rows.filter((row) => row.salePriceVnd === null || row.salePriceVnd === 0).length,
    attention: rows.filter(
      (row) =>
        row.warnings.length > 0 ||
        (row.salePriceVnd !== null &&
          row.supplierCostVnd !== null &&
          row.salePriceVnd <= row.supplierCostVnd),
    ).length,
  };
}
test('SQL-paged default catalog preserves complete DTOs, deterministic ordering and empty-page totals', async () => {
  const rows = await originalRows();
  for (const page of [1, 2, 10, 11, 1000]) {
    const result = await fixture.admin.list({ page, limit: 25 });
    assert.equal(result.total, rows.length);
    assert.deepEqual(result.items, rows.slice((page - 1) * 25, page * 25));
  }
  const missing = await fixture.admin.list({ search: 'does-not-exist', page: 2 });
  assert.deepEqual(missing.items, []);
  assert.equal(missing.total, 0);
  const scoped = await fixture.admin.list({
    search: 'Fixture 00',
    supplierId: 'sumistore',
    page: 2,
    limit: 10,
  });
  const expected = rows.filter((row) => row.title.includes('Fixture 00'));
  assert.deepEqual(scoped.items, expected.slice(10, 20));
  assert.equal(scoped.total, expected.length);
  await assert.rejects(fixture.admin.list({ supplierId: 'unregistered' }), /INVALID_SUPPLIER_ID/);
});
test('statistics and derived filters retain the original shared policy across stale/cost/title/stock states', async () => {
  const rows = await originalRows();
  assert.deepEqual(await fixture.admin.stats(), stats(rows));
  for (const status of [
    'ACTIVE',
    'DISABLED',
    'UNKNOWN',
    'IN_STOCK',
    'OUT_OF_STOCK',
    'UNPRICED',
    'ATTENTION',
  ] as const) {
    const expected = rows.filter((row) =>
      status === 'ACTIVE'
        ? row.isPublished && row.supplier.active
        : status === 'IN_STOCK' || status === 'OUT_OF_STOCK'
          ? row.stockStatus === status
          : status === 'UNPRICED'
            ? row.salePriceVnd === null || row.salePriceVnd === 0
            : status === 'ATTENTION'
              ? row.warnings.length > 0 ||
                (row.salePriceVnd !== null &&
                  row.supplierCostVnd !== null &&
                  row.salePriceVnd <= row.supplierCostVnd)
              : row.status === status,
    );
    const page = await fixture.admin.list({ status, limit: 25 });
    assert.equal(page.total, expected.length);
    assert.deepEqual(page.items, expected.slice(0, 25));
  }
  const sorted = await fixture.admin.list({ sort: 'price_desc', page: 2, limit: 25 });
  assert.deepEqual(
    sorted.items,
    [...rows].sort((a, b) => (b.salePriceVnd ?? 0) - (a.salePriceVnd ?? 0)).slice(25, 50),
  );
});
test('CanBoSo SQL snapshot pages preserve array order, total, error/config state and malformed-data rejection', async () => {
  for (const endpoint of ['products', 'orders'] as const) {
    const page = await fixture.canboso.snapshot(endpoint, 3, 7);
    assert.deepEqual(page.data, {
      items: fixture.products.slice(14, 21),
      total: 500,
      page: 3,
      limit: 7,
    });
    const end = await fixture.canboso.snapshot(endpoint, 1000, 7);
    assert.deepEqual(end.data, { items: [], total: 500, page: 1000, limit: 7 });
  }
  await fixture.pool.query(
    "UPDATE supplier_read_state SET error_code='CANBOSO_READ_FAILED' WHERE supplier_id='canboso' AND endpoint='products'",
  );
  const failed = await fixture.canboso.snapshot('products', 2, 5);
  assert.equal(failed.is_stale, true);
  assert.equal(failed.error_code, 'CANBOSO_READ_FAILED');
  const disabled = await new CanbosoReadService(fixture.pool, fixture.registry, false).snapshot(
    'products',
  );
  assert.equal(disabled.error_code, 'CANBOSO_NOT_CONFIGURED');
  await fixture.pool.query(
    "UPDATE supplier_read_state SET data='{}'::jsonb WHERE supplier_id='canboso' AND endpoint='orders'",
  );
  await assert.rejects(fixture.canboso.snapshot('orders'), /CANBOSO_SNAPSHOT_INVALID/);
});
test('Vuavia metadata health preserves snapshot freshness/errors and never reads product bodies', async () => {
  const health = await fixture.vuavia.catalogHealth();
  const snapshot = await fixture.vuavia.snapshot('products');
  assert.equal(health.fetchedAt, new Date(snapshot.fetched_at!).toISOString());
  assert.equal(health.freshness, snapshot.is_stale ? 'STALE' : 'FRESH');
  await fixture.pool.query(
    "UPDATE supplier_read_state SET error_code='VUAVIA_READ_FAILED',fetched_at=now()-interval '2 minutes' WHERE supplier_id='vuavia' AND endpoint='products'",
  );
  assert.equal((await fixture.vuavia.catalogHealth()).freshness, 'STALE');
  assert.equal((await fixture.vuavia.catalogHealth()).errorCode, 'VUAVIA_READ_FAILED');
  const disabledAdapter = createVuaviaSupplierAdapter({ apiKey: undefined });
  assert.equal(
    (await new VuaviaReadService(fixture.pool, disabledAdapter).catalogHealth()).errorCode,
    'VUAVIA_NOT_CONFIGURED',
  );
});
test('catalog health returns the same newest run while explicit history remains bounded to 50', async () => {
  const history = await fixture.operations.runs(undefined, true);
  assert.equal(history.length, 50);
  assert.deepEqual((await fixture.operations.health()).latestRun, history[0]);
});
test('default SQL pagination retains the 10,000-product breadth guard even for empty deep pages', async () => {
  await fixture.pool
    .query(`INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
    SELECT 'wide-'||g,'Wide fixture',1000,1,'IN_STOCK',true FROM generate_series(1,10001) g`);
  await fixture.pool.query(`INSERT INTO store_products(supplier_product_id,display_name)
    SELECT id,name FROM supplier_products WHERE supplier_product_id LIKE 'wide-%'`);
  await assert.rejects(fixture.admin.list({ page: 100000 }), /CATALOG_QUERY_TOO_BROAD/);
  await assert.rejects(fixture.admin.stats(), /CATALOG_QUERY_TOO_BROAD/);
});
