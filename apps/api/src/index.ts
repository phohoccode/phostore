import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createApi } from './server.js';
import { createCatalogRuntime } from '@sumistore/catalog';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import { PaymentEngine } from '@sumistore/payments';
import { LiveQrPayosAdapter, SdkQrTestAdapter, liveSdk, testSdk } from '@sumistore/payos';
import { FulfillmentReadRepository } from '@sumistore/fulfillment';
import { AdminReadRepository } from './admin-read-model.js';
import { describeDatabase } from '@sumistore/database';
import { bootstrapAdminOwner } from './admin-bootstrap.js';
import type { AdminSettingsDto, AdminSettingsPatch } from '@sumistore/contracts';

loadEnvFile();
const env = parseEnv();
// Runtime uses exactly one PostgreSQL setting. The API never runs migrations automatically.
const catalog = env.DATABASE_URL ? createCatalogRuntime(process.env) : undefined;
const databaseTarget = env.DATABASE_URL
  ? describeDatabase(env.DATABASE_URL, env.APP_ENV)
  : undefined;
const supabaseAdminKey =
  env.SUPABASE_SECRET_KEY && !/^replace_me|^placeholder/i.test(env.SUPABASE_SECRET_KEY)
    ? env.SUPABASE_SECRET_KEY
    : env.SUPABASE_SERVICE_ROLE_KEY;
const port = env.API_PORT;
const paymentMode =
  env.PAYMENT_RUNTIME_MODE === 'test'
    ? 'TEST'
    : env.PAYMENT_RUNTIME_MODE === 'live'
      ? 'LIVE'
      : null;
const paymentProvider =
  paymentMode === 'LIVE'
    ? new LiveQrPayosAdapter(
        liveSdk({
          clientId: env.PAYOS_CLIENT_ID!,
          apiKey: env.PAYOS_API_KEY!,
          checksumKey: env.PAYOS_CHECKSUM_KEY!,
          baseURL: env.PAYOS_BASE_URL,
          timeoutMs: env.PAYOS_REQUEST_TIMEOUT_MS,
          maxRetries: env.PAYOS_MAX_RETRIES,
        }),
        { timeoutMs: env.PAYOS_REQUEST_TIMEOUT_MS, maxRetries: env.PAYOS_MAX_RETRIES },
      )
    : paymentMode === 'TEST'
      ? new SdkQrTestAdapter(
          testSdk(async () => {
            throw new Error('TEST_TRANSPORT_DISABLED');
          }),
          { testMode: true, liveEnabled: false },
        )
      : undefined;
const payments =
  catalog && paymentProvider && paymentMode
    ? new PaymentEngine(catalog.pool, paymentProvider, {
        enabled: true,
        testMode: paymentMode === 'TEST',
        botTestMode: env.BOT_TEST_MODE,
        testUserIds: env.BOT_TEST_USER_IDS.split(',').filter(Boolean),
        mode: paymentMode,
        channel: 'WEBSITE',
        ...(env.PAYMENT_RETURN_URL ? { returnUrl: env.PAYMENT_RETURN_URL } : {}),
        ...(env.PAYMENT_CANCEL_URL ? { cancelUrl: env.PAYMENT_CANCEL_URL } : {}),
        customer: {
          callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
          maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
          minMarginBps: env.MIN_GROSS_MARGIN_BPS,
          costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
        },
        ttlSeconds: env.PAYMENT_LINK_TTL_SECONDS,
      })
    : undefined;
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error('API_PORT must be 1..65535');
const checkDatabase = catalog
  ? async () => {
      await catalog.pool.query('SELECT 1');
      const schema = await catalog.pool.query<{
        migrationVersion: string | null;
        migrations: string | null;
        adminUsers: string | null;
        storeProducts: string | null;
      }>(
        `SELECT (SELECT version FROM public.schema_migrations ORDER BY applied_at DESC LIMIT 1) AS "migrationVersion",
                to_regclass('public.schema_migrations')::text AS migrations,
                to_regclass('public.admin_users')::text AS "adminUsers",
                to_regclass('public.store_products')::text AS "storeProducts"`,
      );
      const row = schema.rows[0];
      if (!row?.migrationVersion || !row.migrations || !row.adminUsers || !row.storeProducts)
        throw new Error('DB_SCHEMA_NOT_READY');
    }
  : undefined;
