import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createApi } from './server.js';
import { createCatalogRuntime } from '@sumistore/catalog';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import { createPaymentRuntime } from '@sumistore/payments';
import { CacheService } from './cache-service.js';
import { FulfillmentReadRepository } from '@sumistore/fulfillment';
import { AdminReadRepository } from './admin-read-model.js';
import {
  describeDatabase,
  createDatabaseReadiness,
  createRuntimePool,
  readRuntimeSettings,
  withAdvisoryLock,
} from '@sumistore/database';
import { bootstrapAdminOwner } from './admin-bootstrap.js';
import { createAdminSettingsStore } from './admin-settings.js';
import { BotContentStore } from '@sumistore/customer';
import { BotContentService } from './bot-content-routes.js';
import { OrderResolutionService } from './order-resolution.js';
import { createCustomerVerifier } from './customer-auth.js';
import { AnnouncementService } from './announcements.js';
import { DiscountService } from '@sumistore/payments';
import { parseRateLimitConfig, RateLimitService } from './rate-limit-service.js';
import { loadFulfillmentKeyring } from '@sumistore/security';

loadEnvFile();
const env = parseEnv();
const startupDefaults = {
  paymentEnabled: env.PAYMENT_RUNTIME_MODE !== 'disabled',
  purchaseEnabled: env.PURCHASE_RUNTIME_MODE !== 'disabled',
  botPollingEnabled: env.BOT_POLLING_ENABLED,
};
let startupSettings = startupDefaults;
if (env.DATABASE_URL) {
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
}
// Environment values are deployment capabilities; persisted Admin settings
// select the effective process mode when a valid override exists.
const runtimeInput: NodeJS.ProcessEnv = {
  ...process.env,
  PAYMENT_RUNTIME_MODE: startupSettings.paymentEnabled ? env.PAYMENT_RUNTIME_MODE : 'disabled',
  PURCHASE_RUNTIME_MODE: startupSettings.purchaseEnabled ? env.PURCHASE_RUNTIME_MODE : 'disabled',
  CANBOSO_PURCHASE_ENABLED:
    startupSettings.purchaseEnabled && env.CANBOSO_PURCHASE_ENABLED ? 'true' : 'false',
  NGHIENAI_PURCHASE_ENABLED:
    startupSettings.purchaseEnabled && env.NGHIENAI_PURCHASE_ENABLED ? 'true' : 'false',
  SUPPLIER_BALANCE_PREFLIGHT_ENABLED: env.SUPPLIER_BALANCE_PREFLIGHT_ENABLED ? 'true' : 'false',
};
// Runtime uses exactly one PostgreSQL setting. The API never runs migrations automatically.
const catalog = env.DATABASE_URL
  ? createCatalogRuntime(runtimeInput, { durable: true, service: 'api' })
  : undefined;
catalog?.pool.on('error', () =>
  console.error(JSON.stringify({ service: 'api', code: 'DB_UNAVAILABLE' })),
);
const databaseTarget = env.DATABASE_URL
  ? describeDatabase(env.DATABASE_URL, env.APP_ENV)
  : undefined;
const supabaseAdminKey =
  env.SUPABASE_SECRET_KEY && !/^replace_me|^placeholder/i.test(env.SUPABASE_SECRET_KEY)
    ? env.SUPABASE_SECRET_KEY
    : env.SUPABASE_SERVICE_ROLE_KEY;
const port = env.API_PORT;
const settings = createAdminSettingsStore(catalog?.pool, env);
const configuredSettings = catalog ? await settings.read().catch(() => undefined) : undefined;
const paymentRuntimeMode =
  configuredSettings?.values?.paymentRuntimeMode ?? env.PAYMENT_RUNTIME_MODE;
const paymentRuntime = catalog
  ? createPaymentRuntime(
      catalog.pool,
      {
        ...env,
        PAYMENT_RUNTIME_MODE: paymentRuntimeMode,
        PURCHASE_RUNTIME_MODE: startupSettings.purchaseEnabled
          ? env.PURCHASE_RUNTIME_MODE
          : 'disabled',
        CANBOSO_PURCHASE_ENABLED: startupSettings.purchaseEnabled && env.CANBOSO_PURCHASE_ENABLED,
        NGHIENAI_PURCHASE_ENABLED: startupSettings.purchaseEnabled && env.NGHIENAI_PURCHASE_ENABLED,
        SUPPLIER_BALANCE_PREFLIGHT_ENABLED: env.SUPPLIER_BALANCE_PREFLIGHT_ENABLED,
      },
      {
        channel: 'WEBSITE',
        ownsWalletPayments: true,
        customer: {
          callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
          maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
          minMarginBps: env.MIN_GROSS_MARGIN_BPS,
          costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
        },
        supplierRegistry: catalog.supplierRegistry,
      },
    )
  : undefined;
