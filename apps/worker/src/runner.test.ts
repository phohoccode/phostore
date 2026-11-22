import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadEnvFile, currentPerformanceTrace, performanceSummary } from '@sumistore/config';
import { isolatedTestDatabase, enqueueJob } from '@sumistore/database';
import { createWorkerRunner } from './runner.js';

test('runner accepts an explicitly wired purchase handler', () => {
  const runner = createWorkerRunner({
    pool: {} as never,
    workerId: 'test',
    handlers: { PURCHASE: async () => {} },
  });
  assert.equal(typeof runner.tick, 'function');
});

test('disabled runner skips database recovery when no job handler is registered', async () => {
  let beforeTicks = 0;
  const runner = createWorkerRunner({
    pool: {
      connect: async () => {
        throw new Error('disabled runner must not open a database connection');
      },
    } as never,
    workerId: 'disabled-worker',
    handlers: {},
    beforeTick: async () => {
      beforeTicks += 1;
    },
  });

  assert.equal(await runner.tick(), false);
  assert.equal(beforeTicks, 1);
});

test('runner does not invoke lifecycle hooks after shutdown', async () => {
  let beforeTicks = 0;
  const runner = createWorkerRunner({
    pool: {
      connect: async () => {
        throw new Error('shutdown runner must not open a database connection');
      },
    } as never,
    workerId: 'stopped-worker',
    handlers: { DELIVERY: async () => {} },
    beforeTick: async () => {
      beforeTicks += 1;
    },
  });

  await runner.stop();
  assert.equal(await runner.tick(), false);
  assert.equal(beforeTicks, 0);
});

test('notification wake interrupts the fixed fallback wait', async () => {
  let ticks = 0;
  const runner = createWorkerRunner({
    pool: {} as never,
    workerId: 'wake-worker',
    handlers: {},
    pollMaxMs: 5000,
    adaptivePolling: false,
    beforeTick: async () => {
      ticks += 1;
    },
  });
  const running = runner.start();
  await new Promise((resolve) => setTimeout(resolve, 25));
  const beforeWake = ticks;
  runner.wake();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await runner.stop();
  await running;
  assert.ok(ticks > beforeWake);
});
loadEnvFile();
const hasDb = Boolean(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
test(
  'runner claims synthetic delivery and shuts down with no purchase handler',
  { skip: !hasDb },
  async () => {
    const db = await isolatedTestDatabase();
    const pool = db.pool;
    const key = randomUUID();
    let deliveries = 0;
    try {
      const job = await enqueueJob(pool, {
        kind: 'DELIVERY',
        dedupeKey: key,
        payload: { synthetic: true },
      });
      const runner = createWorkerRunner({
        pool,
        workerId: 'synthetic-worker',
        handlers: {
          DELIVERY: async (row) => {
            assert.equal(row.id, job.id);
            const trace = currentPerformanceTrace();
            assert.equal(trace?.correlationId, job.id);
            await pool.query('SELECT 1');
            assert.equal(performanceSummary(trace!).dbQueryCount, 1);
            deliveries++;
          },
        },
        pollMs: 10,
      });
      assert.equal(await runner.tick(), true);
      assert.equal(deliveries, 1);
      const result = await pool.query<{ state: string }>(
        'SELECT state FROM worker_jobs WHERE id=$1',
        [job.id],
      );
      assert.equal(result.rows[0]?.state, 'SUCCEEDED');
      const running = runner.start();
      await new Promise((resolve) => setTimeout(resolve, 40));
      await runner.stop();
      await running;
    } finally {
      await db.close();
    }
  },
);
