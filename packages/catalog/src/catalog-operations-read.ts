import type { Pool } from 'pg';
import type { CatalogSyncRunDto, CatalogWalletDto } from '@sumistore/contracts';
import { iso, safeMoney } from './catalog-product-model.js';

/** Read-only operational snapshots; no catalog product or publication decisions. */
export class CatalogOperationsRead {
  constructor(
    private readonly pool: Pick<Pool, 'query'>,
    private readonly policy: { lowBalanceVnd: number; maxAgeSeconds: number },
  ) {}
  async wallet(): Promise<CatalogWalletDto> {
    const [snapshotResult, failureResult] = await Promise.all([
      this.pool.query(
        "SELECT amount_vnd,checked_at FROM supplier_balance_snapshots WHERE source='SUMISTORE' ORDER BY checked_at DESC LIMIT 1",
      ),
      this.pool.query(
        "SELECT status,error_code,started_at FROM catalog_sync_runs WHERE kind='BALANCE' AND (supplier_id='sumistore' OR supplier_id IS NULL) ORDER BY started_at DESC LIMIT 1",
      ),
    ]);
    const row = snapshotResult.rows[0];
    const failure = failureResult.rows[0];
    return {
      lastAttemptAt: failure?.started_at ? iso(failure.started_at) : null,
      refreshAvailableAt: failure?.started_at
        ? new Date(new Date(failure.started_at).getTime() + 10000).toISOString()
        : null,
      supplierBalanceVnd: row ? safeMoney(row.amount_vnd) : null,
      supplierBalanceCheckedAt: row ? iso(row.checked_at) : null,
      lowBalanceThresholdVnd: this.policy.lowBalanceVnd,
      isLowBalance: row ? Number(row.amount_vnd) < this.policy.lowBalanceVnd : null,
      freshness: !row
        ? 'UNKNOWN'
        : failure?.status === 'FAILED' ||
            Date.now() - new Date(row.checked_at).getTime() > this.policy.maxAgeSeconds * 1000
          ? 'STALE'
          : 'FRESH',
      lastErrorCode: failure?.error_code ?? null,
      recentTransactions: [],
    };
  }
  async runs(id?: string, excludeBalance = false): Promise<CatalogSyncRunDto[]> {
    return this.readRuns(id, excludeBalance, 50);
  }
  private async readRuns(
    id: string | undefined,
    excludeBalance: boolean,
    limit: 1 | 50,
  ): Promise<CatalogSyncRunDto[]> {
    const rows = await this.pool.query(
      `SELECT id,kind,status,started_at,completed_at,pages,products_seen,products_written,
        categories_seen,unavailable_count,error_code,duration_ms,trigger_source,
        inserted_count,updated_count,unchanged_count,failed_count
       FROM catalog_sync_runs
       WHERE ($1::uuid IS NULL OR id=$1) AND (NOT $2::boolean OR kind<>'BALANCE')
       ORDER BY started_at DESC LIMIT $3`,
      [id ?? null, excludeBalance, limit],
    );
    return rows.rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      startedAt: iso(r.started_at),
      completedAt: r.completed_at ? iso(r.completed_at) : null,
      pages: r.pages,
      productsSeen: r.products_seen,
      productsWritten: r.products_written,
      categoriesSeen: r.categories_seen,
      unavailableCount: r.unavailable_count,
      errorCode: r.error_code,
      durationMs: r.duration_ms,
      trigger: r.trigger_source ?? 'manual',
      insertedCount: r.inserted_count ?? 0,
      updatedCount: r.updated_count ?? 0,
      unchangedCount: r.unchanged_count ?? 0,
      failedCount: r.failed_count ?? 0,
    }));
  }
  async health() {
    const [successResult, latestRuns] = await Promise.all([
      this.pool.query(
        "SELECT max(completed_at) AS last_success_at FROM catalog_sync_runs WHERE kind='FULL' AND status='SUCCEEDED'",
      ),
      this.readRuns(undefined, true, 1),
    ]);
    const r = successResult.rows[0];
    const latest = latestRuns.find((run) => run.kind !== 'BALANCE') ?? null;
    const last = r.last_success_at ? iso(r.last_success_at) : null;
    return {
      botHealth: 'UNKNOWN' as const,
      supplierHealth: !last
        ? 'UNKNOWN'
        : latest?.status === 'FAILED' ||
            Date.now() - new Date(last).getTime() > this.policy.maxAgeSeconds * 1000
          ? 'DEGRADED'
          : 'ONLINE',
      lastSuccessfulSyncAt: last,
      latestRun: latest,
    };
  }
}
