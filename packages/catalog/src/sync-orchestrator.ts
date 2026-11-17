import type { PoolClient, QueryConfig, QueryResult, QueryResultRow } from 'pg';
import { CatalogError, type CatalogTransaction } from './sync-types.js';

export function createSyncTransaction(client: PoolClient, deadline: number, signal: AbortSignal): CatalogTransaction {
  const remaining = () => {
    signal.throwIfAborted();
    const milliseconds = deadline - Date.now();
    if (milliseconds <= 0) throw new CatalogError('SYNC_TIMEOUT');
    return milliseconds;
  };
  return {
    async query<T extends QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<T>> {
      const budget = remaining();
      const configure: QueryConfig & { query_timeout: number } = {
        text: "SELECT set_config('statement_timeout',$1,true), set_config('lock_timeout',$2,true)",
        values: [`${budget}ms`, `${Math.min(5000, Math.max(1, Math.floor(budget * 0.8)))}ms`],
        query_timeout: budget + 1000,
      };
      await client.query(configure);
      const statement: QueryConfig & { query_timeout: number } = { text, ...(values ? { values } : {}), query_timeout: remaining() + 1000 };
      return client.query<T>(statement);
    },
  };
}

export async function updateSyncProgress(
  client: PoolClient,
  id: string,
  page: number,
  productsSeen: number,
  categoriesSeen: number,
  deadline: number,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const budget = deadline - Date.now();
  if (budget <= 0) throw new CatalogError('SYNC_TIMEOUT');
  const lockTimeout = Math.min(5000, Math.max(1, Math.floor(budget * 0.8)));
  const query: QueryConfig & { query_timeout: number } = {
    text: `WITH settings AS MATERIALIZED (SELECT set_config('statement_timeout',$5,true), set_config('lock_timeout',$6,true))
           UPDATE catalog_sync_runs r SET pages=$2,products_seen=$3,categories_seen=$4,heartbeat_at=now() FROM settings WHERE r.id=$1`,
    values: [id, page, productsSeen, categoriesSeen, `${budget}ms`, `${lockTimeout}ms`],
    query_timeout: budget + 1000,
  };
  await client.query(query);
  signal.throwIfAborted();
}
