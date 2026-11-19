// Production one-shot only; plan is read-only. Never runs from service startup.
import { runtimePackage, safeCode } from './runtime.mjs';
import { migrationPlan, applyMigrations } from './migrations.mjs';
let pool;
try {
  const args = process.argv.slice(2), apply = args.includes('--apply');
  const value = name => args.find(a => a.startsWith(name + '='))?.slice(name.length + 1);
  if (args.some(a => !['--apply','--backup-confirmed'].includes(a) && !/^--expected-(host|database)=/.test(a) && !/^--until=/.test(a))) throw new Error('MIGRATION_ARGUMENT_INVALID');
  const until = value('--until');
  if (until && !/^[0-9]{4}_[a-z0-9_]+\.sql$/.test(until)) throw new Error('MIGRATION_BOUNDARY_INVALID');
  const {createRuntimePool,describeDatabase} = await runtimePackage('database');
  if (process.env.APP_ENV !== 'production') throw new Error('MIGRATION_PRODUCTION_ENV_REQUIRED');
  const target = describeDatabase(process.env.DATABASE_URL || '', 'production');
  if (target.host !== value('--expected-host') || target.database !== value('--expected-database')) throw new Error('MIGRATION_TARGET_MISMATCH');
  const url = new URL(process.env.DATABASE_URL);
  if (url.searchParams.has('options') || url.port === '6543') throw new Error('MIGRATION_SESSION_CONNECTION_REQUIRED');
  if (apply && !args.includes('--backup-confirmed')) throw new Error('MIGRATION_BACKUP_CONFIRMATION_REQUIRED');
  pool = createRuntimePool(process.env,{max:1,connectionTimeoutMillis:5000,statement_timeout:30000});
  pool.on('error',()=>{});
  const identity = await pool.connect();
  try {
    await identity.query('BEGIN READ ONLY');
    const row = (await identity.query('SELECT current_database() AS name,current_schema() AS schema,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls')).rows[0];
    if (row.name !== target.database || row.schema !== 'public' || !row.tls) throw new Error('MIGRATION_DB_IDENTITY_OR_TLS_FAILED');
    await identity.query('COMMIT');
  } finally {
    await identity.query('ROLLBACK').catch(()=>{});
    identity.release();
  }
  const options = until ? { until } : {};
  const result = apply ? await applyMigrations(pool, 'public', undefined, options) : await migrationPlan(pool, 'public', undefined, options);
  console.log(JSON.stringify({service:'migration',mode:apply?'APPLY':'READ_ONLY_PLAN',...result}));
} catch(e) { console.error(JSON.stringify({service:'migration',code:safeCode(e,'MIGRATION_FAILED')}));process.exitCode=1; }
finally { await pool?.end(); }
