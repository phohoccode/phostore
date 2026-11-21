import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '@sumistore/database';
import { parseApiV2Config } from '../dist/common/config/config.js';
import { workerBackoffMs } from '../dist/modules/worker/operational-worker.service.js';

test('V2 worker is fail-closed while V1 owns the queue', () => {
  assert.throws(
    () =>
      parseApiV2Config({
        APP_ENV: 'test',
        API_V2_WORKER_ENABLED: 'true',
        API_V2_WORKER_OWNER: 'V1',
        DATABASE_URL: 'postgresql://reader:secret@127.0.0.1/db',
        API_V2_WORKER_DATABASE_URL: 'postgresql://worker:secret@127.0.0.1/db',
      }),
    /API_V2_CONFIG_INVALID/,
  );
  assert.throws(
    () =>
      parseApiV2Config({
        APP_ENV: 'test',
        API_V2_WORKER_ENABLED: 'true',
        API_V2_WORKER_OWNER: 'V2',
        API_V2_WORKER_LEASE_SECONDS: '5',
        API_V2_WORKER_POLL_INTERVAL_MS: '5000',
        DATABASE_URL: 'postgresql://reader:secret@127.0.0.1/db',
        API_V2_WORKER_DATABASE_URL: 'postgresql://worker:secret@127.0.0.1/db',
      }),
    /API_V2_CONFIG_INVALID/,
  );
  assert.throws(
    () =>
      parseApiV2Config({
        APP_ENV: 'test',
        API_V2_WORKER_ENABLED: 'true',
        API_V2_WORKER_OWNER: 'V2',
        DATABASE_URL: 'postgresql://reader:secret@127.0.0.1/db',
      }),
    /API_V2_CONFIG_INVALID/,
  );
  assert.equal(parseApiV2Config({ APP_ENV: 'test' }).API_V2_WORKER_ENABLED, false);
  assert.equal(workerBackoffMs(1), 1000);
  assert.equal(workerBackoffMs(5), 16000);
  assert.equal(workerBackoffMs(100), 900000);
});

test('worker migration is V2-only and contains lease fencing, retries and dead letters', async () => {
  const sql = await readFile(new URL('../sql/phase10-worker.sql', import.meta.url), 'utf8');
  assert.match(sql, /api_v2_worker_leases/);
  assert.match(sql, /fencing_token uuid/);
  assert.match(sql, /api_v2_worker_jobs/);
  assert.match(sql, /api_v2_worker_dead_letters/);
  assert.match(sql, /api_v2_worker_reconciliation/);
  assert.doesNotMatch(sql, /CREATE\s+TABLE\s+(?:[a-z_]+\.)?worker_jobs\b/i);
});

test('worker migration applies with V1 ownership as the safe default', async (t) => {
  const db = await isolatedTestDatabase();
  t.after(() => db.close());
  await db.pool.query(
    await readFile(new URL('../sql/phase10-worker.sql', import.meta.url), 'utf8'),
  );
  const lease = (
    await db.pool.query('SELECT owner,worker_id FROM api_v2_worker_leases WHERE singleton')
  ).rows[0];
  assert.deepEqual(lease, { owner: 'V1', worker_id: null });
  const tables = (
    await db.pool.query(
      `SELECT count(*)::int AS count FROM pg_class WHERE relname IN
       ('api_v2_worker_leases','api_v2_worker_jobs','api_v2_worker_dead_letters','api_v2_worker_reconciliation')`,
    )
  ).rows[0].count;
  assert.equal(tables, 4);
});
