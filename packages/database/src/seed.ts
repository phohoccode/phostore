import { readFile } from 'node:fs/promises';
import { loadEnvFile } from '@sumistore/config';
import { createLocalPool } from './pool.js';

loadEnvFile();
const pool = createLocalPool();
try {
  const sql = await readFile(new URL('../../../supabase/seed.sql', import.meta.url), 'utf8');
  await pool.query(sql);
  console.log(JSON.stringify({ status: 'local_seed_complete' }));
} finally {
  await pool.end();
}
