/** Local PostgreSQL test isolation. Uses only a validated local target. */
import { loadEnvFile } from '@sumistore/config';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createLocalPool } from './pool.js';
export async function isolatedTestDatabase() {
  loadEnvFile();
  const bootstrap = createLocalPool();
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  await bootstrap.query(`CREATE SCHEMA ${schema}`);
  const pool = createLocalPool(process.env, { options: `-c search_path=${schema},public` });
  try {
    const dir = new URL('../../../supabase/migrations/', import.meta.url);
    for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort())
      await pool.query(await readFile(new URL(name, dir), 'utf8'));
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
