import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createApi } from './server.js';
import { createCatalogRuntime } from '@sumistore/catalog';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import { createPaymentRuntime } from '@sumistore/payments';
import { FulfillmentReadRepository } from '@sumistore/fulfillment';
import { AdminReadRepository } from './admin-read-model.js';
import { describeDatabase } from '@sumistore/database';
import { bootstrapAdminOwner } from './admin-bootstrap.js';
import { createAdminSettingsStore } from './admin-settings.js';
import { BotContentStore } from '@sumistore/customer';
import { BotContentService } from './bot-content-routes.js';
import { OrderResolutionService } from './order-resolution.js';

loadEnvFile();
const env = parseEnv();
// Runtime uses exactly one PostgreSQL setting. The API never runs migrations automatically.
const catalog = env.DATABASE_URL ? createCatalogRuntime(process.env, { durable: true }) : undefined;
const databaseTarget = env.DATABASE_URL
  ? describeDatabase(env.DATABASE_URL, env.APP_ENV)
  : undefined;
const supabaseAdminKey =
  env.SUPABASE_SECRET_KEY && !/^replace_me|^placeholder/i.test(env.SUPABASE_SECRET_KEY)
    ? env.SUPABASE_SECRET_KEY
    : env.SUPABASE_SERVICE_ROLE_KEY;
const port = env.API_PORT;
const paymentRuntime = catalog
  ? createPaymentRuntime(catalog.pool, env, {
      channel: 'WEBSITE',
      customer: {
        callbackSecret: env.BOT_CALLBACK_SECRET ?? '',
        maxAgeSeconds: env.SUPPLIER_DATA_MAX_AGE_SECONDS,
        minMarginBps: env.MIN_GROSS_MARGIN_BPS,
        costIncreaseHaltBps: env.COST_INCREASE_HALT_BPS,
      },
    })
  : undefined;
const payments = paymentRuntime?.engine;
if (paymentRuntime?.reason)
  console.log(JSON.stringify({ service: 'api', paymentStatus: paymentRuntime.reason }));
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
const settings = createAdminSettingsStore(catalog?.pool, env);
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
    ? { adminRead: new AdminReadRepository(catalog.pool, env.SUPPLIER_DATA_MAX_AGE_SECONDS) }
    : {}),
  adminSettings: settings.read,
  updateAdminSettings: settings.update,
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
