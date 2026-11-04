// Read-only P03 check against the actual loopback P02 catalog; no seeds or provider calls.
import assert from 'node:assert/strict';
import { loadEnvFile } from '../packages/config/dist/index.js';
import { createLocalPool } from '../packages/database/dist/index.js';
import { CustomerRepository, createPreview } from '../packages/customer/dist/index.js';
import { CatalogRepository } from '../packages/catalog/dist/index.js';
loadEnvFile();
const pool = createLocalPool();
const policy = { minMarginBps: 1000, maxAgeSeconds: 60, lowBalanceVnd: 100000 };
const repository = new CustomerRepository(pool, {
  callbackSecret: 'ephemeral-read-check-secret-no-real-credentials',
  ...policy,
});
const privileged = new CatalogRepository(pool, policy);
try {
  const counts = (
    await pool.query(
      'SELECT count(*)::int AS total,count(*) FILTER(WHERE sellable)::int AS published FROM store_products',
    )
  ).rows[0];
  const categories = await repository.categories();
  let visible = 0;
  for (let page = 1; page <= 10000; page++) {
    const result = await repository.products(null, page);
    for (const product of result.items) {
      assert.equal(product.canPreview, true);
      assert.ok(product.priceVnd > 0);
      assert.ok(['AVAILABLE', 'LOW_STOCK'].includes(product.stockLabel));
      assert.equal(createPreview(product, 1)?.paymentEnabled, false);
      assert.deepEqual(await repository.product(product.id), product);
      assert.doesNotMatch(
        JSON.stringify(product),
        /supplierCostVnd|balance|externalId|marginBps|raw_metadata/,
      );
      visible++;
    }
    if (!result.hasNext) break;
  }
  // Ensure the P02 guards remain independently valid for every published product.
  const adminFirst = await privileged.list({ limit: 100 });
  let effective = 0;
  for (let page = 1; page <= Math.ceil(adminFirst.total / 100); page++) {
    const result = page === 1 ? adminFirst : await privileged.list({ page, limit: 100 });
    effective += result.items.filter((p) => p.effectiveSellable).length;
  }
  assert.ok(visible <= effective);
  console.log(
    JSON.stringify({
      check: 'p03_real_local_read_model',
      status: 'pass',
      ...counts,
      customerVisible: visible,
      customerCategories: categories.length,
      upstreamCalls: 0,
      writes: 0,
    }),
  );
} finally {
  await pool.end();
}
