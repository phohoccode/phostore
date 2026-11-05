import { loadEnvFile, parseEnv } from '@sumistore/config';
import { CustomerRepository } from '@sumistore/customer';
import { createRuntimePool, describeDatabase } from '@sumistore/database';
import { defaultContent, runBot } from './bot.js';
import { UserRateLimit } from './reliability.js';
import { pollingLock } from './polling-lock.js';
import { PaymentEngine } from '@sumistore/payments';
import { SyntheticQrProvider } from '@sumistore/payos';

loadEnvFile();
let pool: ReturnType<typeof createRuntimePool> | undefined;
try {
  const env = parseEnv();
  const customerOptions = {
    callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
    maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
    pageSize: env.BOT_CATALOG_PAGE_SIZE,
    lowStockThreshold: env.BOT_LOW_STOCK_THRESHOLD,
    minMarginBps: env.MIN_GROSS_MARGIN_BPS,
    costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
  };
  if (env.BOT_POLLING_ENABLED) {
    if (!env.DATABASE_URL) throw new Error('DB_CONFIG_INVALID');
    const target = describeDatabase(env.DATABASE_URL, env.APP_ENV);
    pool = createRuntimePool(process.env, {
      connectionTimeoutMillis: 3000,
      query_timeout: 5000,
      statement_timeout: 5000,
    });
    pool.on('error', () => {
      console.error(JSON.stringify({ service: 'bot', status: 'database_unavailable' }));
      // A lost lock connection must stop this consumer before another acquires it.
      process.exit(1);
    });
    await pool.query('SELECT 1');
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
      }),
    );
  }
  await runBot({
    token: env.TELEGRAM_BOT_TOKEN ?? '',
    pollingEnabled: env.BOT_POLLING_ENABLED,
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
            lowStockThreshold: env.BOT_LOW_STOCK_THRESHOLD,
            minMarginBps: env.MIN_GROSS_MARGIN_BPS,
            costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
          }),
          acquirePolling: () => pollingLock(pool!, env.TELEGRAM_BOT_TOKEN ?? ''),
          ...(env.PAYMENT_RUNTIME_MODE === 'test'
            ? {
                payments: new PaymentEngine(pool, new SyntheticQrProvider(), {
                  enabled: true,
                  testMode: true,
                  botTestMode: env.BOT_TEST_MODE,
                  testUserIds: env.BOT_TEST_USER_IDS.split(','),
                  mode: 'TEST',
                  channel: 'TELEGRAM_QR',
                  customer: customerOptions,
                  ttlSeconds: env.PAYMENT_LINK_TTL_SECONDS,
                }),
              }
            : {}),
        }
      : {}),
    content: {
      name: env.STORE_DISPLAY_NAME,
      support: env.STORE_SUPPORT_TEXT,
      terms: env.STORE_TERMS_TEXT ?? defaultContent.terms,
    },
    rateLimit: new UserRateLimit(env.BOT_RATE_LIMIT_PER_MINUTE),
  });
} catch {
  console.error(
    JSON.stringify({
      service: 'bot',
      status: 'startup_failed',
      reason:
        'Check local DB, test allowlist, callback secret, polling mode and credentials locally',
    }),
  );
  process.exitCode = 1;
} finally {
  await pool?.end();
}
