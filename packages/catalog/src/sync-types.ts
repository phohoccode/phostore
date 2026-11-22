import type { QueryResult, QueryResultRow } from 'pg';

/** Errors exposed by catalog APIs and workers. Kept in a dependency-free module so
 * adapters and persistence can share the contract without importing the façade. */
export class CatalogError extends Error {
  constructor(
    readonly code: string,
    readonly httpStatus = 409,
    readonly retryAfterMs = 0,
  ) {
    super(code);
  }
}

export function isCatalogSyncAlreadyRunningError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; constraint?: unknown };
  return candidate.code === '23505' && candidate.constraint === 'catalog_sync_one_running';
}

export type SyncInput = {
  kind: 'FULL' | 'PARTIAL' | 'PRODUCT' | 'BALANCE';
  productId?: string | undefined;
  search?: string | undefined;
  categoryId?: string | undefined;
  inStockOnly?: boolean | undefined;
  trigger?: 'manual' | 'scheduled' | 'startup' | undefined;
};

export type SyncPolicy = {
  batchSize: number;
  maxPages: number;
  timeoutMs: number;
  lowBalanceVnd: number;
  maxMissingBps: number;
};

export type CatalogTransaction = {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
};
