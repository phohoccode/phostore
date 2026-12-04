import type { Pool, PoolClient } from 'pg';
import type { CatalogSupplierHealth } from '@sumistore/contracts';
import type { SupplierOfferSnapshot } from '@sumistore/sumistore';

export type SupplierReadEndpoint = 'products' | 'balance' | 'orders';

export class SupplierReadError extends Error {
  constructor(
    readonly code: string,
    readonly httpStatus = 503,
    readonly retryAfterMs = 0,
  ) {
    super(code);
  }
}

export type SupplierReadMetadataSnapshot<TId extends string> = {
  supplier_id: TId;
  configured: boolean;
  fetched_at: string | Date | null;
  last_attempt_at: string | Date | null;
  is_stale: boolean;
  error_code: string | null;
  refresh_available_at?: string | null;
};

type StoreConfig<TId extends string> = {
  pool: Pool;
  supplierId: TId;
  lockKey: number;
  notConfiguredCode: string;
  refreshInProgressCode: string;
  refreshCooldownCode: string;
  defaultReadErrorCode: string;
  useQuotaTable?: boolean;
  reuseFreshOnRefresh?: boolean;
  auditAction?: string;
  unavailableErrorCode?: string;
};

/** Shared supplier_read_state persistence, freshness, cooldown, and advisory lock helper. */
export class SupplierReadStateStore<TId extends 'canboso' | 'vuavia' | 'nghienai' | 'lehai'> {
  constructor(private readonly config: StoreConfig<TId>) {}

  private async readBlockedUntil(executor: Pick<Pool, 'query'>): Promise<unknown> {
    if (!this.config.useQuotaTable) return null;
    const row = (
      await executor.query(
        'SELECT CASE WHEN isfinite(blocked_until) THEN blocked_until ELSE NULL END AS blocked_until FROM supplier_read_quota WHERE supplier_id=$1',
        [this.config.supplierId],
      )
    ).rows[0];
    return row?.blocked_until ?? null;
  }

  computeNextRefreshAt(lastAttemptAt: unknown, blockedUntil?: unknown): string | null {
    const next = Math.max(
      lastAttemptAt ? new Date(String(lastAttemptAt)).getTime() + 60000 : 0,
      blockedUntil ? new Date(String(blockedUntil)).getTime() : 0,
    );
    return next > 0 ? new Date(next).toISOString() : null;
  }

  isStale(configured: boolean, fetchedAt: unknown, errorCode: unknown): boolean {
    if (!configured || !fetchedAt || errorCode) return true;
    return Date.now() - new Date(String(fetchedAt)).getTime() > 60000;
  }

  async catalogHealth(configured: boolean): Promise<CatalogSupplierHealth> {
    const row = (
      await this.config.pool.query(
        `SELECT fetched_at,last_attempt_at,error_code FROM supplier_read_state
         WHERE supplier_id=$1 AND endpoint='products'`,
        [this.config.supplierId],
      )
    ).rows[0];
    const blockedUntil = await this.readBlockedUntil(this.config.pool);
    const fetchedAt = row?.fetched_at ? new Date(row.fetched_at).toISOString() : null;
    return {
      supplierId: this.config.supplierId,
      configured,
      freshness: !fetchedAt
        ? 'UNKNOWN'
        : this.isStale(configured, fetchedAt, row?.error_code)
          ? 'STALE'
          : 'FRESH',
      fetchedAt,
      lastAttemptAt: row?.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
      refreshAvailableAt: this.computeNextRefreshAt(row?.last_attempt_at, blockedUntil),
      errorCode: !configured
        ? this.config.notConfiguredCode
        : (row?.error_code ??
          (!fetchedAt && this.config.unavailableErrorCode ? this.config.unavailableErrorCode : null)),
    };
  }

