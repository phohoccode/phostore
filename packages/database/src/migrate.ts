import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadEnvFile } from '@sumistore/config';
import { createLocalPool } from './pool.js';
import { CHECKOUT_DRAFT_CHECKSUM, checkoutSchemaCompatibilitySql } from './checkout-schema.js';

loadEnvFile();
const pool = createLocalPool();
const migrationsDir = new URL('../../../supabase/migrations/', import.meta.url);
const knownHistoricalChecksums: Record<string, readonly string[]> = {
  // 0026 was applied to the local database before the final idempotency-only
  // normalization of the checked-in migration text. Preserve that recorded
  // checksum, but accept it only after the additive P17 schema is verified.
  '0026_p17_order_resolution.sql': [
    '1892268ea5909f0d712d9baa596ad4eb3eff8cc2e335b8f80e19ab5f53f606a0',
  ],
  '0046_checkout_safety.sql': [CHECKOUT_DRAFT_CHECKSUM],
};

async function historicalMigrationIsCompatible(
  client: {
    query: (text: string, values?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
  },
  name: string,
  checksum: string,
) {
  if (!knownHistoricalChecksums[name]?.includes(checksum)) return false;
  if (name === '0046_checkout_safety.sql')
    return (await client.query(checkoutSchemaCompatibilitySql)).rows[0]?.ok === true;
  const result = await client.query(`
    SELECT
      to_regclass('public.refund_requests') IS NOT NULL AS refund_requests,
      to_regclass('public.refund_request_events') IS NOT NULL AS refund_request_events,
      EXISTS(
        SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name='orders' AND column_name='order_resolution_state'
      ) AS order_resolution_state,
      EXISTS(
        SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name='refund_requests' AND column_name='revision'
      ) AS refund_revision
  `);
  const row = result.rows[0];
  return Boolean(
    row?.refund_requests &&
    row.refund_request_events &&
    row.order_resolution_state &&
    row.refund_revision,
  );
}

const client = await pool.connect();
try {
  await client.query('SELECT pg_advisory_lock(73100001)');
  await client.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const files = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
  for (const name of files) {
    const sql = await readFile(new URL(name, migrationsDir), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const applied = await client.query<{ checksum: string }>(
      'SELECT checksum FROM schema_migrations WHERE version=$1',
      [name],
    );
    if (applied.rows[0]) {
      if (applied.rows[0].checksum !== checksum) {
        if (!(await historicalMigrationIsCompatible(client, name, applied.rows[0].checksum)))
          throw new Error('MIGRATION_CHECKSUM_CHANGED');
        console.log(
          JSON.stringify({ migration: name, status: 'already_applied_historical_checksum' }),
        );
      } else console.log(JSON.stringify({ migration: name, status: 'already_applied' }));
      continue;
    }
    const body = sql.replace(/^\s*BEGIN;\s*/i, '').replace(/\s*COMMIT;\s*$/i, '');
    await client.query('BEGIN');
    try {
      await client.query(body);
      await client.query('INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)', [
        name,
        checksum,
      ]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    console.log(JSON.stringify({ migration: name, status: 'applied' }));
  }
  if (process.argv.includes('--seed')) {
    const seed = await readFile(new URL('../../../supabase/seed.sql', import.meta.url), 'utf8');
    await client.query(seed);
    console.log(JSON.stringify({ status: 'synthetic_seed_complete' }));
  }
  console.log(JSON.stringify({ status: 'local_migration_complete' }));
} finally {
  await client.query('SELECT pg_advisory_unlock(73100001)');
  client.release();
  await pool.end();
}
