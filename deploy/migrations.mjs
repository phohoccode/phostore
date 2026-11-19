import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
export const migrationDirectory = new URL('../supabase/migrations/', import.meta.url);
const historical0026 = '1892268ea5909f0d712d9baa596ad4eb3eff8cc2e335b8f80e19ab5f53f606a0';
function selectMigrations(migrations, options = {}) {
  const until = options.until;
  if (until === undefined) return migrations;
  if (typeof until !== 'string' || !/^[0-9]{4}_[a-z0-9_]+\.sql$/.test(until))
    throw new Error('MIGRATION_BOUNDARY_INVALID');
  const boundary = migrations.findIndex((migration) => migration.version === until);
  if (boundary < 0) throw new Error('MIGRATION_BOUNDARY_UNKNOWN');
  return migrations.filter((migration) => migration.version <= until);
}
function identifier(schema) {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(schema)) throw new Error('MIGRATION_SCHEMA_INVALID');
  return '"' + schema + '"';
}
export async function inspectMigrations(client, schema = 'public', directory = migrationDirectory) {
  const quoted = identifier(schema);
  const exists = (
    await client.query('SELECT to_regclass($1) IS NOT NULL AS present', [
      quoted + '.schema_migrations',
    ])
  ).rows[0].present;
  let rows = [];
  if (exists)
    rows = (
      await client.query(
        'SELECT version,checksum FROM ' + quoted + '.schema_migrations ORDER BY version',
      )
    ).rows;
  if (!rows.length) {
    // Supabase CLI/Dashboard history is authoritative until adopt-supabase-ledger
    // has independently matched every native migration to this repository. Never
    // treat a populated native ledger as an empty application ledger.
    const native = (
      await client.query(
        "SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS present",
      )
    ).rows[0]?.present;
    if (native) {
      await client.query(
        'SELECT version,name FROM supabase_migrations.schema_migrations ORDER BY version',
      );
      throw new Error('MIGRATION_NATIVE_LEDGER_REVIEW_REQUIRED');
    }
  }
  const files = (await readdir(directory)).filter((n) => n.endsWith('.sql')).sort();
  if (rows.some((r) => !files.includes(r.version))) throw new Error('MIGRATION_HISTORY_AHEAD');
  let pendingSeen = false;
  const migrations = [];
  for (const version of files) {
    const sql = await readFile(new URL(version, directory), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const applied = rows.find((r) => r.version === version);
    if (applied && pendingSeen) throw new Error('MIGRATION_HISTORY_GAP');
    if (!applied) pendingSeen = true;
    let status = applied ? 'APPLIED' : 'PENDING';
    if (applied && applied.checksum !== checksum) {
      if (version !== '0026_p17_order_resolution.sql' || applied.checksum !== historical0026)
        throw new Error('MIGRATION_CHECKSUM_CHANGED');
      const compatibility = (
        await client.query(
          "SELECT to_regclass($1) IS NOT NULL AND to_regclass($2) IS NOT NULL AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=$3 AND table_name='orders' AND column_name='order_resolution_state') AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=$3 AND table_name='refund_requests' AND column_name='revision') AS ok",
          [quoted + '.refund_requests', quoted + '.refund_request_events', schema],
        )
      ).rows[0].ok;
      if (!compatibility) throw new Error('MIGRATION_HISTORICAL_SCHEMA_INCOMPATIBLE');
      status = 'APPLIED_HISTORICAL';
    }
    migrations.push({ version, checksum, status });
  }
  return {
    schema,
    migrations,
    pending: migrations.filter((m) => m.status === 'PENDING').map((m) => m.version),
  };
}
export async function migrationPlan(
  pool,
  schema = 'public',
  directory = migrationDirectory,
  options = {},
) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN READ ONLY');
    const result = await inspectMigrations(c, schema, directory);
    await c.query('COMMIT');
    const selected = selectMigrations(result.migrations, options);
    return {
      ...result,
      migrations: selected,
      pending: selected.filter((m) => m.status === 'PENDING').map((m) => m.version),
    };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
export async function applyMigrations(
  pool,
  schema = 'public',
  directory = migrationDirectory,
  options = {},
) {
  const quoted = identifier(schema),
    c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(73100001)');
    // Re-read under the same session lock. No reset, seed or checksum updates.
    const plan = await inspectMigrations(c, schema, directory);
    const selected = selectMigrations(plan.migrations, options);
    await c.query(
      'CREATE TABLE IF NOT EXISTS ' +
        quoted +
        '.schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const m of selected.filter((m) => m.status === 'PENDING')) {
      const sql = await readFile(new URL(m.version, directory), 'utf8');
      await c.query('BEGIN');
      try {
        await c.query("SELECT set_config('search_path',$1,true)", [quoted + ',public']);
        await c.query(sql.replace(/^\s*BEGIN;\s*/i, '').replace(/\s*COMMIT;\s*$/i, ''));
        await c.query(
          'INSERT INTO ' + quoted + '.schema_migrations(version,checksum) VALUES($1,$2)',
          [m.version, m.checksum],
        );
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      }
    }
    return {
      applied: selected.filter((m) => m.status === 'PENDING').map((m) => m.version),
      remainingPending: plan.pending.filter((version) => !selected.some((m) => m.version === version)),
    };
  } finally {
    await c.query('SELECT pg_advisory_unlock(73100001)').catch(() => {});
    c.release();
  }
}
