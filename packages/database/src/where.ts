import { createRuntimePool, describeDatabase } from './pool.js';
import { loadEnvFile } from '@sumistore/config';

loadEnvFile();

let pool: ReturnType<typeof createRuntimePool> | undefined;
try {
  const env = {
    APP_ENV: process.env.APP_ENV ?? 'development',
    DATABASE_URL: process.env.DATABASE_URL,
  } as const;
  if (!env.DATABASE_URL) throw new Error('DB_CONFIG_INVALID');
  const target = describeDatabase(
    env.DATABASE_URL,
    env.APP_ENV as 'development' | 'test' | 'production',
  );
  pool = createRuntimePool(process.env);
  const location = await pool.query<{
    database: string;
    serverAddress: string | null;
    serverPort: number | null;
    schema: string;
  }>(
    `SELECT current_database() AS database,
            inet_server_addr()::text AS "serverAddress",
            inet_server_port() AS "serverPort",
            current_schema() AS schema`,
  );
  const migration = await pool
    .query<{ version: string | null }>(
      `SELECT version FROM public.schema_migrations ORDER BY applied_at DESC LIMIT 1`,
    )
    .catch(() => ({ rows: [] as { version: string | null }[] }));
  if (!migration.rows[0]) {
    const nativeMigration = await pool
      .query<{ version: string | null }>(
        `SELECT lpad(version,4,'0') AS version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 1`,
      )
      .catch(() => ({ rows: [] as { version: string | null }[] }));
    if (nativeMigration.rows[0]) migration.rows.push(nativeMigration.rows[0]);
  }
  const tables = await pool.query<{ adminUsers: boolean; storeProducts: boolean }>(
    `SELECT to_regclass('public.admin_users') IS NOT NULL AS "adminUsers",
            to_regclass('public.store_products') IS NOT NULL AS "storeProducts"`,
  );
  const counts = await pool.query<{ adminUsers: string; storeProducts: string }>(
    `SELECT
       CASE WHEN to_regclass('public.admin_users') IS NULL THEN 'unavailable'
            ELSE (SELECT count(*)::text FROM admin_users) END AS "adminUsers",
       CASE WHEN to_regclass('public.store_products') IS NULL THEN 'unavailable'
            ELSE (SELECT count(*)::text FROM store_products) END AS "storeProducts"`,
  );
  console.log(
    JSON.stringify({
      status: 'ok',
      appEnv: env.APP_ENV,
      db: target,
      server: location.rows[0],
      migrationVersion: migration.rows[0]?.version,
      tables: tables.rows[0],
      counts: counts.rows[0],
    }),
  );
} catch {
  console.error(JSON.stringify({ status: 'failed', reason: 'DB_PREFLIGHT_FAILED' }));
  process.exitCode = 2;
} finally {
  await pool?.end();
}