  async snapshotMetadata(
    configured: boolean,
    endpoint: SupplierReadEndpoint,
  ): Promise<SupplierReadMetadataSnapshot<TId>> {
    const row = (
      await this.config.pool.query(
        `SELECT fetched_at,last_attempt_at,error_code
         FROM supplier_read_state WHERE supplier_id=$1 AND endpoint=$2`,
        [this.config.supplierId, endpoint],
      )
    ).rows[0];
    const blockedUntil = endpoint === 'balance' ? await this.readBlockedUntil(this.config.pool) : null;
    const fetchedAt = row?.fetched_at ? new Date(row.fetched_at).toISOString() : null;
    const refreshAvailableAt = this.computeNextRefreshAt(row?.last_attempt_at, blockedUntil);
    return {
      supplier_id: this.config.supplierId,
      configured,
      fetched_at: fetchedAt,
      last_attempt_at: row?.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
      is_stale: this.isStale(configured, fetchedAt, row?.error_code),
      error_code: !configured
        ? this.config.notConfiguredCode
        : (row?.error_code ??
          (!fetchedAt && this.config.unavailableErrorCode ? this.config.unavailableErrorCode : null)),
      ...(this.config.useQuotaTable ? { refresh_available_at: refreshAvailableAt } : {}),
    };
  }

  async statusReads() {
    return (
      await this.config.pool.query(
        `SELECT endpoint, fetched_at, last_attempt_at, error_code
         FROM supplier_read_state WHERE supplier_id = $1 ORDER BY endpoint`,
        [this.config.supplierId],
      )
    ).rows;
  }

  async withLockedRefresh<TResult>(options: {
    configured: boolean;
    endpoint: SupplierReadEndpoint;
    actor?: string;
    fetchData: () => Promise<unknown>;
    persistInTx: (c: PoolClient, data: unknown) => Promise<void>;
    mapError?: (error: unknown) => SupplierReadError;
    onFreshHit: () => Promise<TResult>;
    readResult: () => Promise<TResult>;
  }): Promise<TResult> {
    if (!options.configured) throw new SupplierReadError(this.config.notConfiguredCode);
    const c = await this.config.pool.connect();
    let locked = false;
    try {
      locked =
        (
          await c.query(
            'SELECT pg_try_advisory_lock($1, hashtext(current_schema()||$2)) locked',
            [this.config.lockKey, options.endpoint],
          )
        ).rows[0]?.locked === true;
      if (!locked) throw new SupplierReadError(this.config.refreshInProgressCode, 409);

      const previous = (
        await c.query(
          `SELECT fetched_at,last_attempt_at,error_code FROM supplier_read_state
           WHERE supplier_id=$1 AND endpoint=$2`,
          [this.config.supplierId, options.endpoint],
        )
      ).rows[0];

      if (
        this.config.reuseFreshOnRefresh &&
        previous?.fetched_at &&
        !previous.error_code &&
        Date.now() - new Date(previous.fetched_at).getTime() < 60000
      ) {
        return await options.onFreshHit();
      }
      if (
        previous?.last_attempt_at &&
        Date.now() - new Date(previous.last_attempt_at).getTime() < 60000
      ) {
        throw new SupplierReadError(
          this.config.refreshCooldownCode,
          429,
          Math.max(1, 60000 - (Date.now() - new Date(previous.last_attempt_at).getTime())),
        );
      }

      await c.query(
        `INSERT INTO supplier_read_state(supplier_id,endpoint,last_attempt_at) VALUES($1,$2,clock_timestamp())
         ON CONFLICT(supplier_id,endpoint) DO UPDATE SET last_attempt_at=clock_timestamp()`,
        [this.config.supplierId, options.endpoint],
      );

      try {
        const data = await options.fetchData();
        await c.query('BEGIN');
        await options.persistInTx(c, data);
        await c.query(
          `UPDATE supplier_read_state SET data=$3::jsonb,fetched_at=clock_timestamp(),error_code=NULL
           WHERE supplier_id=$1 AND endpoint=$2`,
          [this.config.supplierId, options.endpoint, JSON.stringify(data)],
        );
        if (this.config.auditAction) {
          await c.query(
            `INSERT INTO audit_logs(action,aggregate_type,metadata)
             VALUES($1,'supplier',jsonb_build_object('actor',$2::text,'endpoint',$3::text))`,
            [this.config.auditAction, options.actor ?? 'system:catalog-scheduler', options.endpoint],
          );
        }
        await c.query('COMMIT');
      } catch (error) {
        await c.query('ROLLBACK').catch(() => {});
        const mapped = options.mapError
          ? options.mapError(error)
          : new SupplierReadError(this.config.defaultReadErrorCode);
        await c.query(
          `UPDATE supplier_read_state SET error_code=$3 WHERE supplier_id=$1 AND endpoint=$2`,
          [this.config.supplierId, options.endpoint, mapped.code],
        );
        throw mapped;
      }

      return await options.readResult();
    } finally {
      let discard = false;
      if (locked) {
        try {
          discard =
            (
              await c.query(
                'SELECT pg_advisory_unlock($1, hashtext(current_schema()||$2)) unlocked',
                [this.config.lockKey, options.endpoint],
              )
            ).rows[0]?.unlocked !== true;
        } catch {
          discard = true;
        }
      }
      c.release(discard);
    }
  }
}

