/** Local PostgreSQL test isolation. Uses only a validated local target. */
import { loadEnvFile } from '@sumistore/config';
import { randomUUID, createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createLocalPool } from './pool.js';
export async function isolatedTestDatabase(options: { throughMigration?: string } = {}) {
  loadEnvFile();
  const bootstrap = createLocalPool();
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  await bootstrap.query(`CREATE SCHEMA ${schema}`);
  const pool = createLocalPool(process.env, { options: `-c search_path=${schema},public` });
  try {
    const dir = new URL('../../../supabase/migrations/', import.meta.url);
    await pool.query(
      'CREATE TABLE schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const name of (await readdir(dir))
      .filter(
        (n) => n.endsWith('.sql') && (!options.throughMigration || n <= options.throughMigration),
      )
      .sort()) {
      const sql = await readFile(new URL(name, dir), 'utf8');
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)', [
        name,
        createHash('sha256').update(sql).digest('hex'),
      ]);
    }
    return {
      pool,
      schema,
      async close() {
        await pool.end();
        await bootstrap.query(`DROP SCHEMA ${schema} CASCADE`);
        await bootstrap.end();
      },
    };
  } catch (error) {
    await pool.end();
    await bootstrap.query(`DROP SCHEMA ${schema} CASCADE`);
    await bootstrap.end();
    throw error;
  }
}
