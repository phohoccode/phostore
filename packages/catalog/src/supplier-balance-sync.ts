import type { Pool } from 'pg';
import { CatalogError, isCatalogSyncAlreadyRunningError } from './sync-types.js';

export type SupplierBalanceSource = {
  supplierId: string;
  refresh: () => Promise<number>;
};

export type SupplierBalanceRefreshResult = {
  supplierId: string;
  status: 'SUCCEEDED' | 'FAILED';
  errorCode: string | null;
};

const sourceName = (supplierId: string): string => supplierId.trim().toUpperCase();

function boundedErrorCode(error: unknown): string {
  const value = error instanceof Error ? error.message : '';
  return /^[A-Z0-9_:-]{1,80}$/.test(value) ? value : 'SUPPLIER_BALANCE_REFRESH_FAILED';
}

/**
 * Refreshes every configured supplier balance in one scheduler cycle.
 * Each supplier gets its own durable BALANCE run so a failed source cannot
 * make a successful source look stale in the admin wallet projection.
 */
export class SupplierBalanceSync {
  constructor(
    private readonly pool: Pool,
    private readonly sources: readonly SupplierBalanceSource[],
    private readonly thresholdVnd: number,
  ) {}

  async refreshAll(actor = 'system:balance-scheduler'): Promise<SupplierBalanceRefreshResult[]> {
    const client = await this.pool.connect();
    let locked = false;
    try {
      locked =
        (
          await client.query(
            'SELECT pg_try_advisory_lock($1,hashtext(current_schema())) AS locked',
            [73100002],
          )
        ).rows[0]?.locked === true;
      if (!locked) throw new Error('SUPPLIER_BALANCE_SYNC_ALREADY_RUNNING');

      await client.query(
        `UPDATE catalog_sync_runs SET status='FAILED',error_code='PROCESS_INTERRUPTED',
         failed_count=1,completed_at=clock_timestamp(),
         duration_ms=LEAST(2147483647,GREATEST(0,extract(epoch FROM (clock_timestamp()-started_at))*1000))::integer
         WHERE kind='BALANCE' AND status='RUNNING'`,
      );

      const results: SupplierBalanceRefreshResult[] = [];
      for (const source of this.sources) {
        const id = sourceName(source.supplierId);
        if (!/^[A-Z][A-Z0-9_-]{1,63}$/.test(id)) {
          results.push({
            supplierId: source.supplierId,
            status: 'FAILED',
            errorCode: 'SUPPLIER_ID_INVALID',
          });
          continue;
        }
        let run: { id: string; started_at: Date | string };
        try {
          run = (
            await client.query(
              `INSERT INTO catalog_sync_runs(kind,actor_subject,trigger_source,supplier_id)
               VALUES('BALANCE',$1,'scheduled',$2) RETURNING id,started_at`,
              [actor, source.supplierId],
            )
          ).rows[0] as { id: string; started_at: Date | string };
        } catch (error) {
          if (isCatalogSyncAlreadyRunningError(error))
            throw new CatalogError('SYNC_ALREADY_RUNNING');
          throw error;
        }
        const started = new Date(run.started_at).getTime();
        try {
          const amount = await source.refresh();
          if (!Number.isSafeInteger(amount) || amount < 0)
            throw new Error('SUPPLIER_INVALID_SCHEMA');
          await client.query('BEGIN');
          await client.query(
            `INSERT INTO supplier_balance_snapshots(amount_vnd,threshold_vnd,source,sync_run_id)
             VALUES($1,$2,$3,$4)`,
            [amount, this.thresholdVnd, id, run.id],
          );
          await client.query(
            `UPDATE catalog_sync_runs SET status='SUCCEEDED',completed_at=clock_timestamp(),
             duration_ms=LEAST(2147483647,GREATEST(0,extract(epoch FROM (clock_timestamp()-started_at))*1000))::integer
             WHERE id=$1`,
            [run.id],
          );
          await client.query('COMMIT');
          results.push({ supplierId: source.supplierId, status: 'SUCCEEDED', errorCode: null });
        } catch (error) {
          await client.query('ROLLBACK').catch(() => {});
          const errorCode = boundedErrorCode(error);
          await client.query(
            `UPDATE catalog_sync_runs SET status='FAILED',error_code=$2,failed_count=1,
             completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,GREATEST(0,$3))::integer
             WHERE id=$1`,
            [run.id, errorCode, Math.max(0, Date.now() - started)],
          );
          results.push({ supplierId: source.supplierId, status: 'FAILED', errorCode });
        }
      }
      return results;
    } finally {
      if (locked)
        await client
          .query('SELECT pg_advisory_unlock($1,hashtext(current_schema()))', [73100002])
          .catch(() => {});
      client.release();
    }
  }
}
