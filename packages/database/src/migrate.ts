import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadEnvFile } from '@sumistore/config';
import { createLocalPool } from './pool.js';

loadEnvFile();
const pool = createLocalPool();
const migrationsDir = new URL('../../../supabase/migrations/', import.meta.url);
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
      if (applied.rows[0].checksum !== checksum) throw new Error('MIGRATION_CHECKSUM_CHANGED');
      console.log(JSON.stringify({ migration: name, status: 'already_applied' }));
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
