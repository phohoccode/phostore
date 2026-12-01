import type { Pool, PoolClient } from 'pg';
import { SupplierError, SupplierHttpError } from '@sumistore/sumistore';
import {
  CatalogError,
  isCatalogSyncAlreadyRunningError,
  type SyncInput,
} from './sync-types.js';

export const CATALOG_SYNC_LOCK_ID = 73100002;
export type CatalogLogFields = Record<string, string | number | boolean | null | undefined>;

export function catalogLog(event: string, fields: CatalogLogFields): void {
  // Structured, bounded operational telemetry. Never include supplier payloads or credentials.
  console.info(JSON.stringify({ service: 'catalog-sync', event, ...fields }));
}

export async function acquireCatalogSyncSessionLock(client: PoolClient): Promise<boolean> {
  const locked = (
    await client.query('SELECT pg_try_advisory_lock($1,hashtext(current_schema())) AS locked', [
      CATALOG_SYNC_LOCK_ID,
    ])
  ).rows[0].locked as boolean;
  if (!locked) throw new CatalogError('SYNC_ALREADY_RUNNING');
  return true;
}

export async function assertNoQueuedCatalogWorkerJob(client: PoolClient): Promise<void> {
  if (
    (
      await client.query(
        "SELECT 1 FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state IN ('QUEUED','RUNNING') LIMIT 1",
      )
    ).rowCount
  ) {
    throw new CatalogError('SYNC_ALREADY_RUNNING');
  }
}

export async function failOrphanedCatalogRuns(client: PoolClient): Promise<void> {
  await client.query(
    "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code='PROCESS_INTERRUPTED',completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE status='RUNNING'",
  );
}

export async function insertCatalogSyncRun(
  client: PoolClient,
  input: SyncInput,
  actor: string,
  supplierId?: string,
): Promise<string> {
  let id: string;
  try {
    const query = supplierId
      ? [
          'INSERT INTO catalog_sync_runs(kind,actor_subject,trigger_source,supplier_id) VALUES($1,$2,$3,$4) RETURNING id',
          [input.kind, actor, input.trigger ?? 'manual', supplierId],
        ]
      : [
          'INSERT INTO catalog_sync_runs(kind,actor_subject,trigger_source) VALUES($1,$2,$3) RETURNING id',
          [input.kind, actor, input.trigger ?? 'manual'],
        ];
    id = (await client.query(query[0] as string, query[1] as unknown[])).rows[0].id as string;
  } catch (error) {
    if (isCatalogSyncAlreadyRunningError(error)) throw new CatalogError('SYNC_ALREADY_RUNNING');
    throw error;
  }
  await client.query(
    "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('CATALOG_SYNC_REQUESTED','catalog_sync_run',$1,$2,jsonb_build_object('kind',$3::text))",
    [id, actor, input.kind],
  );
  return id;
}

export function classifySyncErrorCode(error: unknown, signal: AbortSignal, shuttingDown: boolean): string {
  if (error instanceof SupplierHttpError || error instanceof SupplierError) {
    return `SUPPLIER_${(error instanceof SupplierError ? (error.legacyCode ?? error.code) : error.code).toUpperCase()}`;
  }
  if (error instanceof CatalogError) return error.code;
  const pgCode = (error as { code?: unknown }).code;
  if (pgCode === '57014') return 'DB_STATEMENT_TIMEOUT';
  if (pgCode === '55P03') return 'DB_LOCK_TIMEOUT';
  if (signal.aborted) return shuttingDown ? 'SYNC_ABORTED' : 'SYNC_TIMEOUT';
  return 'SYNC_INTERNAL_ERROR';
}

export async function releaseSyncClient(
  client: PoolClient,
  locked: boolean,
  discardClients: WeakSet<PoolClient>,
  releasedClients: WeakSet<PoolClient>,
  runId?: string,
): Promise<void> {
  if (releasedClients.has(client)) return;
  if (locked && !discardClients.has(client)) {
    try {
      const unlocked = await client.query(
        'SELECT pg_advisory_unlock($1,hashtext(current_schema())) AS unlocked',
        [CATALOG_SYNC_LOCK_ID],
      );
      if (unlocked.rows[0]?.unlocked !== true) throw new Error('LOCK_NOT_HELD');
    } catch {
      discardClients.add(client);
      catalogLog('cleanup.failed', {
        runId,
        phase: 'advisory.unlock',
        errorCode: 'UNLOCK_FAILED',
      });
    }
  }
  // A failed rollback/unlock must never return a possibly locked session to the pool.
  client.release(discardClients.has(client));
}

export async function markSyncRunFailed(
  pool: Pool,
  client: PoolClient,
  discardClients: WeakSet<PoolClient>,
  id: string,
  code: string,
): Promise<void> {
  const sql =
    "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code=$2,completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE id=$1 AND status='RUNNING'";
  try {
    if (discardClients.has(client)) throw new Error('CLIENT_UNUSABLE');
    await client.query(sql, [id, code]);
  } catch {
    try {
      await pool.query(sql, [id, code]);
      catalogLog('sync.status_recovered', { runId: id, errorCode: code });
    } catch {
      catalogLog('sync.status_failed', { runId: id, errorCode: code });
    }
  }
}

export async function readSyncRunStatus(pool: Pool, id: string): Promise<string | null> {
  try {
    const result = await pool.query<{ status: string }>(
      'SELECT status FROM catalog_sync_runs WHERE id=$1',
      [id],
    );
    return result.rows[0]?.status ?? null;
  } catch {
    catalogLog('sync.status_unavailable', { runId: id, errorCode: 'DB_UNAVAILABLE' });
    return null;
  }
}
