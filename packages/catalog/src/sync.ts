import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  SupplierHttpError,
  type CatalogSource,
  type CatalogProduct,
  type CatalogCategory,
  type ProductQuery,
} from '@sumistore/sumistore';

export class CatalogError extends Error {
  constructor(
    readonly code: string,
    readonly httpStatus = 409,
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
export class CatalogSync {
  private readonly active = new Set<Promise<void>>();
  private readonly abort = new AbortController();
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
        "UPDATE catalog_sync_runs SET status='FAILED',error_code='PROCESS_INTERRUPTED',completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE status='RUNNING'",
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
        await client
          .query('SELECT pg_advisory_unlock($1,hashtext(current_schema()))', [lockId])
          .catch(() => {});
        client.release();
      });
      this.active.add(task);
      void task.finally(() => this.active.delete(task)).catch(() => {});
      return id;
    } catch (error) {
      if (locked)
        await client.query('SELECT pg_advisory_unlock($1,hashtext(current_schema()))', [lockId]);
      client.release();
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
        "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code='PROCESS_INTERRUPTED',completed_at=clock_timestamp() WHERE status='RUNNING'",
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
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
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
      if (locked)
        await client
          .query('SELECT pg_advisory_unlock($1,hashtext(current_schema()))', [lockId])
          .catch(() => {});
      client.release();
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
      if (
        (
          await client.query(
            "SELECT 1 FROM catalog_sync_runs WHERE kind='BALANCE' AND started_at > clock_timestamp()-interval '10 seconds' LIMIT 1",
          )
        ).rowCount
      )
        throw new CatalogError('WALLET_REFRESH_RATE_LIMITED', 429);
      // Holding the same lock as the worker proves any unqueued RUNNING row is orphaned.
      await client.query(
        "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code='PROCESS_INTERRUPTED',completed_at=clock_timestamp() WHERE status='RUNNING'",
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
      const run = (await client.query('SELECT status,error_code FROM catalog_sync_runs WHERE id=$1', [id]))
        .rows[0];
      if (run?.status !== 'SUCCEEDED')
        throw new CatalogError(
          run?.error_code ?? 'SUPPLIER_BALANCE_REFRESH_FAILED',
          ['SUPPLIER_TIMEOUT', 'SYNC_ABORTED'].includes(run?.error_code) ? 504 : 502,
        );
    } finally {
      if (locked)
        await client
          .query('SELECT pg_advisory_unlock($1,hashtext(current_schema()))', [lockId])
          .catch(() => {});
      client.release();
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
    let inTransaction = false;
    try {
      if (input.kind === 'BALANCE') {
        const balance = await this.source.balance(signal);
        if (!Number.isSafeInteger(balance) || balance < 0)
          throw new SupplierHttpError(0, 'invalid_schema');
        signal.throwIfAborted();
        await client.query('BEGIN');
        inTransaction = true;
        await client.query(
          'INSERT INTO supplier_balance_snapshots(amount_vnd,threshold_vnd,sync_run_id) VALUES($1,$2,$3)',
          [balance, this.policy.lowBalanceVnd, id],
        );
      } else {
        const categories = await this.source.categories(signal);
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
            const result = await this.source.products(query, signal);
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
            await client.query(
              'UPDATE catalog_sync_runs SET pages=$2,products_seen=$3,categories_seen=$4,heartbeat_at=now() WHERE id=$1',
              [id, page, products.length, categories.length],
            );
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
        await client.query('BEGIN');
        inTransaction = true;
        await this.persist(client, id, products, categories, input.kind === 'FULL', signal);
      }
      signal.throwIfAborted();
      await client.query(
        "UPDATE catalog_sync_runs SET status='SUCCEEDED',completed_at=clock_timestamp(),heartbeat_at=now(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE id=$1",
        [id],
      );
      await client.query('COMMIT');
      inTransaction = false;
    } catch (error) {
      if (inTransaction) await client.query('ROLLBACK').catch(() => {});
      const code =
        error instanceof SupplierHttpError
          ? `SUPPLIER_${error.code.toUpperCase()}`
          : error instanceof CatalogError
            ? error.code
            : signal.aborted
              ? 'SYNC_ABORTED'
              : 'SYNC_INTERNAL_ERROR';
      await client
        .query(
          "UPDATE catalog_sync_runs SET status='FAILED',failed_count=1,error_code=$2,completed_at=clock_timestamp(),duration_ms=LEAST(2147483647,extract(epoch from (clock_timestamp()-started_at))*1000)::integer WHERE id=$1",
          [id, code],
        )
        .catch(() => {});
    }
  }
  private async persist(
    client: PoolClient,
    id: string,
    products: CatalogProduct[],
    categories: CatalogCategory[],
    full: boolean,
    signal: AbortSignal,
  ): Promise<void> {
    const categoryMap = new Map(categories.map((c) => [c.externalId, c.name]));
    for (const p of products)
      if (p.categoryId && p.categoryName) categoryMap.set(p.categoryId, p.categoryName);
    for (const [externalId, name] of categoryMap) {
      signal.throwIfAborted();
      await client.query(
        'INSERT INTO categories(supplier_category_id,name,active,fetched_at) VALUES($1,$2,true,now()) ON CONFLICT(supplier_category_id) DO UPDATE SET name=excluded.name,active=true,fetched_at=now()',
        [externalId, name],
      );
    }
    let inserted = 0,
      updated = 0,
      unchanged = 0;
    for (const p of products) {
      signal.throwIfAborted();
      const fingerprint = createHash('sha256').update(JSON.stringify(p)).digest('hex');
      const prior = (
        await client.query(
          'SELECT payload_fingerprint FROM supplier_products WHERE supplier_product_id=$1',
          [p.externalId],
        )
      ).rows[0];
      if (!prior) inserted++;
      else if (prior.payload_fingerprint === fingerprint) unchanged++;
      else updated++;
      const result = await client.query(
        `INSERT INTO supplier_products(supplier_product_id,external_category_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active,payload_fingerprint,last_seen_run_id,synced_at,raw_metadata)
        VALUES($1,$2,(SELECT id FROM categories WHERE supplier_category_id=$2),$3,$4,$5,$6,$7,$8,$9,$10,now(),'{}')
        ON CONFLICT(supplier_product_id) DO UPDATE SET external_category_id=excluded.external_category_id,category_id=excluded.category_id,name=excluded.name,description=COALESCE(excluded.description,supplier_products.description),cost_price_vnd=excluded.cost_price_vnd,stock_qty=excluded.stock_qty,stock_status=excluded.stock_status,supplier_active=excluded.supplier_active,payload_fingerprint=excluded.payload_fingerprint,last_seen_run_id=excluded.last_seen_run_id,synced_at=now(),raw_metadata='{}' RETURNING id`,
        [
          p.externalId,
          p.categoryId,
          p.title,
          p.description,
          p.costVnd,
          p.stockCount,
          p.stockStatus,
          p.active,
          fingerprint,
          id,
        ],
      );
      await client.query(
        'INSERT INTO store_products(supplier_product_id,display_name,display_description,sellable) VALUES($1,$2,$3,false) ON CONFLICT(supplier_product_id) DO NOTHING',
        [result.rows[0].id, p.title, p.description],
      );
    }
    let unavailable = 0;
    if (full) {
      const previous = await client.query(
        "SELECT id FROM catalog_sync_runs WHERE kind='FULL' AND status='SUCCEEDED' LIMIT 1",
      );
      const missing = (
        await client.query(
          'SELECT count(*)::integer AS count FROM supplier_products WHERE supplier_active AND last_seen_run_id IS DISTINCT FROM $1',
          [id],
        )
      ).rows[0].count as number;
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