const payments = paymentRuntime?.engine;
const cache = new CacheService({
  enabled: env.REDIS_CACHE_ENABLED,
  rateLimitEnabled: env.RATE_LIMIT_ENABLED,
  url: env.REDIS_URL,
  environment: env.APP_ENV,
  context: JSON.stringify([env.NODE_ENV, env.SUPABASE_URL]),
  logger: {
    warn: (fields, message) => console.warn(JSON.stringify({ service: 'api', ...fields }), message),
    info: (fields, message) => console.info(JSON.stringify({ service: 'api', ...fields }), message),
  },
});
const rateLimit = new RateLimitService(
  cache,
  parseRateLimitConfig({
    enabled: env.RATE_LIMIT_ENABLED,
    mode: env.RATE_LIMIT_MODE,
    environment: env.APP_ENV,
    enforceGroups: env.RATE_LIMIT_ENFORCE_GROUPS,
    secret: env.RATE_LIMIT_KEY_SECRET,
    namespace: env.RATE_LIMIT_NAMESPACE,
    policiesJson: env.RATE_LIMIT_POLICIES_JSON,
  }),
  {
    info: (fields, message) => console.info(JSON.stringify({ service: 'api', ...fields }), message),
  },
);
if (paymentRuntime?.reason)
  console.log(JSON.stringify({ service: 'api', paymentStatus: paymentRuntime.reason }));
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error('API_PORT must be 1..65535');
const checkDatabase = catalog
  ? createDatabaseReadiness(catalog.pool, {
      timeoutMs: env.READY_TIMEOUT_MS,
      onMetrics: (metrics) =>
        console.info(JSON.stringify({ service: 'api', event: 'readiness.metrics', ...metrics })),
    })
  : undefined;
