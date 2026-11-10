// Local isolated PostgreSQL only. Measure approval-index size/build/write cost;
// do not treat a small warm fixture as a production migration duration estimate.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '../../packages/database/dist/index.js';

const db = await isolatedTestDatabase();
const indexName = 'audit_logs_store_product_approval_idx';
const query = `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
  SELECT 'STORE_PRODUCT_UPDATED','store_product',gen_random_uuid(),'{"fields":["title","description"]}'::jsonb
  FROM generate_series(1,100)`;
const summary = (values) => {
  values.sort((a, b) => a - b);
  return {
    samples: values.length,
    p50Ms: values[Math.ceil(values.length * 0.5) - 1],
    p95Ms: values[Math.ceil(values.length * 0.95) - 1],
  };
};
try {
  await db.pool.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    SELECT 'FIXTURE_NOISE','fixture',gen_random_uuid(),'{}'::jsonb FROM generate_series(1,10000)`);
  await db.pool.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    SELECT 'STORE_PRODUCT_UPDATED','store_product',gen_random_uuid(),'{"fields":["title","description"]}'::jsonb FROM generate_series(1,527)`);
  await db.pool.query('ANALYZE audit_logs');
  const client = await db.pool.connect();
  async function measureWrites() {
    const durations = [];
    for (let i = 0; i < 31; i++) {
      await client.query('BEGIN');
      try {
        const started = performance.now();
        const result = await client.query(query);
        assert.equal(result.rowCount, 100);
        if (i) durations.push(performance.now() - started);
      } finally {
        await client.query('ROLLBACK');
      }
    }
    return summary(durations);
  }
  let withoutIndex, withIndex;
  try {
    await client.query(`DROP INDEX ${indexName}`);
    withoutIndex = await measureWrites();
    // Rollback leaves dead tuples physically present. Vacuum between scenarios
    // so the index build does not include those rolled-back insert attempts.
    await client.query('VACUUM ANALYZE audit_logs');
    const buildStarted = performance.now();
    await client.query(
      `CREATE INDEX ${indexName} ON audit_logs(aggregate_id) WHERE action='STORE_PRODUCT_UPDATED'`,
    );
    const buildMs = performance.now() - buildStarted;
    const bytes = Number(
      (await client.query('SELECT pg_relation_size($1::regclass) AS bytes', [indexName])).rows[0]
        .bytes,
    );
    withIndex = await measureWrites();
    const report = {
      at: new Date().toISOString(),
      environment: 'Windows Node 22, real local Docker PostgreSQL isolated schema',
      dataset: { auditRows: 10527, qualifyingRows: 527 },
      writeBatchRows: 100,
      measuredStatement: 'one set-based INSERT, BEGIN/ROLLBACK excluded from timing',
      withoutIndex,
      withIndex,
      buildMs,
      indexBytesBeforeWriteSamples: bytes,
      safety: 'Local isolated schema; all measured inserts rolled back; no production connection',
      limitation:
        'Warm sequential local samples, not concurrent index build or production write/migration estimate. Scenario order and cache/timer noise can affect small differences.',
    };
    await writeFile(
      'docs/performance/evidence/approval-index-cost.json',
      JSON.stringify(report, null, 2) + '\n',
    );
    console.log(JSON.stringify(report));
  } finally {
    client.release();
  }
} finally {
  await db.close();
}
