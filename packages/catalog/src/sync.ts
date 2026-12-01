import type { Pool, PoolClient } from 'pg';
import { SupplierHttpError, type CatalogSource } from '@sumistore/sumistore';

export { CatalogError } from './sync-types.js';
export type { SyncInput, SyncPolicy, CatalogTransaction } from './sync-types.js';
import { CatalogError, type SyncInput, type SyncPolicy } from './sync-types.js';
import { CatalogSupplierAdapter } from './supplier-adapter.js';
import { CatalogSyncPersistence } from './sync-persistence.js';
import { createSyncTransaction, updateSyncProgress } from './sync-orchestrator.js';
import {
  CATALOG_SYNC_LOCK_ID,
  acquireCatalogSyncSessionLock,
  assertNoQueuedCatalogWorkerJob,
  catalogLog,
  classifySyncErrorCode,
  failOrphanedCatalogRuns,
  insertCatalogSyncRun,
  markSyncRunFailed,
  readSyncRunStatus,
  releaseSyncClient,
} from './sync-run-lock.js';

export class CatalogSync {
  private readonly active = new Set<Promise<void>>();
  private readonly abort = new AbortController();
  private readonly discardClients = new WeakSet<PoolClient>();
  private readonly releasedClients = new WeakSet<PoolClient>();
  private readonly supplier: CatalogSupplierAdapter;
  private readonly persistence: CatalogSyncPersistence;

  constructor(
    private readonly pool: Pool,
    source: CatalogSource,
    private readonly policy: SyncPolicy,
    private readonly durable = false,
  ) {
    this.supplier = new CatalogSupplierAdapter(source, policy);
    this.persistence = new CatalogSyncPersistence(policy);
    if (
      !Number.isInteger(policy.batchSize) ||
      policy.batchSize < 1 ||
      policy.batchSize > 100 ||
      !Number.isInteger(policy.maxPages) ||
      policy.maxPages < 1 ||
      policy.maxPages > 1000 ||
      policy.timeoutMs < 1 ||
      policy.timeoutMs > 3600000 ||
      policy.maxMissingBps < 0 ||
      policy.maxMissingBps > 10000
    )
      throw new Error('Invalid catalog policy');
  }

  async start(input: SyncInput, actor: string): Promise<string> {
    if (
      input.kind === 'FULL' &&
      (input.search || input.categoryId || input.inStockOnly || input.productId)
    )
      throw new CatalogError('FULL_FILTERS_FORBIDDEN', 400);
    if (input.kind === 'PRODUCT' && !input.productId)
      throw new CatalogError('PRODUCT_ID_REQUIRED', 400);
    if (this.abort.signal.aborted) throw new CatalogError('SYNC_SHUTTING_DOWN', 503);
    if (this.durable) return this.enqueue(input, actor);

    const client = await this.pool.connect();
    let locked = false;
    try {
      locked = await acquireCatalogSyncSessionLock(client);
      await assertNoQueuedCatalogWorkerJob(client);
      await failOrphanedCatalogRuns(client);
      const id = await insertCatalogSyncRun(client, input, actor);
      const task = this.execute(client, id, input).finally(() =>
        releaseSyncClient(client, true, this.discardClients, this.releasedClients, id),
      );
      this.active.add(task);
      void task.finally(() => this.active.delete(task)).catch(() => {});
      return id;
    } catch (error) {
      await releaseSyncClient(client, locked, this.discardClients, this.releasedClients);
      throw error;
    }
  }

