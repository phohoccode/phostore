import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnvFile } from '@sumistore/config';
import { isolatedTestDatabase } from './testing.js';
import { WORKER_JOB_POSTGRES_CHANNEL } from './queue-notifications.js';

loadEnvFile();
const hasDb = Boolean(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);

test(
  'worker job notifications are delivered only after transaction commit',
  { skip: !hasDb },
  async () => {
    const db = await isolatedTestDatabase();
    const listener = await db.pool.connect();
    try {
      await listener.query(`LISTEN ${WORKER_JOB_POSTGRES_CHANNEL}`);
      let received = false;
      listener.on('notification', (message) => {
        if (message.channel === WORKER_JOB_POSTGRES_CHANNEL) received = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      received = false;
      const transaction = await db.pool.connect();
      try {
        await transaction.query('BEGIN');
        await transaction.query(
          "INSERT INTO worker_jobs(kind,dedupe_key,payload) VALUES('DELIVERY',$1,'{}'::jsonb)",
          ['notification-test'],
        );
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.equal(received, false);
        await transaction.query('COMMIT');
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(received, true);
      } finally {
        transaction.release();
      }
    } finally {
      await db.pool.query("DELETE FROM worker_jobs WHERE dedupe_key='notification-test'");
      listener.release();
      await db.close();
    }
  },
);