const app = createApi({
  ...(catalog ? { fulfillment: new FulfillmentReadRepository(catalog.pool) } : {}),
  ...(catalog
    ? { adminRead: new AdminReadRepository(catalog.pool, env.SUPPLIER_DATA_MAX_AGE_SECONDS) }
    : {}),
  adminSettings: async (): Promise<AdminSettingsDto> => {
    const override = catalog
      ? (
          await catalog.pool.query(
            "SELECT value,updated_at FROM settings WHERE key='sales_maintenance' LIMIT 1",
          )
        ).rows[0]
      : undefined;
    const salesMaintenance =
      override?.value && typeof override.value === 'object' && 'enabled' in override.value
        ? Boolean((override.value as { enabled: unknown }).enabled)
        : env.SALES_MAINTENANCE;
    return {
      available: true,
      values: {
        integrationMode: env.INTEGRATION_MODE,
        salesMaintenance,
        paymentRuntimeMode: env.PAYMENT_RUNTIME_MODE,
        purchaseRuntimeMode: env.PURCHASE_RUNTIME_MODE,
        botPollingEnabled: env.BOT_POLLING_ENABLED,
        catalogSyncIntervalSeconds: env.CATALOG_SYNC_INTERVAL_SECONDS,
        supplierDataMaxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
      },
      updatedAt: override?.updated_at ? new Date(override.updated_at).toISOString() : null,
    };
  },
  updateAdminSettings: async (
    patch: AdminSettingsPatch,
    subject: string,
  ): Promise<AdminSettingsDto> => {
    if (!catalog) throw new Error('SETTINGS_WRITE_UNAVAILABLE');
    await catalog.pool.query(
      `INSERT INTO settings(key,value,updated_by) SELECT 'sales_maintenance',jsonb_build_object('enabled',$1::boolean),id FROM admin_users WHERE auth_subject=$2 AND active=true
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`,
      [patch.salesMaintenance, subject],
    );
    await catalog.pool.query(
      `INSERT INTO audit_logs(admin_user_id,action,aggregate_type,metadata) SELECT id,'ADMIN_SETTINGS_UPDATED','settings',jsonb_build_object('key','sales_maintenance') FROM admin_users WHERE auth_subject=$1 AND active=true`,
      [subject],
    );
    const override = (
      await catalog.pool.query(
        "SELECT value,updated_at FROM settings WHERE key='sales_maintenance' LIMIT 1",
      )
    ).rows[0];
    return {
      available: true,
      values: {
        integrationMode: env.INTEGRATION_MODE,
        salesMaintenance: Boolean((override.value as { enabled: unknown }).enabled),
        paymentRuntimeMode: env.PAYMENT_RUNTIME_MODE,
        purchaseRuntimeMode: env.PURCHASE_RUNTIME_MODE,
        botPollingEnabled: env.BOT_POLLING_ENABLED,
        catalogSyncIntervalSeconds: env.CATALOG_SYNC_INTERVAL_SECONDS,
        supplierDataMaxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
      },
      updatedAt: new Date(override.updated_at).toISOString(),
    };
  },
  ...(payments ? { payments } : {}),
  catalog: catalog ? { repository: catalog.repository, sync: catalog.sync } : undefined,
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
  ...(env.DATABASE_URL ? { databaseUrl: env.DATABASE_URL } : {}),
  ...(env.TELEGRAM_WEBHOOK_SECRET ? { telegramSecret: env.TELEGRAM_WEBHOOK_SECRET } : {}),
  readyTimeoutMs: env.READY_TIMEOUT_MS,
  ...(checkDatabase ? { checkDatabase } : {}),
});
app.addHook('onClose', async () => {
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
} catch {
  app.log.error({ code: startupFailureCode }, 'API startup failed');
  await app.close();
  process.exitCode = 1;
}
