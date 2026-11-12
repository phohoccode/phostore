// Read-only: run inside EACH existing container using its injected environment.
// Does not start Bot/Worker, call providers, migrate or alter application state.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compareNativeStatementBytes } from './native-ledger.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const safeCode = (error) =>
  typeof error?.code === 'string' && /^[A-Z0-9]{5}$/.test(error.code) ? error.code : 'UNVERIFIED';

export function databaseFingerprints(dsn) {
  const url = new URL(dsn);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname)
    throw new Error('DATABASE_CONFIG_INVALID');
  return {
    // Compatible with the previous audit; CA file/query differences may change it.
    configuredTargetFingerprint: hash(dsn.replace(/:[^:@/]+@/, ':REDACTED@')).slice(0, 16),
    // Compare this across OS/container CA paths. Password never enters output/hash.
    endpointFingerprint: hash(
      JSON.stringify([
        url.hostname.toLowerCase(),
        url.port || '5432',
        decodeURIComponent(url.pathname),
        decodeURIComponent(url.username),
      ]),
    ).slice(0, 16),
    transactionPoolerPort: url.port === '6543',
  };
}

async function databaseModule() {
  const candidates = [
    new URL('../packages/database/dist/index.js', import.meta.url),
    pathToFileURL(join(process.cwd(), 'node_modules/@sumistore/database/dist/index.js')),
    pathToFileURL(join(process.cwd(), 'apps/admin/node_modules/@sumistore/database/dist/index.js')),
  ];
  const file = candidates.find((candidate) => existsSync(candidate));
  if (!file) throw new Error('RUNTIME_DATABASE_MODULE_UNAVAILABLE');
  return import(file.href);
}

export async function auditRuntimeDatabase(pool, { service, dsn, directory } = {}) {
  const result = {
    event: 'runtime.database.audit',
    service,
    inspectedAt: new Date().toISOString(),
    ...databaseFingerprints(dsn),
  };
  const client = await pool.connect();
  const files = directory
    ? (await readdir(directory)).filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort()
    : [];
  const manifest = await Promise.all(
    files.map(async (version) => {
      const sql = await readFile(new URL(version, directory), 'utf8');
      return { version, sql, checksum: hash(sql) };
    }),
  );
  async function probe(name, call) {
    await client.query('SAVEPOINT runtime_audit');
    try {
      result[name] = await call();
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT runtime_audit');
      result[name] = { status: 'UNVERIFIED', sqlState: safeCode(error) };
    }
    await client.query('RELEASE SAVEPOINT runtime_audit');
  }
  try {
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout='5000ms'");
    await probe('identity', async () => {
      const row = (
        await client.query(
          `SELECT current_database() AS database,current_user AS role,current_schema() AS schema,current_setting('search_path') AS search_path,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls`,
        )
      ).rows[0];
      return {
        databaseFingerprint: hash(row.database).slice(0, 16),
        roleFingerprint: hash(row.role).slice(0, 16),
        schema: row.schema,
        searchPath: row.search_path,
        tls: row.tls,
      };
    });
    await probe('applicationLedger', async () => {
      const present = (
        await client.query(
          "SELECT to_regclass(format('%I.schema_migrations',current_schema())) IS NOT NULL AS present",
        )
      ).rows[0].present;
      if (!present) return { present: false };
      const rows = (
        await client.query(
          'SELECT version,checksum FROM schema_migrations ORDER BY version LIMIT 1000',
        )
      ).rows;
      return {
        present: true,
        count: rows.length,
        migrations: rows.map((row) => {
          const source = manifest.find((file) => file.version === row.version);
          return {
            version: /^\d{4}_[a-z0-9_]+\.sql$/.test(row.version) ? row.version : 'UNRECOGNIZED',
            checksumStatus: source
              ? source.checksum === row.checksum
                ? 'EXACT_MATCH'
                : 'REQUIRES_REVIEW'
              : 'SOURCE_UNAVAILABLE',
          };
        }),
      };
    });
    await probe('nativeLedger', async () => {
      const present = (
        await client.query(
          "SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS present",
        )
      ).rows[0].present;
      if (!present) return { present: false };
      const hasStatements = (
        await client.query(
          "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='supabase_migrations' AND table_name='schema_migrations' AND column_name='statements') AS present",
        )
      ).rows[0].present;
      const rows = (
        await client.query(
          `SELECT version,name${hasStatements ? ',statements' : ''} FROM supabase_migrations.schema_migrations ORDER BY version LIMIT 1000`,
        )
      ).rows;
      let bytes = 0;
      return {
        present: true,
        count: rows.length,
        migrations: rows.map((row) => {
          const version = String(row.version).padStart(4, '0');
          const valid = /^\d{4}$/.test(version) && /^[a-z0-9_]+$/.test(row.name);
          const source = valid
            ? manifest.find((file) => file.version === `${version}_${row.name}.sql`)
            : undefined;
          const statements =
            Array.isArray(row.statements) &&
            row.statements.every((value) => typeof value === 'string')
              ? row.statements
              : undefined;
          const joined = statements?.join('\n');
          bytes += joined?.length ?? 0;
          if (bytes > 10000000) throw new Error('AUDIT_STATEMENT_LIMIT');
          // Exact bytes only: formatting/transaction differences need operator
          // review. Version/name alone can never certify a migration checksum.
          const checksum = joined === undefined ? undefined : hash(joined);
          return {
            version: valid ? version : 'UNRECOGNIZED',
            name: valid ? row.name : 'UNRECOGNIZED',
            sourcePresent: !!source,
            statementCount: statements?.length ?? null,
            statementDigest: checksum ?? null,
            statementBytesMatch:
              source && statements ? compareNativeStatementBytes(source.sql, statements) : null,
            checksumStatus: !source
              ? 'SOURCE_UNAVAILABLE'
              : !checksum
                ? 'STATEMENTS_UNAVAILABLE'
                : checksum === source.checksum
                  ? 'EXACT_SQL_BYTES_MATCH'
                  : 'REQUIRES_REVIEW',
          };
        }),
      };
    });
    await probe(
      'allocator',
      async () =>
        (
          await client.query(
            `SELECT NOT p.prosecdef AS security_invoker,has_function_privilege(current_user,p.oid,'EXECUTE') AS can_execute,p.prosrc LIKE '%e.extnamespace%' AS resolves_extension_schema FROM pg_proc p WHERE p.oid=to_regprocedure('reserve_payos_order_code(text,text)')`,
          )
        ).rows,
    );
    await probe(
      'queue',
      async () =>
        (
          await client.query(
            'SELECT kind,state,count(*)::int AS jobs FROM worker_jobs GROUP BY 1,2 ORDER BY 1,2',
          )
        ).rows,
    );
    await client.query('ROLLBACK');
    return result;
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
  }
}

