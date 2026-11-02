import { loadEnvFile, parseEnv } from '@sumistore/config';
import { createApi } from './server.js';
import { createCatalogRuntime } from '@sumistore/catalog';
import { createSupabaseAdminVerifier } from './admin-auth.js';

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
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error('API_PORT must be 1..65535');
const app = createApi({
  catalog: catalog ? { repository: catalog.repository, sync: catalog.sync } : undefined,
  ...(catalog
    ? {
        verifyAdmin: createSupabaseAdminVerifier({
          supabaseUrl: env.SUPABASE_URL,
          serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
          pool: catalog.pool,
          allowlist: env.ADMIN_AUTH_SUBJECT_ALLOWLIST,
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
