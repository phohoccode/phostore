import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from './testing.js';
import { createRuntimePool, localDatabaseUrl } from './pool.js';
import { Query } from 'pg';
import {
  createPerformanceTrace,
  performanceSummary,
  runWithPerformanceTrace,
} from '@sumistore/config';

test('runtime pool records acquire/query timing only inside an active trace', async () => {
  const db = await isolatedTestDatabase();
  try {
    const trace = createPerformanceTrace('db-trace-test');
    await runWithPerformanceTrace(trace, async () => {
      await db.pool.query('SELECT 1');
      const client = await db.pool.connect();
      try {
        await client.query('SELECT 2');
      } finally {
        client.release();
      }
    });
    const summary = performanceSummary(trace);
    assert.equal(summary.dbAcquireCount, 2);
    assert.equal(summary.dbQueryCount, 2);
    assert.equal(summary.dbQueryFailed, 0);
    assert.equal(summary.dbQueryRows, 2);
    assert.ok(summary.dbQueryEstimatedBytes! > 0);
    assert.ok(summary.dbAcquireTotalMs! >= 0);
    assert.ok(summary.dbQueryTotalMs! >= 0);
  } finally {
    await db.close();
  }
});

test('callback queries preserve context, errors and reused-client counts', async () => {
  const db = await isolatedTestDatabase();
  const trace = createPerformanceTrace('db-callback-test');
  try {
    await runWithPerformanceTrace(
      trace,
      () =>
        new Promise<void>((resolve, reject) => {
          db.pool.connect((error, client, release) => {
            if (error || !client) return reject(error ?? new Error('CLIENT_MISSING'));
            client.query('SELECT 1 AS n', (queryError, result) => {
              if (queryError) {
                release();
                return reject(queryError);
              }
              assert.equal(result.rows[0].n, 1);
              (
                client.query as unknown as (config: {
                  text: string;
                  callback: (error: Error & { code?: string }) => void;
                }) => void
              )({
                text: 'SELECT 1/0',
                callback: (failure: Error & { code?: string }) => {
                  assert.equal(failure.code, '22012');
                  release();
                  resolve();
                },
              });
            });
          });
        }),
    );
    await runWithPerformanceTrace(trace, () => db.pool.query('SELECT 3'));
    const summary = performanceSummary(trace);
    assert.equal(summary.dbAcquireCount, 2);
    assert.equal(summary.dbQueryCount, 3);
    assert.equal(summary.dbQueryFailed, 1);
    // Event-driven streaming queries keep their native lifecycle and are excluded.
    await runWithPerformanceTrace(trace, async () => {
      const client = await db.pool.connect();
      try {
        await new Promise<void>((resolve, reject) => {
          const query = client.query(new Query('SELECT 4'));
          query.on('error', reject);
          query.on('end', () => resolve());
        });
      } finally {
        client.release();
      }
    });
    assert.equal(performanceSummary(trace).dbQueryCount, 3);
  } finally {
    await db.close();
  }
});

test('concurrent traces separate pool wait, acquire timeout and statement failure', async () => {
  const db = await isolatedTestDatabase();
  const pool = createRuntimePool(
    { APP_ENV: 'test', DATABASE_URL: localDatabaseUrl() },
    {
      max: 1,
      connectionTimeoutMillis: 150,
      statement_timeout: 50,
    },
  );
  const held = await pool.connect();
  let released = false;
  const waiting = createPerformanceTrace('db-waiting-test');
  const failing = createPerformanceTrace('db-failure-test');
  try {
    const blocked = runWithPerformanceTrace(waiting, () => pool.query('SELECT 1'));
    await new Promise((resolve) => setTimeout(resolve, 35));
    held.release();
    released = true;
    await blocked;
    assert.ok(performanceSummary(waiting).dbAcquireTotalMs! >= 25);
    assert.equal(performanceSummary(waiting).dbQueryCount, 1);
    await runWithPerformanceTrace(failing, () =>
      assert.rejects(pool.query('SELECT pg_sleep(1)'), { code: '57014' }),
    );
    assert.equal(performanceSummary(failing).dbQueryFailed, 1);
    assert.equal(performanceSummary(waiting).dbQueryFailed, 0);
    const blocker = await pool.connect();
    try {
      await runWithPerformanceTrace(failing, () => assert.rejects(pool.connect(), /timeout/));
    } finally {
      blocker.release();
    }
    assert.equal(performanceSummary(failing).dbAcquireCount, 2);
    assert.equal(performanceSummary(failing).dbAcquireFailed, 1);
    // A failed acquire/query does not leak the sole pool slot.
    assert.equal((await pool.query('SELECT 5 AS n')).rows[0].n, 5);
  } finally {
    if (!released) held.release();
    await pool.end();
    await db.close();
  }
});

test('service summaries include untraced pool/callback reads and errors without logging data or SQL', async () => {
  const db = await isolatedTestDatabase();
  const pool = createRuntimePool(
    { APP_ENV: 'test', DATABASE_URL: localDatabaseUrl() },
    { options: `-c search_path=${db.schema},public` },
    'worker',
  );
  const messages: string[] = [];
  const previous = console.info;
  console.info = (message: string) => {
    messages.push(message);
  };
  try {
    await pool.query('SELECT $1::text AS payload', ['PRIVATE_DELIVERY_OR_TOKEN']);
    await assert.rejects(pool.query('SELECT 1/0'), { code: '22012' });
    await new Promise<void>((resolve, reject) => {
      pool.query('SELECT 2 AS n', (error) => (error ? reject(error) : resolve()));
    });
    await pool.end();
    const summary = JSON.parse(messages[0]!);
    assert.equal(summary.service, 'worker');
    assert.equal(summary.event, 'database.summary');
    assert.equal(
      summary.operations.reduce(
        (sum: number, op: { executions: number }) => sum + op.executions,
        0,
      ),
      3,
    );
    assert.equal(
      summary.operations.reduce((sum: number, op: { errors: number }) => sum + op.errors, 0),
      1,
    );
    assert.equal(
      summary.operations.reduce(
        (sum: number, op: { returnedRows: number }) => sum + op.returnedRows,
        0,
      ),
      2,
    );
    assert.equal(summary.acquisition.count, 3);
    assert.doesNotMatch(messages.join(''), /PRIVATE|SELECT|payload|search_path/);
  } finally {
    console.info = previous;
    if (!pool.ended) await pool.end();
    await db.close();
  }
});
