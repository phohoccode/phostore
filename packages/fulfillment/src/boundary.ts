import type { Pool } from 'pg';
import { localDatabaseUrl } from '@sumistore/database';
/** Validate the client's actual connection target. Docker reports a bridge IP server-side. */
export async function assertIsolatedTestPool(pool: Pool, query: Pick<Pool, 'query'> = pool) {
  const url = localDatabaseUrl({ TEST_DATABASE_URL: pool.options.connectionString });
  if ([...new URL(url).searchParams.keys()].length)
    throw new Error('P05_TEST_CONNECTION_OPTIONS_FORBIDDEN');
  const r = (await query.query('SELECT current_schema() schema')).rows[0]!;
  if (!/^test_[a-f0-9]{32}$/.test(r.schema))
    throw new Error('P05_ISOLATED_LOOPBACK_SCHEMA_REQUIRED');
}
