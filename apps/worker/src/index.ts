import { randomUUID } from 'node:crypto';
import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createRuntimePool, describeDatabase } from '@sumistore/database';
import { createWorkerRunner } from './runner.js';
import { createCatalogRuntime } from '@sumistore/catalog';
import { catalogJobHandler, createCatalogScheduler } from './catalog-scheduler.js';
import { createFulfillmentRuntime } from './fulfillment-runtime.js';

loadEnvFile();
let pool: ReturnType<typeof createRuntimePool> | undefined;
let catalogRuntime: ReturnType<typeof createCatalogRuntime> | undefined;
let catalogScheduler: ReturnType<typeof createCatalogScheduler> | undefined;
try {
  const env = parseEnv();
  if (!env.DATABASE_URL) throw new Error('DB_CONFIG_INVALID');
  if (
    env.PURCHASE_RUNTIME_MODE === 'live' &&
    (!env.SUMISTORE_PARTNER_API_KEY ||
      !env.TELEGRAM_BOT_TOKEN ||
      !env.FULFILLMENT_ENCRYPTION_KEY_BASE64)
  )
    throw new Error('FULFILLMENT_LIVE_CONFIG_INVALID');
  const target = describeDatabase(env.DATABASE_URL, env.APP_ENV);
  catalogRuntime = createCatalogRuntime(process.env, { durable: true });
  pool = catalogRuntime.pool;
  await pool.query('SELECT 1');
  const live = env.PURCHASE_RUNTIME_MODE === 'live';
  const fulfillment = await createFulfillmentRuntime(pool, env, catalogRuntime.supplierClient);
  const handlers = {
    ...(catalogRuntime.sync
      ? {
          CATALOG_SYNC: catalogJobHandler({
            pool,
            sync: catalogRuntime.sync,
            repository: catalogRuntime.repository,
          }),
        }
      : {}),
    ...fulfillment?.handlers,
  };
  const runner = createWorkerRunner({
    pool,
    workerId: randomUUID(),
    handlers,
    leaseSeconds: env.WORKER_LEASE_SECONDS,
    heartbeatSeconds: env.WORKER_HEARTBEAT_SECONDS,
    liveFulfillmentOnly: live,
    ...(fulfillment
      ? {
          beforeTick: async () => {
            await fulfillment.heartbeat();
            await fulfillment.engine.recover();
          },
        }
      : {}),
  });
  catalogScheduler = createCatalogScheduler({
    pool,
    sync: catalogRuntime.sync,
    repository: catalogRuntime.repository,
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
      purchaseEnabled: Boolean(fulfillment),
      handlers: Object.keys(handlers).length,
      catalogScheduler: catalogRuntime.sync ? 'db-backed' : 'unavailable',
    }),
  );
  if (process.argv.includes('--once')) {
    await catalogScheduler.tick();
    await runner.tick();
  } else {
    process.once('SIGINT', () => {
      void catalogScheduler?.stop();
      void runner.stop();
    });
    process.once('SIGTERM', () => {
      void catalogScheduler?.stop();
      void runner.stop();
    });
    await Promise.all([runner.start(), catalogScheduler.start()]);
  }
} catch (error) {
  console.error(
    JSON.stringify({
      service: 'worker',
      status: 'startup_failed',
      reason:
        error instanceof Error &&
        [
          'FULFILLMENT_LIVE_CONFIG_INVALID',
          'FULFILLMENT_SCHEMA_OUTDATED',
          'FULFILLMENT_PREVIOUS_KEY_REQUIRED',
          'INVALID_ENCRYPTION_KEYRING',
          'TELEGRAM_CONFIG_INVALID',
          'INVALID_WORKER_LIMITS',
        ].includes(error.message)
          ? error.message
          : 'DB_CONFIG_INVALID_OR_UNAVAILABLE',
    }),
  );
  process.exitCode = 1;
} finally {
  await catalogScheduler?.stop();
  await catalogRuntime?.close();
  if (!catalogRuntime) await pool?.end();
}