async function main() {
  let pool;
  try {
    const args = process.argv.slice(2);
    if (args.some((arg) => !/^--service=(api|bot|worker|admin|configured-reference)$/.test(arg)))
      throw new Error('AUDIT_ARGUMENT_INVALID');
    const service = args.find((arg) => arg.startsWith('--service='))?.slice(10);
    if (!service) throw new Error('AUDIT_SERVICE_REQUIRED');
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_CONFIG_INVALID');
    const database = await databaseModule();
    // Only injected DATABASE_URL. No dotenv/LOCAL_DATABASE_URL/fallback target.
    pool = database.createRuntimePool(process.env, {
      max: 1,
      connectionTimeoutMillis: 5000,
      query_timeout: 6000,
    });
    pool.on('error', () => {});
    const sourceDirectory = new URL('../supabase/migrations/', import.meta.url);
    const containerDirectory = pathToFileURL(join(process.cwd(), 'supabase/migrations') + '/');
    const directory = existsSync(sourceDirectory)
      ? sourceDirectory
      : existsSync(containerDirectory)
        ? containerDirectory
        : undefined;
    const report = await auditRuntimeDatabase(pool, {
      service,
      dsn: process.env.DATABASE_URL,
      directory,
    });
    if (['api', 'bot', 'worker', 'admin'].includes(service)) {
      try {
        await database.createDatabaseReadiness(pool, { role: service, timeoutMs: 5000 })();
        report.readiness = 'PASS';
      } catch {
        report.readiness = 'DB_SCHEMA_NOT_READY';
      }
    }
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    const code = /^[A-Z][A-Z0-9_]{2,80}$/.test(error?.message ?? '')
      ? error.message
      : 'RUNTIME_DATABASE_AUDIT_FAILED';
    console.log(
      JSON.stringify({
        event: 'runtime.database.audit',
        status: 'UNVERIFIED',
        code,
        sqlState: safeCode(error),
      }),
    );
    process.exitCode = 2;
  } finally {
    await pool?.end();
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
