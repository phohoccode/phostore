import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadEnvFile } from '@sumistore/config';
import { createLocalPool, enqueueJob } from '@sumistore/database';
import { createWorkerRunner } from './runner.js';

test('purchase handlers are blocked in P01', () =>
  assert.throws(
    () =>
      createWorkerRunner({
        pool: {} as never,
        workerId: 'test',
        handlers: { PURCHASE: async () => {} },
      }),
    /P01_LIVE_PURCHASE_DISABLED/,
  ));
loadEnvFile();
const hasDb = Boolean(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
test(
  'runner claims synthetic delivery and shuts down with no purchase handler',
  { skip: !hasDb },
  async () => {
    const pool = createLocalPool();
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
      await pool.query('DELETE FROM worker_jobs WHERE dedupe_key=$1', [key]);
      await pool.end();
    }
  },
);
