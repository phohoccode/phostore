import { createHash } from 'node:crypto';
import type { Pool } from '@sumistore/database';

/** Session lock shared by bot processes on the same configured database. No token is stored. */
export async function pollingLock(pool: Pool, token: string): Promise<() => Promise<void>> {
  const key = createHash('sha256')
    .update(`p03:telegram:${token}`)
    .digest()
    .readBigInt64BE()
    .toString();
  const client = await pool.connect();
  try {
    const row = await client.query('SELECT pg_try_advisory_lock($1::bigint) AS acquired', [key]);
    if (!row.rows[0]?.acquired) throw new Error('TELEGRAM_CONSUMER_ALREADY_RUNNING');
  } catch (error) {
    client.release();
    throw error;
  }
  const lost = () => pool.emit('error', new Error('polling_lock_lost'));
  client.on('error', lost);
  return async () => {
    try {
      await client.query('SELECT pg_advisory_unlock($1::bigint)', [key]);
    } finally {
      client.removeListener('error', lost);
      client.release();
    }
  };
}
