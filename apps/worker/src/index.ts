import { randomUUID } from 'node:crypto';
import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createLocalPool } from '@sumistore/database';
import { createWorkerRunner } from './runner.js';

loadEnvFile();
const env = parseEnv();
const localDatabaseConfigured = Boolean(
  process.env.TEST_DATABASE_URL || process.env.LOCAL_DATABASE_URL,
);
if (!localDatabaseConfigured) {
  console.log(
    JSON.stringify({
      service: 'worker',
      status: 'idle',
      mode: 'foundation-only',
      purchaseEnabled: false,
      reason: 'local_database_not_configured',
    }),
  );
  process.exit(0);
}
const pool = createLocalPool();
const runner = createWorkerRunner({
  pool,
  workerId: randomUUID(),
  handlers: {},
  leaseSeconds: env.WORKER_LEASE_SECONDS,
  heartbeatSeconds: env.WORKER_HEARTBEAT_SECONDS,
});
console.log(
  JSON.stringify({
    service: 'worker',
    status: 'ready',
    mode: 'queue-foundation',
    purchaseEnabled: false,
    handlers: 0,
  }),
);
if (process.argv.includes('--once')) {
  await runner.tick();
  await pool.end();
} else {
  process.once('SIGINT', () => {
    void runner.stop();
  });
  process.once('SIGTERM', () => {
    void runner.stop();
  });
  try {
    await runner.start();
  } finally {
    await pool.end();
  }
}
