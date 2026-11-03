import { Pool, type PoolConfig, type QueryResultRow } from 'pg';

export function localDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.TEST_DATABASE_URL || env.LOCAL_DATABASE_URL;
  if (!url)
    throw new Error(
      'TEST_DATABASE_URL or LOCAL_DATABASE_URL is required; refusing DATABASE_URL for migrations/tests',
    );
  const parsed = new URL(url);
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
  const containerHosts = new Set(['postgres', 'db', 'database']);
  const allowContainerHost = env.LOCAL_DATABASE_ALLOW_NONLOOPBACK === 'true';
  const validHost =
    localHosts.has(parsed.hostname) || (allowContainerHost && containerHosts.has(parsed.hostname));
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !validHost)
    throw new Error('Refusing non-local PostgreSQL target');
  return url;
}

export function createLocalPool(
  env: NodeJS.ProcessEnv = process.env,
  extra: PoolConfig = {},
): Pool {
  return new Pool({ ...extra, connectionString: localDatabaseUrl(env), max: 8 });
}
export async function one<T extends QueryResultRow>(
  pool: Pool,
  text: string,
  values: unknown[] = [],
): Promise<T | null> {
  const result = await pool.query<T>(text, values);
  return result.rows[0] ?? null;
}
