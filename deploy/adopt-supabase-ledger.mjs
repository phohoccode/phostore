// One-shot production tool for databases migrated by Supabase CLI/Dashboard.
// Records only the verified applied prefix, without executing migration SQL.
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { runtimePackage, safeCode } from './runtime.mjs';
import { adoptNativeLedger } from './native-ledger.mjs';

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
  if (target.host !== value('--expected-host') || target.database !== value('--expected-database'))
    throw new Error('LEDGER_TARGET_MISMATCH');
  if (!apply) {
    // Read-only mode is safe to run as a preflight.
  } else if (!backupConfirmed) {
    throw new Error('LEDGER_BACKUP_CONFIRMATION_REQUIRED');
  }
  const url = new URL(process.env.DATABASE_URL);
  if (url.searchParams.has('options') || url.port === '6543')
    throw new Error('LEDGER_SESSION_CONNECTION_REQUIRED');

  const migrationDirectory = new URL('../supabase/migrations/', import.meta.url);
  const files = (await readdir(migrationDirectory)).filter((name) => name.endsWith('.sql')).sort();
  const expected = [];
  for (const version of files) {
    const sql = await readFile(new URL(version, migrationDirectory), 'utf8');
    expected.push({
      version,
      checksum: createHash('sha256').update(sql).digest('hex'),
      sql,
    });
  }

  pool = createRuntimePool(process.env, { max: 1, connectionTimeoutMillis: 5000 });
  pool.on('error', () => {});
  const client = await pool.connect();
  try {
    const result = await adoptNativeLedger(client, expected, { apply, database: target.database });
    console.log(
      JSON.stringify({ service: 'ledger', mode: apply ? 'APPLY' : 'READ_ONLY_PLAN', ...result }),
    );
  } finally {
    client.release();
  }
} catch (error) {
  console.error(
    JSON.stringify({ service: 'ledger', code: safeCode(error, 'LEDGER_ADOPTION_FAILED') }),
  );
  process.exitCode = 1;
} finally {
  await pool?.end();
}
