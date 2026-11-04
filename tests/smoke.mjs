import assert from 'node:assert/strict';
import { loadEnvFile } from '../packages/config/dist/index.js';
import { createApi } from '../apps/api/dist/server.js';
import { localDatabaseUrl } from '../packages/database/dist/index.js';
import { createLocalPool } from '../packages/database/dist/index.js';
import { CatalogRepository } from '../packages/catalog/dist/index.js';
import { FulfillmentReadRepository } from '../packages/fulfillment/dist/index.js';

loadEnvFile();
const pool = createLocalPool();
const app = createApi({
  databaseUrl: localDatabaseUrl(),
  fulfillment: new FulfillmentReadRepository(pool),
  catalog: {
    repository: new CatalogRepository(pool, {
      minMarginBps: 1000,
      maxAgeSeconds: 60,
      lowBalanceVnd: 100000,
    }),
  },
});
try {
  const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
  for (const [path, status] of [
    ['/health', 200],
    ['/ready', 200],
    ['/admin/status', 401],
    ['/admin/catalog/products', 401],
    ['/admin/supplier/wallet', 401],
    ['/admin/fulfillment', 401],
    ['/admin/fulfillment/health', 401],
    ['/admin/orders', 401],
    ['/admin/customers', 401],
    ['/admin/overview', 401],
    ['/admin/settings', 401],
  ]) {
    const response = await fetch(new URL(path, baseUrl));
    assert.equal(response.status, status);
    const body = await response.text();
    assert.doesNotMatch(body, /password|apiKey|supplierCostVnd|postgresql:/);
    console.log(JSON.stringify({ check: path, status: 'pass', httpStatus: status }));
  }
} finally {
  await app.close();
  await pool.end();
}
