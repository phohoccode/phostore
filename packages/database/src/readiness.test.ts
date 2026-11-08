import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from './testing.js';
import { createDatabaseReadiness } from './readiness.js';

test('readiness validates exact manifest, P17 guards, bounded DB timeout and recovery in isolated schema', async () => {
  const db = await isolatedTestDatabase();
  const ready = createDatabaseReadiness(db.pool, { cacheMs: 0, timeoutMs: 150 });
  try {
    await ready();
    await db.pool.query(
      "UPDATE schema_migrations SET version='missing0027' WHERE version='0027_p17_refund_guards.sql'",
    );
    await assert.rejects(ready(), /DB_SCHEMA_NOT_READY/);
    await db.pool.query(
      "UPDATE schema_migrations SET version='0027_p17_refund_guards.sql' WHERE version='missing0027'",
    );
    await db.pool.query(
      "UPDATE schema_migrations SET checksum='bad' WHERE version='0026_p17_order_resolution.sql'",
    );
    await assert.rejects(ready(), /DB_SCHEMA_NOT_READY/);
    await db.pool.query(
      "UPDATE schema_migrations SET checksum='1892268ea5909f0d712d9baa596ad4eb3eff8cc2e335b8f80e19ab5f53f606a0' WHERE version='0026_p17_order_resolution.sql'",
    );
    await ready();
    await db.pool.query('ALTER TABLE refund_requests DISABLE TRIGGER refund_requests_guard');
    await assert.rejects(ready(), /DB_SCHEMA_NOT_READY/);
    await db.pool.query('ALTER TABLE refund_requests ENABLE TRIGGER refund_requests_guard');
    const blocker = await db.pool.connect();
    try {
      await blocker.query('BEGIN');
      await blocker.query('LOCK TABLE schema_migrations IN ACCESS EXCLUSIVE MODE');
      const at = Date.now();
      await assert.rejects(ready(), /DB_SCHEMA_NOT_READY/);
      assert.ok(Date.now() - at < 1500);
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
    }
    await ready();
  } finally {
    await db.close();
  }
});