const adminPurchaseInputKeyring = (() => {
  try {
    if (env.FULFILLMENT_ENCRYPTION_KEY_BASE64 || env.FULFILLMENT_KEYRING_FILE)
      return loadFulfillmentKeyring(env).keyring;
  } catch {
    // Missing or unreadable keyring keeps purchaseInputs safely hidden in admin detail.
  }
  return undefined;
})();
const app = createApi({
  ...(catalog
    ? {
        botContent: new BotContentService(
          new BotContentStore(catalog.pool, {
            'store.name': env.STORE_DISPLAY_NAME,
            'support.instructions': env.STORE_SUPPORT_TEXT,
            ...(env.STORE_TERMS_TEXT ? { 'terms.body': env.STORE_TERMS_TEXT } : {}),
          }),
          env.TELEGRAM_BOT_TOKEN,
        ),
      }
    : {}),
  ...(catalog ? { fulfillment: new FulfillmentReadRepository(catalog.pool) } : {}),
  ...(catalog ? { orderResolution: new OrderResolutionService(catalog.pool) } : {}),
  ...(catalog
    ? {
        adminRead: new AdminReadRepository(
          catalog.pool,
          env.SUPPLIER_DATA_MAX_AGE_SECONDS,
          adminPurchaseInputKeyring,
        ),
      }
    : {}),
  adminSettings: settings.read,
  updateAdminSettings: settings.update,
  readWebsiteMaintenance: settings.readPublicWebsiteMaintenance,
  ...(payments ? { payments } : {}),
  catalog: catalog
    ? {
        repository: catalog.repository,
        sync: catalog.sync,
        images: catalog.images,
        canbosoRead: catalog.canbosoRead,
        canbosoSales: catalog.canbosoSales,
        supplierSales: catalog.supplierSales,
        vuaviaRead: catalog.vuaviaRead,
        nghienaiRead: catalog.nghienaiRead,
        lehaiRead: catalog.lehaiRead,
        cache,
      }
    : undefined,
  ...(catalog?.canbosoRead ? { canbosoRead: catalog.canbosoRead } : {}),
  ...(catalog?.vuaviaRead ? { vuaviaRead: catalog.vuaviaRead } : {}),
  ...(catalog?.nghienaiRead ? { nghienaiRead: catalog.nghienaiRead } : {}),
  ...(catalog?.lehaiRead ? { lehaiRead: catalog.lehaiRead } : {}),
  ...(catalog
    ? {
        verifyAdmin: createSupabaseAdminVerifier({
          supabaseUrl: env.SUPABASE_URL,
          serviceKey: supabaseAdminKey,
          pool: catalog.pool,
          allowlist: env.ADMIN_AUTH_SUBJECT_ALLOWLIST,
          distinguishForbidden: true,
        }),
      }
    : {}),
  ...(catalog
    ? {
        verifyCustomer: createCustomerVerifier({
          supabaseUrl: env.SUPABASE_URL,
          anonKey: env.SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          pool: catalog.pool,
        }),
      }
    : {}),
  ...(catalog ? { databasePool: catalog.pool } : {}),
  ...(catalog ? { announcements: new AnnouncementService(catalog.pool) } : {}),
  ...(catalog ? { discounts: new DiscountService(catalog.pool) } : {}),
  ...(env.DATABASE_URL ? { databaseUrl: env.DATABASE_URL } : {}),
  ...(env.TELEGRAM_WEBHOOK_SECRET ? { telegramSecret: env.TELEGRAM_WEBHOOK_SECRET } : {}),
  readyTimeoutMs: env.READY_TIMEOUT_MS,
  ...(checkDatabase ? { checkDatabase } : {}),
  ...(env.RATE_LIMIT_ENABLED ? { rateLimit } : {}),
});
let paymentMaintenance: Promise<unknown> | undefined;
const paymentTimer = payments?.enabled
  ? setInterval(() => {
      if (paymentMaintenance) return;
      paymentMaintenance = (async () => {
        if (!catalog) return;
        const result = await withAdvisoryLock(
          catalog.pool,
          'payment-maintenance',
          async ({ assertHeld }) => {
            assertHeld();
            await payments.expireDue();
            assertHeld();
            await payments.drain();
            assertHeld();
            await payments.recoverPending();
            assertHeld();
            await payments.recoverCancellations();
            assertHeld();
            await payments.reconcileWalletTopups();
          },
        );
        if (!result.acquired)
          app.log.info({ code: 'PAYMENT_MAINTENANCE_DEFERRED' }, 'payment maintenance lock busy');
      })()
        .catch(() =>
          app.log.warn({ code: 'PAYMENT_MAINTENANCE_DEFERRED' }, 'payment maintenance deferred'),
        )
        .finally(() => {
          paymentMaintenance = undefined;
        });
    }, 15_000)
  : undefined;
paymentTimer?.unref();
app.addHook('onClose', async () => {
  rateLimit.close();
  cache.close();
  if (paymentTimer) clearInterval(paymentTimer);
  await paymentMaintenance;
  await catalog?.close();
});
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close();
  });
let startupFailureCode = 'API_STARTUP_FAILED';
try {
  if (env.ADMIN_BOOTSTRAP_ENABLED) {
    if (!catalog || !checkDatabase) {
      startupFailureCode = 'ADMIN_BOOTSTRAP_DATABASE_NOT_CONFIGURED';
      throw new Error(startupFailureCode);
    }
    await checkDatabase();
    const bootstrap = await bootstrapAdminOwner({ env, pool: catalog.pool });
    if (bootstrap.status === 'BLOCKED' || bootstrap.status === 'ERROR') {
      startupFailureCode = `ADMIN_BOOTSTRAP_${bootstrap.code}`;
      throw new Error(startupFailureCode);
    }
    console.log(
      JSON.stringify({
        service: 'api',
        status: 'admin_bootstrap',
        result: bootstrap.status,
        code: bootstrap.code,
        ...(bootstrap.subject ? { subject: bootstrap.subject } : {}),
        ...(bootstrap.email ? { email: bootstrap.email } : {}),
      }),
    );
  }
  console.log(
    JSON.stringify({
      service: 'api',
      status: 'starting',
      appEnv: env.APP_ENV,
      db: databaseTarget
        ? {
            kind: databaseTarget.kind,
            host: databaseTarget.host,
            database: databaseTarget.database,
            sslMode: databaseTarget.sslMode,
          }
        : { kind: 'unconfigured' },
    }),
  );
  await app.listen({ port, host: env.API_HOST });
} catch (error: unknown) {
  app.log.error({ err: error, code: startupFailureCode }, 'API startup failed');

  try {
    await app.close();
  } catch (closeError) {
    app.log.error({ err: closeError }, 'API shutdown failed');
  }

  process.exitCode = 1;
}
