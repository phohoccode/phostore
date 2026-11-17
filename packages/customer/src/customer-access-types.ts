import type { Pool, PoolClient, QueryResultRow } from 'pg';

export type AccessRow = QueryResultRow;
export type AccessTransaction = <T>(fn: (client: PoolClient) => Promise<T>) => Promise<T>;

export async function withAccessTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