/** Upserts namespaced supplier categories from offer metadata and disables stale ones. */
export async function syncSupplierOfferCategories(
  c: PoolClient,
  supplierId: string,
  offers: readonly Pick<SupplierOfferSnapshot, 'metadata'>[],
): Promise<void> {
  const categories = new Map<string, string>();
  for (const offer of offers) {
    const id = offer.metadata?.categoryId;
    const name = offer.metadata?.categoryName;
    if (
      (typeof id === 'string' || typeof id === 'number') &&
      String(id) &&
      typeof name === 'string' &&
      name.trim()
    ) {
      categories.set(String(id), name.trim());
    }
  }
  if (categories.size) {
    await c.query(
      `INSERT INTO categories(supplier_category_id,name,active,fetched_at)
       SELECT $1 || ':' || x.id, x.name, true, clock_timestamp()
       FROM jsonb_to_recordset($2::jsonb) AS x(id text,name text)
       ORDER BY x.id
       ON CONFLICT(supplier_category_id) DO UPDATE SET
         name=excluded.name,active=true,fetched_at=excluded.fetched_at,updated_at=clock_timestamp()`,
      [supplierId, JSON.stringify([...categories].map(([id, name]) => ({ id, name })))],
    );
  }
  await c.query(
    `UPDATE categories SET active=false,fetched_at=clock_timestamp()
     WHERE supplier_category_id LIKE $1
       AND NOT (supplier_category_id=ANY($2::text[]))`,
    [`${supplierId}:%`, [...categories.keys()].map((id) => `${supplierId}:${id}`)],
  );
}

/** Inserts unpublished shop product stubs for newly synced offers. */
export async function ensureOfferStoreProducts(
  c: PoolClient,
  supplierId: string,
  externalIds: readonly string[],
  includeDescription: boolean,
): Promise<void> {
  if (!externalIds.length && includeDescription === false) {
    // Allow empty array query cleanly just like prior implementation
  }
  await c.query(
    includeDescription
      ? `INSERT INTO store_products(supplier_offer_id,display_name,display_description,sellable)
         SELECT id,COALESCE(title,external_product_id),description,false
         FROM supplier_offers WHERE supplier_id=$1
           AND external_product_id=ANY($2::text[]) AND store_product_id IS NULL
         ORDER BY id ON CONFLICT(supplier_offer_id) DO NOTHING`
      : `INSERT INTO store_products(supplier_offer_id,display_name,sellable)
         SELECT id,title,false FROM supplier_offers WHERE supplier_id=$1
           AND external_product_id=ANY($2::text[]) AND store_product_id IS NULL
         ORDER BY id ON CONFLICT(supplier_offer_id) DO NOTHING`,
    [supplierId, externalIds],
  );
}
