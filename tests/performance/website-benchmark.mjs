import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '../../packages/database/dist/index.js';
import { FulfillmentReadRepository } from '../../packages/fulfillment/dist/index.js';
import { syntheticOptions, syntheticPaidFixture } from '../../packages/fulfillment/dist/testing.js';
import { AdminReadRepository } from '../../apps/api/dist/admin-read-model.js';

assert.notEqual(process.env.NODE_ENV, 'production', 'website benchmark is local/test only');
const samples = Number(process.env.WEBSITE_BENCHMARK_SAMPLES ?? 60);
assert(Number.isInteger(samples) && samples >= 50 && samples <= 200);

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
};
const summarize = (values) => ({
  samples: values.length,
  p50Ms: Number(percentile(values, 0.5).toFixed(3)),
  p95Ms: Number(percentile(values, 0.95).toFixed(3)),
  p99Ms: Number(percentile(values, 0.99).toFixed(3)),
});
const measure = async (fn) => {
  const values = [];
  for (let i = 0; i < 5; i++) await fn();
  for (let i = 0; i < samples; i++) {
    const started = performance.now();
    await fn();
    values.push(performance.now() - started);
  }
  return summarize(values);
};

const db = await isolatedTestDatabase();
try {
  const options = syntheticOptions();
  const fixture = await syntheticPaidFixture(db.pool, options);
  const fulfillmentQueries = [];
  const fulfillment = new FulfillmentReadRepository({
    query: (...args) => {
      fulfillmentQueries.push(performance.now());
      return db.pool.query(...args);
    },
  });
  const fulfillmentLatency = await measure(async () => {
    fulfillmentQueries.length = 0;
    const result = await fulfillment.list({ page: 1, limit: 15, search: 'TEST approved' });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]?.orderId, fixture.orderId);
    assert.equal(fulfillmentQueries.length, 1);
  });

  const paymentQueries = [];
  const paymentPool = fixture.payment.pool;
  fixture.payment.pool = {
    query: (...args) => {
      paymentQueries.push(performance.now());
      return paymentPool.query(...args);
    },
  };
  const paymentLatency = await measure(async () => {
    paymentQueries.length = 0;
    const result = await fixture.payment.list({ search: fixture.view.publicCode });
    assert.equal(result.total, 1);
    assert.equal(paymentQueries.length, 1);
  });

  const customerId = randomUUID();
  await db.pool.query('INSERT INTO customers(id,telegram_user_id) VALUES($1,$2)', [
    customerId,
    `website-benchmark-${customerId}`,
  ]);
  const adminQueries = [];
  const admin = new AdminReadRepository({
    query: (...args) => {
      adminQueries.push(performance.now());
      return db.pool.query(...args);
    },
  });
  const customersLatency = await measure(async () => {
    adminQueries.length = 0;
    const result = await admin.listCustomers({ page: 1, limit: 25 });
    assert.equal(result.total, 2);
    assert.equal(adminQueries.length, 1);
  });

  const report = {
    generatedAt: new Date().toISOString(),
    environment: {
      database: 'isolated local PostgreSQL schema',
      transport: 'direct repository call',
      auth: 'not exercised',
      browser: 'not exercised',
      sampleCount: samples,
    },
    actions: {
      fulfillmentSearch: { ...fulfillmentLatency, queriesPerAction: 1 },
      paymentSearch: { ...paymentLatency, queriesPerAction: 1 },
      customerList: { ...customersLatency, queriesPerAction: 1 },
    },
  };
  await writeFile(
    'docs/performance/evidence/website-local.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(JSON.stringify(report));
} finally {
  await db.close();
}
