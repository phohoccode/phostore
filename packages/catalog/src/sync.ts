import { createHash } from 'node:crypto';
import type { Pool, PoolClient, QueryConfig, QueryResult, QueryResultRow } from 'pg';
import {
  SupplierHttpError,
  SupplierError,
  type CatalogSource,
  type CatalogProduct,
  type CatalogCategory,
  type ProductQuery,
} from '@sumistore/sumistore';

export class CatalogError extends Error {
  constructor(
    readonly code: string,
    readonly httpStatus = 409,
    readonly retryAfterMs = 0,
  ) {
    super(code);
  }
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
const lockId = 73100002;
type CatalogLogFields = Record<string, string | number | boolean | null | undefined>;
type CatalogTransaction = {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
};
function catalogLog(event: string, fields: CatalogLogFields): void {
  // Structured, bounded operational telemetry. Never include supplier payloads or credentials.
  console.info(JSON.stringify({ service: 'catalog-sync', event, ...fields }));
}
export class CatalogSync {
  private readonly active = new Set<Promise<void>>();
  private readonly abort = new AbortController();
  private readonly discardClients = new WeakSet<PoolClient>();
  private readonly releasedClients = new WeakSet<PoolClient>();
  constructor(
    private readonly pool: Pool,
    private readonly source: CatalogSource,
    private readonly policy: SyncPolicy,
    private readonly durable = false,
  ) {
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
      locked = (
        await client.query('SELECT pg_try_advisory_lock($1,hashtext(current_schema())) AS locked', [
          lockId,
        ])
      ).rows[0].locked as boolean;
      if (!locked) throw new CatalogError('SYNC_ALREADY_RUNNING');
      if (
        (
          await client.query(
            "SELECT 1 FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state IN ('QUEUED','RUNNING') LIMIT 1",
          )
        ).rowCount
      )
        throw new CatalogError('SYNC_ALREADY_RUNNING');
      await client.query(
        "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code='PROCESS_INTERRUPTED',completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE status='RUNNING'",
      );
      const row = (
        await client.query(
          'INSERT INTO catalog_sync_runs(kind,actor_subject,trigger_source) VALUES($1,$2,$3) RETURNING id',
          [input.kind, actor, input.trigger ?? 'manual'],
        )
      ).rows[0];
      const id = row.id as string;
      await client.query(
        "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('CATALOG_SYNC_REQUESTED','catalog_sync_run',$1,$2,jsonb_build_object('kind',$3::text))",
        [id, actor, input.kind],
      );
      const task = this.execute(client, id, input).finally(async () => {
        await this.releaseClient(client, true, id);
      });
      this.active.add(task);
      void task.finally(() => this.active.delete(task)).catch(() => {});
      return id;
    } catch (error) {
      await this.releaseClient(client, locked);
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
          [lockId],
        )
      ).rows[0].locked;
      if (
        !locked ||
        (
          await client.query(
            "SELECT 1 FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state IN ('QUEUED','RUNNING') LIMIT 1",
          )
        ).rowCount
      )
        throw new CatalogError('SYNC_ALREADY_RUNNING');
      // The advisory lock proves no direct executor is alive. Preserve durable
      // jobs above, and recover only an orphan left by the former API process.
      await client.query(
        "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code='PROCESS_INTERRUPTED',completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE status='RUNNING'",
      );
      const id = (
        await client.query(
          'INSERT INTO catalog_sync_runs(kind,actor_subject,trigger_source) VALUES($1,$2,$3) RETURNING id',
          [input.kind, actor, input.trigger ?? 'manual'],
        )
      ).rows[0].id as string;
      await client.query(
        "INSERT INTO worker_jobs(kind,dedupe_key,payload) VALUES('CATALOG_SYNC',$1,$2::jsonb)",
        [`catalog:${id}`, JSON.stringify({ runId: id, input })],
      );
      await client.query(
        "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('CATALOG_SYNC_REQUESTED','catalog_sync_run',$1,$2,jsonb_build_object('kind',$3::text))",
        [id, actor, input.kind],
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
      await this.releaseClient(client, false);
    }
  }
  /** Worker executes an already persisted job. A committed snapshot is never replayed. */
  async executeQueued(id: string, input: SyncInput): Promise<void> {
    const client = await this.pool.connect();
    let locked = false;
    try {
      locked = (
        await client.query('SELECT pg_try_advisory_lock($1,hashtext(current_schema())) AS locked', [
          lockId,
        ])
      ).rows[0].locked as boolean;
      if (!locked) throw new CatalogError('SYNC_ALREADY_RUNNING');
      const row = (await client.query('SELECT status FROM catalog_sync_runs WHERE id=$1', [id]))
        .rows[0];
      if (!row) throw new CatalogError('SYNC_RUN_NOT_FOUND', 404);
      if (row.status === 'RUNNING') await this.execute(client, id, input);
    } finally {
      await this.releaseClient(client, locked, id);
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
      locked = (
        await client.query('SELECT pg_try_advisory_lock($1,hashtext(current_schema())) AS locked', [
          lockId,
        ])
      ).rows[0].locked as boolean;
      if (!locked) throw new CatalogError('SYNC_ALREADY_RUNNING');
      if (
        (
          await client.query(
            "SELECT 1 FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state IN ('QUEUED','RUNNING') LIMIT 1",
          )
        ).rowCount
      )
        throw new CatalogError('SYNC_ALREADY_RUNNING');
      // Shared DB cooldown also covers another API process and failed requests.
      const cooldown = (await client.query(
        `SELECT extract(epoch FROM (started_at+interval '10 seconds'-clock_timestamp()))*1000 AS remaining
         FROM catalog_sync_runs WHERE kind='BALANCE' AND started_at > clock_timestamp()-interval '10 seconds'
         ORDER BY started_at DESC LIMIT 1`,
      )).rows[0];
      if (cooldown)
        throw new CatalogError('WALLET_REFRESH_RATE_LIMITED', 429, Math.max(1, Math.ceil(Number(cooldown.remaining))));
      // Holding the same lock as the worker proves any unqueued RUNNING row is orphaned.
      await client.query(
        "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code='PROCESS_INTERRUPTED',completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE status='RUNNING'",
      );
      const id = (
        await client.query(
          "INSERT INTO catalog_sync_runs(kind,actor_subject,trigger_source) VALUES('BALANCE',$1,'manual') RETURNING id",
          [actor],
        )
      ).rows[0].id as string;
      await client.query(
        "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('CATALOG_SYNC_REQUESTED','catalog_sync_run',$1,$2,jsonb_build_object('kind','BALANCE'))",
        [id, actor],
      );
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
      await this.releaseClient(client, locked);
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
    const transaction = this.transaction(client, deadline, signal);
    let inTransaction = false;
    let commitAttempted = false;
    try {
      if (input.kind === 'BALANCE') {
        catalogLog('phase.start', { runId: id, kind: input.kind, phase: 'supplier.balance' });
        const supplierStarted = Date.now();
        const balance = await this.source.balance(signal);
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
          'INSERT INTO supplier_balance_snapshots(amount_vnd,threshold_vnd,sync_run_id) VALUES($1,$2,$3)',
          [balance, this.policy.lowBalanceVnd, id],
        );
      } else {
        catalogLog('phase.start', { runId: id, kind: input.kind, phase: 'supplier.categories' });
        const categoryFetchStarted = Date.now();
        const categories = await this.source.categories(signal);
        const categoryIds = new Set<string>();
        for (const category of categories) {
          if (categoryIds.has(category.externalId)) throw new CatalogError('DUPLICATE_EXTERNAL_ID');
          categoryIds.add(category.externalId);
        }
        catalogLog('phase.end', {
          runId: id,
          kind: input.kind,
          phase: 'supplier.categories',
          elapsedMs: Date.now() - categoryFetchStarted,
          categoriesSeen: categories.length,
        });
        const products: CatalogProduct[] = [];
        if (input.kind === 'PRODUCT')
          products.push(await this.source.product(input.productId!, signal));
        else {
          let total: number | undefined;
          const ids = new Set<string>();
          let done = false;
          for (let page = 1; page <= this.policy.maxPages; page++) {
            signal.throwIfAborted();
            const query: ProductQuery = {
              page,
              limit: this.policy.batchSize,
              ...(input.search ? { search: input.search } : {}),
              ...(input.categoryId ? { categoryId: input.categoryId } : {}),
              ...(input.inStockOnly ? { inStockOnly: true } : {}),
            };
            const pageStarted = Date.now();
            const result = await this.source.products(query, signal);
            const supplierPageElapsedMs = Date.now() - pageStarted;
            if (
              result.page !== page ||
              result.limit !== this.policy.batchSize ||
              (total !== undefined && total !== result.total)
            )
              throw new CatalogError('PAGINATION_CHANGED');
            total = result.total;
            for (const product of result.products) {
              if (ids.has(product.externalId)) throw new CatalogError('DUPLICATE_EXTERNAL_ID');
              ids.add(product.externalId);
              products.push(product);
            }
            catalogLog('phase.end', {
              runId: id,
              kind: input.kind,
              phase: 'supplier.products',
              page,
              elapsedMs: supplierPageElapsedMs,
              productsSeen: products.length,
              categoriesSeen: categories.length,
            });
            const progressStarted = Date.now();
            await this.updateProgress(
              client,
              id,
              page,
              products.length,
              categories.length,
              deadline,
              signal,
            );
            catalogLog('phase.end', {
              runId: id,
              kind: input.kind,
              phase: 'db.progress',
              page,
              elapsedMs: Date.now() - progressStarted,
              productsSeen: products.length,
              categoriesSeen: categories.length,
            });
            if (products.length > total) throw new CatalogError('PAGINATION_CHANGED');
            if (products.length === total) {
              done = true;
              break;
            }
            if (result.products.length !== this.policy.batchSize)
              throw new CatalogError('INCOMPLETE_PAGE');
          }
          if (!done) throw new CatalogError('PAGE_LIMIT_REACHED');
        }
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
        await this.persist(transaction, id, products, categories, input.kind, signal);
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
      const observedStatus = commitAttempted ? await this.readRunStatus(id) : null;
      if (observedStatus === 'SUCCEEDED') {
        catalogLog('commit.uncertain', {
          runId: id,
          kind: input.kind,
          durationMs: Date.now() - startedAt,
        });
        return;
      }
      const code =
        error instanceof SupplierHttpError || error instanceof SupplierError
          ? `SUPPLIER_${(error instanceof SupplierError ? error.legacyCode ?? error.code : error.code).toUpperCase()}`
          : error instanceof CatalogError
            ? error.code
            : (error as { code?: unknown }).code === '57014'
              ? 'DB_STATEMENT_TIMEOUT'
              : (error as { code?: unknown }).code === '55P03'
                ? 'DB_LOCK_TIMEOUT'
                : signal.aborted
                  ? this.abort.signal.aborted
                    ? 'SYNC_ABORTED'
                    : 'SYNC_TIMEOUT'
                  : 'SYNC_INTERNAL_ERROR';
      catalogLog('sync.failed', {
        runId: id,
        kind: input.kind,
        errorCode: code,
        abortReason: signal.aborted ? abortReason() : undefined,
        durationMs: Date.now() - startedAt,
      });
      await this.markRunFailed(client, id, code);
    }
  }
  private transaction(
    client: PoolClient,
    deadline: number,
    signal: AbortSignal,
  ): CatalogTransaction {
    const remaining = () => {
      signal.throwIfAborted();
      const milliseconds = deadline - Date.now();
      if (milliseconds <= 0) throw new CatalogError('SYNC_TIMEOUT');
      return milliseconds;
    };
    return {
      async query<T extends QueryResultRow>(text: string, values?: unknown[]) {
        const budget = remaining();
        // Recalculate before EVERY statement, including finalization and COMMIT.
        // Transaction-local settings do not leak through a Session Pooler.
        const configure: QueryConfig & { query_timeout: number } = {
          text: "SELECT set_config('statement_timeout',$1,true), set_config('lock_timeout',$2,true)",
          values: [`${budget}ms`, `${Math.min(5000, Math.max(1, Math.floor(budget * 0.8)))}ms`],
          query_timeout: budget + 1000,
        };
        await client.query(configure);
        const statement: QueryConfig & { query_timeout: number } = {
          text,
          ...(values ? { values } : {}),
          query_timeout: remaining() + 1000,
        };
        return client.query<T>(statement);
      },
    };
  }
  private async updateProgress(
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
    // This is an autocommit progress statement, so SET LOCAL cannot be issued
    // separately. A materialized CTE keeps both settings transaction-local to
    // this single statement and avoids leaking them through a Session Pooler.
    const query: QueryConfig & { query_timeout: number } = {
      text: `WITH settings AS MATERIALIZED (
               SELECT set_config('statement_timeout',$5,true),
                      set_config('lock_timeout',$6,true)
             )
             UPDATE catalog_sync_runs r
                SET pages=$2,products_seen=$3,categories_seen=$4,heartbeat_at=now()
               FROM settings
              WHERE r.id=$1`,
      values: [id, page, productsSeen, categoriesSeen, `${budget}ms`, `${lockTimeout}ms`],
      query_timeout: budget + 1000,
    };
    await client.query(query);
    signal.throwIfAborted();
  }
  private async releaseClient(client: PoolClient, locked: boolean, runId?: string): Promise<void> {
    if (this.releasedClients.has(client)) return;
    if (locked && !this.discardClients.has(client)) {
      try {
        const unlocked = await client.query(
          'SELECT pg_advisory_unlock($1,hashtext(current_schema())) AS unlocked',
          [lockId],
        );
        if (unlocked.rows[0]?.unlocked !== true) throw new Error('LOCK_NOT_HELD');
      } catch {
        this.discardClients.add(client);
        catalogLog('cleanup.failed', {
          runId,
          phase: 'advisory.unlock',
          errorCode: 'UNLOCK_FAILED',
        });
      }
    }
    // A failed rollback/unlock must never return a possibly locked session to the pool.
    client.release(this.discardClients.has(client));
  }
  private async markRunFailed(client: PoolClient, id: string, code: string): Promise<void> {
    const sql =
      "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code=$2,completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE id=$1 AND status='RUNNING'";
    try {
      if (this.discardClients.has(client)) throw new Error('CLIENT_UNUSABLE');
      await client.query(sql, [id, code]);
    } catch {
      try {
        await this.pool.query(sql, [id, code]);
        catalogLog('sync.status_recovered', { runId: id, errorCode: code });
      } catch {
        catalogLog('sync.status_failed', { runId: id, errorCode: code });
      }
    }
  }
  private async readRunStatus(id: string): Promise<string | null> {
    try {
      const result = await this.pool.query<{ status: string }>(
        'SELECT status FROM catalog_sync_runs WHERE id=$1',
        [id],
      );
      return result.rows[0]?.status ?? null;
    } catch {
      catalogLog('sync.status_unavailable', { runId: id, errorCode: 'DB_UNAVAILABLE' });
      return null;
    }
  }
  private async persist(
    client: CatalogTransaction,
    id: string,
    products: CatalogProduct[],
    categories: CatalogCategory[],
    kind: SyncInput['kind'],
    signal: AbortSignal,
  ): Promise<void> {
    const full = kind === 'FULL';
    const categoryMap = new Map(categories.map((c) => [c.externalId, c.name]));
    for (const p of products)
      if (p.categoryId && p.categoryName) categoryMap.set(p.categoryId, p.categoryName);
    const categoryRows = [...categoryMap].map(([external_id, name]) => ({ external_id, name }));
    for (
      let batchIndex = 0;
      batchIndex < categoryRows.length;
      batchIndex += this.policy.batchSize
    ) {
      signal.throwIfAborted();
      const batch = categoryRows.slice(batchIndex, batchIndex + this.policy.batchSize);
      const started = Date.now();
      await client.query(
        `WITH input AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(external_id text,name text))
         INSERT INTO categories(supplier_category_id,name,active,fetched_at)
         SELECT external_id,name,true,now() FROM input
         ON CONFLICT(supplier_category_id) DO UPDATE SET name=excluded.name,active=true,fetched_at=now()`,
        [JSON.stringify(batch)],
      );
      catalogLog('phase.end', {
        runId: id,
        kind,
        phase: 'db.persist.categories',
        batchIndex: Math.floor(batchIndex / this.policy.batchSize),
        rowsWritten: batch.length,
        elapsedMs: Date.now() - started,
      });
    }
    let inserted = 0,
      updated = 0,
      unchanged = 0;
    const productRows = products.map((p) => ({
      external_id: p.externalId,
      category_id: p.categoryId ?? null,
      title: p.title,
      description: p.description ?? null,
      cost_vnd: p.costVnd ?? null,
      stock_count: p.stockCount ?? null,
      stock_status: p.stockStatus,
      active: p.active,
      fingerprint: createHash('sha256').update(JSON.stringify(p)).digest('hex'),
    }));
    for (let batchIndex = 0; batchIndex < productRows.length; batchIndex += this.policy.batchSize) {
      signal.throwIfAborted();
      const batch = productRows.slice(batchIndex, batchIndex + this.policy.batchSize);
      const started = Date.now();
      const result = await client.query<{
        inserted: number;
        updated: number;
        unchanged: number;
        rows_written: number;
      }>(
        `WITH input AS (
           SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
             external_id text, category_id text, title text, description text,
             cost_vnd bigint, stock_count integer, stock_status text, active boolean, fingerprint text
           )
         ), existing AS (
           SELECT sp.supplier_product_id,sp.payload_fingerprint
           FROM supplier_products sp JOIN input i ON i.external_id=sp.supplier_product_id
           FOR UPDATE
         ), counts AS (
           SELECT count(*) FILTER (WHERE e.supplier_product_id IS NULL)::integer AS inserted,
                  count(*) FILTER (WHERE e.supplier_product_id IS NOT NULL AND e.payload_fingerprint IS DISTINCT FROM i.fingerprint)::integer AS updated,
                  count(*) FILTER (WHERE e.supplier_product_id IS NOT NULL AND e.payload_fingerprint=i.fingerprint)::integer AS unchanged
           FROM input i LEFT JOIN existing e ON e.supplier_product_id=i.external_id
         ), upserted AS (
           INSERT INTO supplier_products(
             supplier_product_id,external_category_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,
             supplier_active,payload_fingerprint,last_seen_run_id,synced_at,raw_metadata
           )
           SELECT i.external_id,i.category_id,c.id,i.title,i.description,i.cost_vnd,i.stock_count,i.stock_status,
                  i.active,i.fingerprint,$2,now(),'{}'::jsonb
           FROM input i LEFT JOIN categories c ON c.supplier_category_id=i.category_id
           ON CONFLICT(supplier_product_id) DO UPDATE SET
             external_category_id=excluded.external_category_id,category_id=excluded.category_id,name=excluded.name,
             description=COALESCE(excluded.description,supplier_products.description),cost_price_vnd=excluded.cost_price_vnd,
             stock_qty=excluded.stock_qty,stock_status=excluded.stock_status,supplier_active=excluded.supplier_active,
             payload_fingerprint=excluded.payload_fingerprint,last_seen_run_id=excluded.last_seen_run_id,synced_at=now(),raw_metadata='{}'::jsonb
           RETURNING id,supplier_product_id,name,description
         ), store_rows AS (
           INSERT INTO store_products(supplier_product_id,display_name,display_description,sellable)
           SELECT u.id,u.name,u.description,false FROM upserted u
           ON CONFLICT(supplier_product_id) DO NOTHING
           RETURNING 1
         )
         SELECT counts.inserted,counts.updated,counts.unchanged,
                (SELECT count(*)::integer FROM upserted) AS rows_written
         FROM counts`,
        [JSON.stringify(batch), id],
      );
      const counts = result.rows[0] ?? { inserted: 0, updated: 0, unchanged: 0, rows_written: 0 };
      inserted += Number(counts.inserted);
      updated += Number(counts.updated);
      unchanged += Number(counts.unchanged);
      catalogLog('phase.end', {
        runId: id,
        kind,
        phase: 'db.persist.products',
        batchIndex: Math.floor(batchIndex / this.policy.batchSize),
        rowsWritten: Number(counts.rows_written),
        elapsedMs: Date.now() - started,
      });
    }
    let unavailable = 0;
    if (full) {
      const previous = await client.query(
        "SELECT id FROM catalog_sync_runs WHERE kind='FULL' AND status='SUCCEEDED' LIMIT 1",
      );
      const missing = Number(
        (
          await client.query(
            'SELECT count(*)::integer AS count FROM supplier_products WHERE supplier_active AND last_seen_run_id IS DISTINCT FROM $1',
            [id],
          )
        ).rows[0]?.count ?? 0,
      );
      if (products.length === 0) throw new CatalogError('EMPTY_CATALOG');
      if (
        previous.rowCount &&
        missing * 10000 > (products.length + missing) * this.policy.maxMissingBps
      )
        throw new CatalogError('SUSPICIOUS_CATALOG_SHRINK');
      // First successful full sync establishes the baseline; never disable pre-existing unknown rows then.
      if (previous.rowCount) {
        unavailable =
          (
            await client.query(
              'UPDATE supplier_products SET supplier_active=false WHERE supplier_active AND last_seen_run_id IS DISTINCT FROM $1',
              [id],
            )
          ).rowCount ?? 0;
        await client.query(
          'UPDATE categories SET active=false WHERE supplier_category_id<>ALL($1::text[])',
          [[...categoryMap.keys()]],
        );
      }
    }
    await client.query(
      'UPDATE catalog_sync_runs SET products_seen=$2,products_written=$2,categories_seen=$3,unavailable_count=$4 WHERE id=$1',
      [id, products.length, categoryMap.size, unavailable],
    );
    await client.query(
      'UPDATE catalog_sync_runs SET inserted_count=$2,updated_count=$3,unchanged_count=$4 WHERE id=$1',
      [id, inserted, updated, unchanged],
    );
  }
}
