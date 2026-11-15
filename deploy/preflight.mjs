// Configuration-only by default. --network explicitly permits bounded read-only DNS/TLS/DB checks.
import { lookup } from 'node:dns/promises';
import { runtimePackage, safeCode } from './runtime.mjs';
import { migrationPlan } from './migrations.mjs';
let pool;
try {
  const args = process.argv.slice(2),
    value = (n) => args.find((a) => a.startsWith(n + '='))?.slice(n.length + 1);
  if (
    args.some(
      (a) =>
        !['--network'].includes(a) && !/^--(env-file|expected-host|expected-database)=/.test(a),
    )
  )
    throw new Error('PREFLIGHT_ARGUMENT_INVALID');
  const config = await runtimePackage('config');
  if (value('--env-file')) config.loadEnvFile(value('--env-file'));
  const env = config.parseEnv();
  if (env.APP_ENV !== 'production') throw new Error('PREFLIGHT_PRODUCTION_ENV_REQUIRED');
  const { describeDatabase, createRuntimePool } = await runtimePackage('database');
  const target = describeDatabase(env.DATABASE_URL || '', 'production');
  const url = new URL(env.DATABASE_URL);
  if (url.port === '6543' || url.searchParams.has('options'))
    throw new Error('DB_SESSION_CONNECTION_REQUIRED');
  const missing = [
    'SUPABASE_URL',
    'ADMIN_SESSION_ENCRYPTION_KEY_BASE64',
    'ADMIN_ALLOWED_ORIGINS',
  ].filter((n) => !env[n] || /^(<|replace_me|placeholder)/i.test(env[n]));
  if (
    ![env.SUPABASE_SECRET_KEY, env.SUPABASE_SERVICE_ROLE_KEY].some(
      (key) => key && !/^(<|replace_me|placeholder)/i.test(key),
    )
  )
    missing.push('SUPABASE_SECRET_KEY_OR_SUPABASE_SERVICE_ROLE_KEY');
  if (missing.length) {
    console.log(JSON.stringify({ missing }));
    throw new Error('PREFLIGHT_REQUIRED_CONFIG_MISSING');
  }
  const key = env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64;
  if (Buffer.from(key, 'base64').length !== 32 && !/^[a-f0-9]{64}$/i.test(key))
    throw new Error('PREFLIGHT_SESSION_KEY_INVALID');
  if (
    new URL(env.SUPABASE_URL).protocol !== 'https:' ||
    !env.ADMIN_ALLOWED_ORIGINS.split(',').every((v) => new URL(v.trim()).protocol === 'https:')
  )
    throw new Error('PREFLIGHT_HTTPS_REQUIRED');
  if (
    env.PAYMENT_RUNTIME_MODE !== 'disabled' ||
    env.PURCHASE_RUNTIME_MODE !== 'disabled' ||
    env.BOT_POLLING_ENABLED ||
    env.LIVE_READ_ONLY_CONSENT ||
    env.ADMIN_BOOTSTRAP_ENABLED ||
    !env.SALES_MAINTENANCE
  )
    throw new Error('PREFLIGHT_SAFE_MODES_REQUIRED');
  if (env.FULFILLMENT_KEYRING_FILE || env.FULFILLMENT_ENCRYPTION_KEY_BASE64) {
    const security = await runtimePackage('security');
    security.loadFulfillmentKeyring(env);
  }
  let database = 'NOT_RUN',
    dns = 'NOT_RUN',
    plan;
  if (args.includes('--network')) {
    if (
      target.host !== value('--expected-host') ||
      target.database !== value('--expected-database')
    )
      throw new Error('PREFLIGHT_TARGET_MISMATCH');
    await Promise.all([lookup(target.host), lookup(new URL(env.SUPABASE_URL).hostname)]);
    dns = 'PASS';
    pool = createRuntimePool(process.env, {
      max: 1,
      connectionTimeoutMillis: 5000,
      query_timeout: 5000,
      statement_timeout: 5000,
    });
    pool.on('error', () => {});
    const c = await pool.connect();
    try {
      await c.query('BEGIN READ ONLY');
      const r = (
        await c.query(
          'SELECT current_database() AS name,current_schema() AS schema,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls',
        )
      ).rows[0];
      if (r.name !== target.database || r.schema !== 'public' || !r.tls)
        throw new Error('PREFLIGHT_DB_IDENTITY_OR_TLS_FAILED');
      await c.query('COMMIT');
    } finally {
      await c.query('ROLLBACK').catch(() => {});
      c.release();
    }
    plan = await migrationPlan(pool);
    database = 'PASS_TLS_READ_ONLY';
  }
  console.log(
    JSON.stringify({
      status: 'PASS_CONFIG',
      target: {
        kind: target.kind,
        tlsRequired: true,
        expectedHostMatched: args.includes('--network'),
      },
      safeModes: true,
      dns,
      database,
      ...(plan ? { migrations: plan } : {}),
      providerConnectivity: 'NOT_RUN',
      providerAcceptance: 'UNVERIFIED',
    }),
  );
} catch (e) {
  console.error(
    JSON.stringify({ status: 'FAIL', code: safeCode(e, 'PREFLIGHT_CONFIG_OR_DEPENDENCY_FAILED') }),
  );
  process.exitCode = 1;
} finally {
  await pool?.end();
}
