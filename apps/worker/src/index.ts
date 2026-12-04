import { randomUUID } from 'node:crypto';
import { loadEnvFile, parseEnv } from '@sumistore/config';
import {
  createRuntimePool,
  describeDatabase,
  writeRuntimeHealth,
  CustomerIdentityRepository,
  readRuntimeSettings,
  createWorkerJobNotificationRelay,
  createWorkerJobSubscriber,
} from '@sumistore/database';
import { createWorkerRunner } from './runner.js';
import { createCatalogRuntime } from '@sumistore/catalog';
import { catalogJobHandler, createCatalogScheduler } from './catalog-scheduler.js';
import { createFulfillmentRuntime } from './fulfillment-runtime.js';
import { createWorkerObservability } from './observability.js';

loadEnvFile();
await writeRuntimeHealth({
  service: 'worker',
  ready: false,
  status: 'NOT_READY',
  capabilities: {
    purchase: 'DISABLED',
    delivery: 'DISABLED',
    recovery: 'DISABLED',
    catalog: 'DISABLED',
  },
});
let pool: ReturnType<typeof createRuntimePool> | undefined;
let catalogRuntime: ReturnType<typeof createCatalogRuntime> | undefined;
let catalogScheduler: ReturnType<typeof createCatalogScheduler> | undefined;
let observability: ReturnType<typeof createWorkerObservability> | undefined;
let queueRelay: ReturnType<typeof createWorkerJobNotificationRelay> | undefined;
let queueSubscriber: ReturnType<typeof createWorkerJobSubscriber> | undefined;
try {
  const env = parseEnv();
  if (!env.DATABASE_URL) throw new Error('DB_CONFIG_INVALID');
  const target = describeDatabase(env.DATABASE_URL, env.APP_ENV);
  const startupDefaults = {
    paymentEnabled: env.PAYMENT_RUNTIME_MODE !== 'disabled',
    purchaseEnabled: env.PURCHASE_RUNTIME_MODE !== 'disabled',
    botPollingEnabled: env.BOT_POLLING_ENABLED,
  };
  let startupSettings = startupDefaults;
  const bootstrapPool = createRuntimePool(process.env, {
    connectionTimeoutMillis: 3000,
    query_timeout: 5000,
    statement_timeout: 5000,
  });
  try {
    startupSettings = await readRuntimeSettings(bootstrapPool, startupDefaults);
  } catch {
    startupSettings = startupDefaults;
  } finally {
    await bootstrapPool.end();
  }
  const runtimeInput: NodeJS.ProcessEnv = {
    ...process.env,
    PAYMENT_RUNTIME_MODE: startupSettings.paymentEnabled ? env.PAYMENT_RUNTIME_MODE : 'disabled',
    PURCHASE_RUNTIME_MODE: startupSettings.purchaseEnabled ? env.PURCHASE_RUNTIME_MODE : 'disabled',
    CANBOSO_PURCHASE_ENABLED:
      startupSettings.purchaseEnabled && env.CANBOSO_PURCHASE_ENABLED ? 'true' : 'false',
    NGHIENAI_PURCHASE_ENABLED:
      startupSettings.purchaseEnabled && env.NGHIENAI_PURCHASE_ENABLED ? 'true' : 'false',
  };
  if (
    runtimeInput.PURCHASE_RUNTIME_MODE === 'live' &&
    (!env.SUMISTORE_PARTNER_API_KEY ||
      !env.TELEGRAM_BOT_TOKEN ||
      (!env.FULFILLMENT_ENCRYPTION_KEY_BASE64 && !env.FULFILLMENT_KEYRING_FILE))
  )
    throw new Error('FULFILLMENT_LIVE_CONFIG_INVALID');
  catalogRuntime = createCatalogRuntime(runtimeInput, { durable: true, service: 'worker' });
  pool = catalogRuntime.pool;
  pool.on('error', () =>
    console.error(JSON.stringify({ service: 'worker', code: 'DB_UNAVAILABLE' })),
  );
  await pool.query('SELECT 1');
  const purchaseRuntimeMode = runtimeInput.PURCHASE_RUNTIME_MODE as 'disabled' | 'test' | 'live';
  const live = purchaseRuntimeMode === 'live';
  const fulfillment = await createFulfillmentRuntime(
    pool,
    {
      ...env,
      PURCHASE_RUNTIME_MODE: purchaseRuntimeMode,
      CANBOSO_PURCHASE_ENABLED: startupSettings.purchaseEnabled && env.CANBOSO_PURCHASE_ENABLED,
      NGHIENAI_PURCHASE_ENABLED: startupSettings.purchaseEnabled && env.NGHIENAI_PURCHASE_ENABLED,
    },
    catalogRuntime.supplierClient,
  );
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
  const capabilities = {
    purchase: fulfillment ? ('READY' as const) : ('DISABLED' as const),
    delivery: fulfillment ? ('READY' as const) : ('DISABLED' as const),
    recovery: fulfillment ? ('READY' as const) : ('DISABLED' as const),
    catalog: catalogRuntime.sync ? ('READY' as const) : ('DISABLED' as const),
  };
  observability = createWorkerObservability({
    pool,
    capabilities,
    heartbeatSeconds: env.WORKER_HEARTBEAT_SECONDS,
    leaseSeconds: env.WORKER_LEASE_SECONDS,
    ...(fulfillment ? { renew: fulfillment.heartbeat } : {}),
  });
  await observability.start();
  const customerAuth = new CustomerIdentityRepository(pool);
  let nextAuthCleanupAt = 0;
  const runner = createWorkerRunner({
    pool,
    workerId: randomUUID(),
    handlers,
    leaseSeconds: env.WORKER_LEASE_SECONDS,
    heartbeatSeconds: env.WORKER_HEARTBEAT_SECONDS,
    pollMaxMs: env.WORKER_POLL_MAX_MS,
    adaptivePolling: env.WORKER_ADAPTIVE_POLLING_ENABLED,
    recoveryIntervalMs: env.WORKER_RECOVERY_INTERVAL_SECONDS * 1000,
    maintenanceIntervalMs: env.WORKER_MAINTENANCE_INTERVAL_SECONDS * 1000,
    onProgress: observability.progress,
    onMetrics: (metrics) =>
      console.info(JSON.stringify({ service: 'worker', event: 'queue.poll_metrics', ...metrics })),
    liveFulfillmentOnly: live,
    maintenance: async () => {
      await fulfillment?.beforeTick();
      if (Date.now() < nextAuthCleanupAt) return;
      nextAuthCleanupAt = Date.now() + 600_000;
      try {
        await customerAuth.cleanupExpiredAuthData();
      } catch {
        console.error(JSON.stringify({ service: 'worker', code: 'CUSTOMER_AUTH_CLEANUP_FAILED' }));
      }
    },
  });
  queueRelay = createWorkerJobNotificationRelay({
    pool,
    ...(env.REDIS_URL ? { redisUrl: env.REDIS_URL } : {}),
    enabled: env.WORKER_QUEUE_NOTIFICATIONS_ENABLED,
    service: 'worker',
    logger: {
      info: (fields) => console.info(JSON.stringify(fields)),
      warn: (fields) => console.warn(JSON.stringify(fields)),
    },
  });
  await queueRelay.start();
  queueSubscriber = createWorkerJobSubscriber({
    ...(env.REDIS_URL ? { redisUrl: env.REDIS_URL } : {}),
    enabled: env.WORKER_QUEUE_NOTIFICATIONS_ENABLED,
    service: 'worker',
    onWake: () => runner.wake(),
    logger: {
      info: (fields) => console.info(JSON.stringify(fields)),
      warn: (fields) => console.warn(JSON.stringify(fields)),
    },
  });
  await queueSubscriber.start();
  catalogScheduler = createCatalogScheduler({
    pool,
    sync: catalogRuntime.sync,
    repository: catalogRuntime.repository,
    canbosoRead: catalogRuntime.canbosoRead,
    vuaviaRead: catalogRuntime.vuaviaRead,
    nghienaiRead: catalogRuntime.nghienaiRead,
    lehaiRead: catalogRuntime.lehaiRead,
    balanceSync: catalogRuntime.balanceSync,
    intervalSeconds: env.CATALOG_SYNC_INTERVAL_SECONDS,
  });
  console.log(
    JSON.stringify({
      service: 'worker',
      status: Object.values(capabilities).every((v) => v === 'DISABLED') ? 'disabled' : 'ready',
      capabilities,
      mode: 'queue-foundation',
      appEnv: env.APP_ENV,
      db: {
        kind: target.kind,
        host: target.host,
        database: target.database,
        sslMode: target.sslMode,
      },
      purchaseEnabled: Boolean(fulfillment),
      recoveryNotificationConsumerEnabled: Boolean(fulfillment?.recoveryNotifications),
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
          'FULFILLMENT_KEY_VALIDATION_FAILED',
          'FULFILLMENT_TEST_HARNESS_REQUIRED',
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
  await observability?.stop();
  await queueSubscriber?.stop();
  await queueRelay?.stop();
  await catalogScheduler?.stop();
  await catalogRuntime?.close();
  if (!catalogRuntime) await pool?.end();
}
