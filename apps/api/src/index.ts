import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createApi } from './server.js';
import { createCatalogRuntime } from '@sumistore/catalog';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import { PaymentEngine } from '@sumistore/payments';
import { SdkQrTestAdapter, testSdk } from '@sumistore/payos';
import { FulfillmentReadRepository } from '@sumistore/fulfillment';
import { AdminReadRepository } from './admin-read-model.js';

loadEnvFile();
const env = parseEnv();
// Local override wins for development. The API never runs migrations automatically.
const catalog =
  process.env.LOCAL_DATABASE_URL || process.env.TEST_DATABASE_URL
    ? createCatalogRuntime()
    : env.DATABASE_URL
      ? createCatalogRuntime(process.env, env.DATABASE_URL)
      : undefined;
const port = env.API_PORT;
// P04 payment writes are restricted to the explicit loopback DB, even if catalog uses remote DB.
const paymentLocal = Boolean(process.env.LOCAL_DATABASE_URL || process.env.TEST_DATABASE_URL);
if (env.BOT_QR_CHECKOUT_ENABLED && (!paymentLocal || env.API_HOST !== '127.0.0.1'))
  throw new Error('P04_PAYMENTS_REQUIRE_LOOPBACK_TEST_ENVIRONMENT');
const payments =
  catalog && paymentLocal
    ? new PaymentEngine(
        catalog.pool,
        new SdkQrTestAdapter(
          testSdk(async () => {
            throw new Error('P04_NETWORK_DISABLED');
          }),
          { testMode: true, liveEnabled: false },
        ),
        {
          enabled: env.BOT_QR_CHECKOUT_ENABLED,
          testMode: env.PAYMENT_TEST_MODE,
          botTestMode: env.BOT_TEST_MODE,
          testUserIds: env.BOT_TEST_USER_IDS.split(',').filter(Boolean),
          liveEnabled: env.PAYOS_LIVE_ENABLED,
          customer: {
            callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
            maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
            minMarginBps: env.MIN_GROSS_MARGIN_BPS,
            costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
          },
          ttlSeconds: env.PAYMENT_LINK_TTL_SECONDS,
        },
      )
    : undefined;
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error('API_PORT must be 1..65535');
const app = createApi({
  ...(catalog && paymentLocal ? { fulfillment: new FulfillmentReadRepository(catalog.pool) } : {}),
  ...(catalog
    ? { adminRead: new AdminReadRepository(catalog.pool, env.SUPPLIER_DATA_MAX_AGE_SECONDS) }
    : {}),
  adminSettings: () => ({
    available: true,
    values: {
      integrationMode: env.INTEGRATION_MODE,
      salesMaintenance: env.SALES_MAINTENANCE,
      salesEnabled: env.SALES_ENABLED,
      livePurchaseEnabled: env.LIVE_PURCHASE_ENABLED,
      payosLiveEnabled: env.PAYOS_LIVE_ENABLED,
      botPollingEnabled: env.BOT_POLLING_ENABLED,
      catalogSyncIntervalSeconds: env.CATALOG_SYNC_INTERVAL_SECONDS,
      supplierDataMaxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
    },
    updatedAt: new Date().toISOString(),
  }),
  ...(payments ? { payments } : {}),
  catalog: catalog ? { repository: catalog.repository, sync: catalog.sync } : undefined,
  ...(catalog
    ? {
        verifyAdmin: createSupabaseAdminVerifier({
          supabaseUrl: env.SUPABASE_URL,
          serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
          pool: catalog.pool,
          allowlist: env.ADMIN_AUTH_SUBJECT_ALLOWLIST,
          distinguishForbidden: true,
        }),
      }
    : {}),
  ...(env.DATABASE_URL ? { databaseUrl: env.DATABASE_URL } : {}),
  ...(env.TELEGRAM_WEBHOOK_SECRET ? { telegramSecret: env.TELEGRAM_WEBHOOK_SECRET } : {}),
  readyTimeoutMs: env.READY_TIMEOUT_MS,
  ...(catalog
    ? {
        checkDatabase: async () => {
          await catalog.pool.query('SELECT 1');
        },
      }
    : {}),
});
app.addHook('onClose', async () => {
  await catalog?.close();
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close();
  });
try {
  await app.listen({ port, host: env.API_HOST });
} catch {
  app.log.error('API startup failed');
  await app.close();
  process.exitCode = 1;
}
