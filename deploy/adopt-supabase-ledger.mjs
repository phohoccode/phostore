// One-shot production tool for databases migrated by Supabase CLI/Dashboard.
// It records the already-applied native migration set in the application's
// checksum ledger without executing migration SQL a second time.
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { runtimePackage, safeCode } from './runtime.mjs';

let pool;
try {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const backupConfirmed = args.includes('--backup-confirmed');
  const value = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  if (
    args.some(
      (arg) =>
        !['--apply', '--backup-confirmed'].includes(arg) &&
        !/^--expected-(host|database)=/.test(arg),
    )
  )
    throw new Error('LEDGER_ARGUMENT_INVALID');

  const { createRuntimePool, describeDatabase } = await runtimePackage('database');
  if (process.env.APP_ENV !== 'production') throw new Error('LEDGER_PRODUCTION_ENV_REQUIRED');
  const target = describeDatabase(process.env.DATABASE_URL || '', 'production');
  if (
    target.host !== value('--expected-host') ||
    target.database !== value('--expected-database')
  )
    throw new Error('LEDGER_TARGET_MISMATCH');
  if (!apply) {
    // Read-only mode is safe to run as a preflight.
  } else if (!backupConfirmed) {
    throw new Error('LEDGER_BACKUP_CONFIRMATION_REQUIRED');
  }
  const url = new URL(process.env.DATABASE_URL);
  if (url.port === '6543') throw new Error('LEDGER_SESSION_CONNECTION_REQUIRED');

  const migrationDirectory = new URL('../supabase/migrations/', import.meta.url);
  const files = (await readdir(migrationDirectory)).filter((name) => name.endsWith('.sql')).sort();
  const expected = [];
  for (const version of files) {
    const sql = await readFile(new URL(version, migrationDirectory), 'utf8');
    expected.push({
      version,
      checksum: createHash('sha256').update(sql).digest('hex'),
    });
  }

  pool = createRuntimePool(process.env, { max: 1, connectionTimeoutMillis: 5000 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const identity = (
      await client.query(
        `SELECT current_database() AS database,current_schema() AS schema,
                (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls`,
      )
    ).rows[0];
    if (
      identity.database !== target.database ||
      identity.schema !== 'public' ||
      !identity.tls
    )
      throw new Error('LEDGER_DB_IDENTITY_OR_TLS_FAILED');
    const native = (
      await client.query(
        `SELECT version,name FROM supabase_migrations.schema_migrations ORDER BY version`,
      )
    ).rows;
    const nativeVersions = native.map((row) => String(row.version).padStart(4, '0'));
    if (
      nativeVersions.length !== expected.length ||
      nativeVersions.some((version, index) => !expected[index].version.startsWith(`${version}_`))
    )
      throw new Error('LEDGER_MIGRATION_SET_MISMATCH');
    const current = (
      await client.query(`SELECT to_regclass('public.schema_migrations') AS relation`)
    ).rows[0]?.relation;
    if (current) {
      const rows = (await client.query('SELECT version,checksum FROM public.schema_migrations ORDER BY version')).rows;
      if (rows.length !== expected.length || rows.some((row, index) => row.version !== expected[index].version || row.checksum !== expected[index].checksum))
        throw new Error('LEDGER_ALREADY_EXISTS_MISMATCH');
      await client.query('ROLLBACK');
      console.log(JSON.stringify({ service: 'ledger', mode: 'READ_ONLY_PLAN', status: 'already_synced', count: expected.length }));
      process.exitCode = 0;
    } else {
      await client.query('ROLLBACK');
      if (!apply) {
        console.log(JSON.stringify({ service: 'ledger', mode: 'READ_ONLY_PLAN', status: 'ready_to_adopt', count: expected.length, native: 'supabase_migrations.schema_migrations' }));
      } else {
        await client.query('SELECT pg_advisory_lock(73100001)');
        try {
          await client.query('BEGIN');
          await client.query(
            'CREATE TABLE public.schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
          );
          for (const row of expected)
            await client.query(
              'INSERT INTO public.schema_migrations(version,checksum) VALUES($1,$2)',
              [row.version, row.checksum],
            );
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          await client.query('SELECT pg_advisory_unlock(73100001)').catch(() => undefined);
        }
        console.log(JSON.stringify({ service: 'ledger', mode: 'APPLY', status: 'adopted', count: expected.length }));
      }
    }
  } finally {
    client.release();
  }
} catch (error) {
  console.error(JSON.stringify({ service: 'ledger', code: safeCode(error, 'LEDGER_ADOPTION_FAILED') }));
  process.exitCode = 1;
} finally {
  await pool?.end();
}
