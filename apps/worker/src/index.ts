import { randomUUID } from 'node:crypto';
import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createRuntimePool, describeDatabase } from '@sumistore/database';
import { createWorkerRunner } from './runner.js';

loadEnvFile();
let pool: ReturnType<typeof createRuntimePool> | undefined;
try {
  const env = parseEnv();
  if (!env.DATABASE_URL) throw new Error('DB_CONFIG_INVALID');
  const target = describeDatabase(env.DATABASE_URL, env.APP_ENV);
  const runtimePool = createRuntimePool(process.env);
  pool = runtimePool;
  await runtimePool.query('SELECT 1');
  const runner = createWorkerRunner({
    pool: runtimePool,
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
      appEnv: env.APP_ENV,
      db: {
        kind: target.kind,
        host: target.host,
        database: target.database,
        sslMode: target.sslMode,
      },
      purchaseEnabled: false,
      handlers: 0,
    }),
  );
  if (process.argv.includes('--once')) {
    await runner.tick();
  } else {
    process.once('SIGINT', () => {
      void runner.stop();
    });
    process.once('SIGTERM', () => {
      void runner.stop();
    });
    await runner.start();
  }
} catch {
  console.error(
    JSON.stringify({
      service: 'worker',
      status: 'startup_failed',
      reason: 'DB_CONFIG_INVALID_OR_UNAVAILABLE',
    }),
  );
  process.exitCode = 1;
} finally {
  await pool?.end();
}
