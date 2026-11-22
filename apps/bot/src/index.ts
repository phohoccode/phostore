import { loadEnvFile, parseEnv } from '@sumistore/config';
import {
  CustomerRepository,
  CustomerOrderAccess,
  customerFrontendOrigin,
  BotContentStore,
  BotContentCache,
} from '@sumistore/customer';
import {
  createRuntimePool,
  describeDatabase,
  createDatabaseReadiness,
  writeRuntimeHealth,
  CustomerIdentityRepository,
  readBooleanRuntimeSetting,
  readRuntimeSettings,
  withAdvisoryLock,
  createWorkerJobNotificationRelay,
} from '@sumistore/database';
import { defaultContent, runBot } from './bot.js';
import { UserRateLimit } from './reliability.js';
import { pollingLock } from './polling-lock.js';
import { customerTelegramLinkConfirmer } from './customer-link.js';
import { createPaymentRuntime } from '@sumistore/payments';

loadEnvFile();
await writeRuntimeHealth({
  service: 'bot',
  ready: false,
  status: 'NOT_READY',
  capabilities: { polling: 'DISABLED' },
});
let pool: ReturnType<typeof createRuntimePool> | undefined;
let queueRelay: ReturnType<typeof createWorkerJobNotificationRelay> | undefined;
try {
  const env = parseEnv();
  const startupDefaults = {
    paymentEnabled: env.PAYMENT_RUNTIME_MODE !== 'disabled',
    purchaseEnabled: env.PURCHASE_RUNTIME_MODE !== 'disabled',
    botPollingEnabled: env.BOT_POLLING_ENABLED,
  };
  let startupSettings = startupDefaults;
  if (env.DATABASE_URL) {
    const probe = createRuntimePool(
      process.env,
      {
        connectionTimeoutMillis: 3000,
        query_timeout: 5000,
        statement_timeout: 5000,
      },
      'bot',
    );
    try {
      startupSettings = await readRuntimeSettings(probe, startupDefaults);
    } catch {
      startupSettings = startupDefaults;
    } finally {
      await probe.end();
    }
  }
  const pollingEnabled = startupSettings.botPollingEnabled;
  const paymentRuntimeMode = startupSettings.paymentEnabled ? env.PAYMENT_RUNTIME_MODE : 'disabled';
  const customerOptions = {
    callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
    maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
    pageSize: env.BOT_CATALOG_PAGE_SIZE,
    quantityMax: 100,
    lowStockThreshold: env.BOT_LOW_STOCK_THRESHOLD,
    minMarginBps: env.MIN_GROSS_MARGIN_BPS,
    costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
  };
  // The env flag is the deployment capability gate. A DB-disabled switch
  // keeps this process alive in a paused state so Admin can re-enable polling
  // without requiring a restart.
  if (env.BOT_POLLING_ENABLED) {
    if (!env.DATABASE_URL) throw new Error('DB_CONFIG_INVALID');
    const target = describeDatabase(env.DATABASE_URL, env.APP_ENV);
    pool = createRuntimePool(
      process.env,
      {
        connectionTimeoutMillis: 3000,
        query_timeout: 5000,
        statement_timeout: 5000,
      },
      'bot',
    );
    pool.on('error', () => {
      console.error(JSON.stringify({ service: 'bot', status: 'database_unavailable' }));
      // A lost lock connection must stop this consumer before another acquires it.
      process.exit(1);
    });
    await pool.query('SELECT 1');
    queueRelay = createWorkerJobNotificationRelay({
      pool,
      ...(env.REDIS_URL ? { redisUrl: env.REDIS_URL } : {}),
      enabled: env.WORKER_QUEUE_NOTIFICATIONS_ENABLED,
      service: 'bot',
      logger: {
        info: (fields) => console.info(JSON.stringify(fields)),
        warn: (fields) => console.warn(JSON.stringify(fields)),
      },
    });
    await queueRelay.start();
    const schema = (
      await pool.query("SELECT to_regclass('bot_quantity_drafts') IS NOT NULL AS ready")
    ).rows[0]?.ready;
    if (!schema) throw new Error('DB_SCHEMA_OUTDATED');
    console.log(
      JSON.stringify({
        service: 'bot',
        status: 'database_ready',
        appEnv: env.APP_ENV,
        db: {
          kind: target.kind,
          host: target.host,
          database: target.database,
          sslMode: target.sslMode,
        },
        catalogVisibility: {
          maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
          minMarginBps: env.MIN_GROSS_MARGIN_BPS,
          costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
          pageSize: env.BOT_CATALOG_PAGE_SIZE,
          lowStockThreshold: env.BOT_LOW_STOCK_THRESHOLD,
        },
      }),
    );
  }
  const copyDefaults = {
    'store.name': env.STORE_DISPLAY_NAME,
    'support.instructions': env.STORE_SUPPORT_TEXT || defaultContent.support,
    'terms.body': env.STORE_TERMS_TEXT ?? defaultContent.terms,
  };
  const copyCache = pool
    ? new BotContentCache(new BotContentStore(pool, copyDefaults), copyDefaults)
    : undefined;
  const checkReady = pool
    ? createDatabaseReadiness(pool, {
        role: 'bot',
        onMetrics: (metrics) =>
          console.info(JSON.stringify({ service: 'bot', event: 'readiness.metrics', ...metrics })),
      })
    : undefined;
  await runBot({
    ...(pool
      ? {
          pollingHealth: async (ready: boolean) => {
            if (ready) await checkReady?.();
            await writeRuntimeHealth({
              service: 'bot',
              ready,
              status: ready ? 'READY' : 'NOT_READY',
              capabilities: { polling: ready ? 'READY' : 'DISABLED' },
            });
          },
        }
      : {}),
    ...(copyCache ? { loadContent: () => copyCache.get() } : {}),
    token: env.TELEGRAM_BOT_TOKEN ?? '',
    pollingEnabled,
    ...(pool
      ? {
          pollingEnabledCheck: () =>
            readBooleanRuntimeSetting(pool!, 'bot_polling_enabled', env.BOT_POLLING_ENABLED),
        }
      : {}),
    updateMode: env.TELEGRAM_UPDATE_MODE,
    ...(env.TELEGRAM_WEBHOOK_URL ? { webhookUrl: env.TELEGRAM_WEBHOOK_URL } : {}),
    testMode: env.BOT_TEST_MODE,
    testUserIds: env.BOT_TEST_USER_IDS.split(',').filter(Boolean),
    ...(pool
      ? {
          repository: new CustomerRepository(pool, {
            callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
            maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
            pageSize: env.BOT_CATALOG_PAGE_SIZE,
            quantityMax: 100,
            lowStockThreshold: env.BOT_LOW_STOCK_THRESHOLD,
            minMarginBps: env.MIN_GROSS_MARGIN_BPS,
            costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
          }),
          confirmCustomerTelegramLink: customerTelegramLinkConfirmer(
            new CustomerIdentityRepository(pool),
          ),
          acquirePolling: () => pollingLock(pool!, env.TELEGRAM_BOT_TOKEN ?? ''),
          ...(env.CUSTOMER_WEB_BASE_URL ||
          (env.NODE_ENV !== 'production' && env.APP_ENV !== 'production')
            ? {
                orderLinks: (owner: string, codes: string[]) =>
                  new CustomerOrderAccess(
                    pool!,
                    customerFrontendOrigin(env.CUSTOMER_WEB_BASE_URL),
                  ).issueLinks(owner, codes),
              }
            : {}),
          payments: (() => {
            const paymentRuntime = createPaymentRuntime(
              pool!,
              {
                ...env,
                PAYMENT_RUNTIME_MODE: paymentRuntimeMode,
                PURCHASE_RUNTIME_MODE: startupSettings.purchaseEnabled
                  ? env.PURCHASE_RUNTIME_MODE
                  : 'disabled',
                CANBOSO_PURCHASE_ENABLED:
                  startupSettings.purchaseEnabled && env.CANBOSO_PURCHASE_ENABLED,
              },
              {
                channel: 'TELEGRAM_QR',
                customer: customerOptions,
              },
            );
            if (paymentRuntime.reason)
              console.log(
                JSON.stringify({
                  service: 'bot',
                  paymentStatus: paymentRuntime.reason,
                  ...(paymentRuntime.missing ? { missing: paymentRuntime.missing } : {}),
                }),
              );
            return paymentRuntime.engine;
          })(),
          paymentMaintenanceLock: async (work) =>
            (await withAdvisoryLock(pool!, 'payment-maintenance', work)).acquired,
        }
      : {}),
    content: {
      name: env.STORE_DISPLAY_NAME,
      support: env.STORE_SUPPORT_TEXT || defaultContent.support,
      terms: env.STORE_TERMS_TEXT ?? defaultContent.terms,
    },
    rateLimit: new UserRateLimit(env.BOT_RATE_LIMIT_PER_MINUTE),
  });
} catch (error) {
  const message = error instanceof Error ? error.message : '';
  const errorCode =
    error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
      ? error.code
      : undefined;
  const diagnostic =
    errorCode ||
    (message.startsWith('Invalid configuration:') ? message : undefined) ||
    ([
      'DB_CONFIG_INVALID',
      'DB_SCHEMA_OUTDATED',
      'SELF_SIGNED_CERT_IN_CHAIN',
      'ECONNREFUSED',
      'ETIMEDOUT',
    ].includes(message)
      ? message
      : undefined);
  console.error(
    JSON.stringify({
      service: 'bot',
      status: 'startup_failed',
      reason:
        error instanceof Error && /^TELEGRAM_[A-Z_]+$/.test(error.message)
          ? error.message
          : error instanceof Error && error.message === 'DB_SCHEMA_OUTDATED'
            ? 'DB_SCHEMA_OUTDATED: run pnpm db:where, then pnpm db:migrate before starting the Bot'
            : diagnostic ||
              'Check local DB, test allowlist, callback secret, polling mode and credentials locally',
    }),
  );
  process.exitCode = 1;
} finally {
  await queueRelay?.stop();
  await pool?.end();
}