  private async enqueue(input: SyncInput, actor: string): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const locked = (
        await client.query(
          'SELECT pg_try_advisory_xact_lock($1,hashtext(current_schema())) AS locked',
          [CATALOG_SYNC_LOCK_ID],
        )
      ).rows[0].locked;
      if (!locked) throw new CatalogError('SYNC_ALREADY_RUNNING');
      await assertNoQueuedCatalogWorkerJob(client);
      // The advisory lock proves no direct executor is alive. Preserve durable
      // jobs above, and recover only an orphan left by the former API process.
      await failOrphanedCatalogRuns(client);
      const id = await insertCatalogSyncRun(client, input, actor);
      await client.query(
        "INSERT INTO worker_jobs(kind,dedupe_key,payload) VALUES('CATALOG_SYNC',$1,$2::jsonb)",
        [`catalog:${id}`, JSON.stringify({ runId: id, input })],
      );
      await client.query('COMMIT');
      return id;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        this.discardClients.add(client);
        catalogLog('cleanup.failed', { phase: 'queue.rollback', errorCode: 'ROLLBACK_FAILED' });
      });
      throw error;
    } finally {
      await releaseSyncClient(client, false, this.discardClients, this.releasedClients);
    }
  }

  /** Worker executes an already persisted job. A committed snapshot is never replayed. */
  async executeQueued(id: string, input: SyncInput): Promise<void> {
    const client = await this.pool.connect();
    let locked = false;
    try {
      locked = await acquireCatalogSyncSessionLock(client);
      const row = (await client.query('SELECT status FROM catalog_sync_runs WHERE id=$1', [id]))
        .rows[0];
      if (!row) throw new CatalogError('SYNC_RUN_NOT_FOUND', 404);
      if (row.status === 'RUNNING') await this.execute(client, id, input);
    } finally {
      await releaseSyncClient(client, locked, this.discardClients, this.releasedClients, id);
    }
  }

  async drain(): Promise<void> {
    await Promise.all([...this.active]);
  }

  /** Manual wallet check: reuse BALANCE persistence without depending on a worker. */
  async refreshBalance(actor: string): Promise<void> {
    const task = this.refreshBalanceNow(actor);
    this.active.add(task);
    try {
      await task;
    } finally {
      this.active.delete(task);
    }
  }

  private async refreshBalanceNow(actor: string): Promise<void> {
    if (this.abort.signal.aborted) throw new CatalogError('SYNC_SHUTTING_DOWN', 503);
    const client = await this.pool.connect();
    let locked = false;
    try {
      locked = await acquireCatalogSyncSessionLock(client);
      await assertNoQueuedCatalogWorkerJob(client);
      // Shared DB cooldown also covers another API process and failed requests.
      const cooldown = (
        await client.query(
          `SELECT extract(epoch FROM (started_at+interval '10 seconds'-clock_timestamp()))*1000 AS remaining
         FROM catalog_sync_runs WHERE kind='BALANCE' AND started_at > clock_timestamp()-interval '10 seconds'
         ORDER BY started_at DESC LIMIT 1`,
        )
      ).rows[0];
      if (cooldown)
        throw new CatalogError(
          'WALLET_REFRESH_RATE_LIMITED',
          429,
          Math.max(1, Math.ceil(Number(cooldown.remaining))),
        );
      // Holding the same lock as the worker proves any unqueued RUNNING row is orphaned.
      await failOrphanedCatalogRuns(client);
      const id = await insertCatalogSyncRun(client, { kind: 'BALANCE', trigger: 'manual' }, actor, 'sumistore');
      await this.execute(client, id, { kind: 'BALANCE' }, Math.min(this.policy.timeoutMs, 20000));
      const run = (
        await client.query('SELECT status,error_code FROM catalog_sync_runs WHERE id=$1', [id])
      ).rows[0];
      if (run?.status !== 'SUCCEEDED')
        throw new CatalogError(
          run?.error_code ?? 'SUPPLIER_BALANCE_REFRESH_FAILED',
          ['SUPPLIER_TIMEOUT', 'SYNC_ABORTED', 'SYNC_TIMEOUT'].includes(run?.error_code)
            ? 504
            : 502,
        );
    } finally {
      await releaseSyncClient(client, locked, this.discardClients, this.releasedClients);
    }
  }

  async close(): Promise<void> {
    this.abort.abort();
    await this.drain();
  }

  private async execute(
    client: PoolClient,
    id: string,
    input: SyncInput,
    timeoutMs = this.policy.timeoutMs,
  ): Promise<void> {
    const signal = AbortSignal.any([this.abort.signal, AbortSignal.timeout(timeoutMs)]);
    const deadline = Date.now() + timeoutMs;
    const startedAt = Date.now();
    const abortReason = () => (this.abort.signal.aborted ? 'shutdown' : 'deadline');
    const transaction = createSyncTransaction(client, deadline, signal);
    let inTransaction = false;
    let commitAttempted = false;
    try {
      if (input.kind === 'BALANCE') {
        catalogLog('phase.start', { runId: id, kind: input.kind, phase: 'supplier.balance' });
        const supplierStarted = Date.now();
        const balance = await this.supplier.balance(signal);
        catalogLog('phase.end', {
          runId: id,
          kind: input.kind,
          phase: 'supplier.balance',
          elapsedMs: Date.now() - supplierStarted,
        });
        if (!Number.isSafeInteger(balance) || balance < 0)
          throw new SupplierHttpError(0, 'invalid_schema');
        signal.throwIfAborted();
        const txStarted = Date.now();
        await client.query('BEGIN');
        inTransaction = true;
        catalogLog('phase.end', {
          runId: id,
          kind: input.kind,
          phase: 'db.transaction.begin',
          elapsedMs: Date.now() - txStarted,
          remainingMs: Math.max(0, deadline - Date.now()),
        });
        await transaction.query(
          "INSERT INTO supplier_balance_snapshots(amount_vnd,threshold_vnd,source,sync_run_id) VALUES($1,$2,'SUMISTORE',$3)",
          [balance, this.policy.lowBalanceVnd, id],
        );
      } else {
        catalogLog('phase.start', { runId: id, kind: input.kind, phase: 'supplier.snapshot' });
        const snapshot = await this.supplier.snapshot(
          input as Exclude<SyncInput, { kind: 'BALANCE' }>,
          signal,
          async (page, productsSeen, categoriesSeen) => {
            const progressStarted = Date.now();
            await updateSyncProgress(
              client,
              id,
              page,
              productsSeen,
              categoriesSeen,
              deadline,
              signal,
            );
            catalogLog('phase.end', {
              runId: id,
              kind: input.kind,
              phase: 'db.progress',
              page,
              elapsedMs: Date.now() - progressStarted,
              productsSeen,
            });
          },
        );
        const { products, categories } = snapshot;
        catalogLog('phase.end', {
          runId: id,
          kind: input.kind,
          phase: 'supplier.snapshot',
          productsSeen: products.length,
          categoriesSeen: categories.length,
        });
        signal.throwIfAborted();
        const txStarted = Date.now();
        await client.query('BEGIN');
        inTransaction = true;
        catalogLog('phase.end', {
          runId: id,
          kind: input.kind,
          phase: 'db.transaction.begin',
          elapsedMs: Date.now() - txStarted,
          remainingMs: Math.max(0, deadline - Date.now()),
        });
        await this.persistence.persist(transaction, id, products, categories, input.kind, signal);
      }
      signal.throwIfAborted();
      catalogLog('phase.start', { runId: id, kind: input.kind, phase: 'db.finalize' });
      await transaction.query(
        "UPDATE catalog_sync_runs SET status='SUCCEEDED',completed_at=clock_timestamp(),heartbeat_at=now(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE id=$1",
        [id],
      );
      const commitStarted = Date.now();
      commitAttempted = true;
      await transaction.query('COMMIT');
      inTransaction = false;
      catalogLog('phase.end', {
        runId: id,
        kind: input.kind,
        phase: 'commit',
        commitMs: Date.now() - commitStarted,
        elapsedMs: Date.now() - startedAt,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      if (inTransaction) {
        await client.query('ROLLBACK').catch(() => {
          this.discardClients.add(client);
          // Release transaction/row locks before status recovery on another connection.
          client.release(true);
          this.releasedClients.add(client);
          catalogLog('phase.error', {
            runId: id,
            kind: input.kind,
            phase: 'rollback',
            errorCode: 'ROLLBACK_FAILED',
          });
        });
        catalogLog('phase.end', {
          runId: id,
          kind: input.kind,
          phase: 'rollback',
          elapsedMs: Date.now() - startedAt,
        });
      }
      // COMMIT can be acknowledged ambiguously if the pooler connection drops.
      // Read the durable row before writing FAILED so a committed snapshot is never replayed.
      const observedStatus = commitAttempted ? await readSyncRunStatus(this.pool, id) : null;
      if (observedStatus === 'SUCCEEDED') {
        catalogLog('commit.uncertain', {
          runId: id,
          kind: input.kind,
          durationMs: Date.now() - startedAt,
        });
        return;
      }
      const code = classifySyncErrorCode(error, signal, this.abort.signal.aborted);
      catalogLog('sync.failed', {
        runId: id,
        kind: input.kind,
        errorCode: code,
        abortReason: signal.aborted ? abortReason() : undefined,
        durationMs: Date.now() - startedAt,
      });
      await markSyncRunFailed(this.pool, client, this.discardClients, id, code);
    }
  }
}
