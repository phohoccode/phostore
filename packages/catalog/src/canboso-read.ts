import type { Pool, PoolClient } from 'pg';
import { setTimeout as delay } from 'node:timers/promises';
import {
  CanbosoError,
  type CanbosoEndpoint,
  type CanbosoQuotaStore,
  SupplierRegistry,
  type SupplierOfferSnapshot,
  type SupplierWallet,
  type SupplierOrderMetadata,
} from '@sumistore/sumistore';
import { isCanbosoWalletResponse, type CatalogSupplierHealth } from '@sumistore/contracts';
import {
  SupplierReadError,
  SupplierReadStateStore,
  type SupplierReadMetadataSnapshot,
  ensureOfferStoreProducts,
  syncSupplierOfferCategories,
} from './supplier-read-state-store.js';

export { SupplierReadError };

/** Shared source-IP/key budget across runtime replicas using the canonical runtime pool. */
export class CanbosoDatabaseQuota implements CanbosoQuotaStore {
  constructor(private readonly pool: Pool) {}
  async reserve(signal: AbortSignal): Promise<void> {
    for (let tries = 0; tries < 3; tries++) {
      signal.throwIfAborted();
      const c = await this.pool.connect();
      let wait = 0;
      try {
        await c.query('BEGIN');
        const result = await c.query(`SELECT CASE WHEN isfinite(blocked_until)
            THEN extract(epoch FROM (blocked_until-clock_timestamp()))*1000 ELSE 0 END blocked,
          CASE WHEN isfinite(next_request_at)
            THEN extract(epoch FROM (next_request_at-clock_timestamp()))*1000 ELSE 0 END wait
          FROM supplier_read_quota WHERE supplier_id='canboso' FOR UPDATE`);
        const row = result.rows[0];
        if (!row) throw new SupplierReadError('CANBOSO_SCHEMA_NOT_READY');
        if (Number(row.blocked) > 0)
          throw new CanbosoError('RATE_LIMITED', undefined, 429, Number(row.blocked));
        wait = Math.max(0, Number(row.wait));
        if (!wait)
          await c.query(
            "UPDATE supplier_read_quota SET next_request_at=clock_timestamp()+interval '2200 milliseconds' WHERE supplier_id='canboso'",
          );
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        c.release();
      }
      if (!wait) return;
      if (wait > 10000) throw new CanbosoError('RATE_LIMITED', undefined, 429, wait);
      await delay(Math.ceil(wait), undefined, { signal });
    }
    throw new CanbosoError('RATE_LIMITED', undefined, 429, 2200);
  }
  async penalize(retryAfterMs: number): Promise<void> {
    await this.pool.query(
      "UPDATE supplier_read_quota SET blocked_until=GREATEST(blocked_until,clock_timestamp()+make_interval(secs=>$1)) WHERE supplier_id='canboso'",
      [Math.ceil(retryAfterMs / 1000)],
    );
  }
}

export type SupplierReadPage = {
  items: readonly (SupplierOfferSnapshot | SupplierOrderMetadata)[];
  total: number;
  page: number;
  limit: number;
};

export type SupplierReadSnapshot = {
  supplier_id: 'canboso';
  fetched_at: string | null;
  last_attempt_at: string | null;
  is_stale: boolean;
  error_code: string | null;
  configured?: boolean;
  refresh_available_at?: string | null;
  data: SupplierWallet | SupplierReadPage | null;
};

type SupplierReadMetadata = SupplierReadMetadataSnapshot<'canboso'>;

export class CanbosoReadService {
  private readonly pending = new Map<CanbosoEndpoint, Promise<SupplierReadSnapshot>>();
  private readonly pendingMetadata = new Map<CanbosoEndpoint, Promise<SupplierReadMetadata>>();
  private readonly stateStore: SupplierReadStateStore<'canboso'>;

  constructor(
    private readonly pool: Pool,
    private readonly registry: SupplierRegistry,
    private readonly configured: boolean,
    private readonly autoEnableOffers = false,
  ) {
    this.stateStore = new SupplierReadStateStore({
      pool,
      supplierId: 'canboso',
      lockKey: 73100060,
      notConfiguredCode: 'CANBOSO_NOT_CONFIGURED',
      refreshInProgressCode: 'CANBOSO_REFRESH_IN_PROGRESS',
      refreshCooldownCode: 'CANBOSO_REFRESH_COOLDOWN',
      defaultReadErrorCode: 'CANBOSO_READ_FAILED',
      useQuotaTable: true,
      reuseFreshOnRefresh: true,
      unavailableErrorCode: 'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
    });
  }

  get isConfigured(): boolean {
    return this.configured;
  }

  catalogHealth(): Promise<CatalogSupplierHealth> {
    return this.stateStore.catalogHealth(this.configured);
  }

  async snapshot(endpoint: CanbosoEndpoint, page = 1, limit = 50): Promise<SupplierReadSnapshot> {
    const offset = Math.max(0, (page - 1) * limit);
    const row = (
      await this.pool.query(
        `SELECT
           CASE WHEN $1::text IN ('products','orders') AND jsonb_typeof(data)='array'
             THEN COALESCE((SELECT jsonb_agg(value ORDER BY ordinality)
               FROM jsonb_array_elements(data) WITH ORDINALITY
               WHERE ordinality>$2 AND ordinality<=$3), '[]'::jsonb)
             ELSE data END AS data,
           fetched_at,last_attempt_at,error_code,
           CASE WHEN $1::text IN ('products','orders') AND jsonb_typeof(data)='array'
             THEN jsonb_array_length(data) END AS data_count
         FROM supplier_read_state WHERE supplier_id='canboso' AND endpoint=$1`,
        [endpoint, offset, offset + limit],
      )
    ).rows[0];
    const quota =
      endpoint === 'balance'
        ? (
            await this.pool.query(
              "SELECT CASE WHEN isfinite(blocked_until) THEN blocked_until ELSE NULL END AS blocked_until FROM supplier_read_quota WHERE supplier_id='canboso'",
            )
          ).rows[0]
        : null;
    const refreshAvailableAt = this.stateStore.computeNextRefreshAt(
      row?.last_attempt_at,
      quota?.blocked_until,
    );
    const metadata = { configured: this.configured, refresh_available_at: refreshAvailableAt };

    if (!row?.fetched_at && endpoint === 'balance') {
      return {
        supplier_id: 'canboso',
        fetched_at: null,
        last_attempt_at: row?.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
        is_stale: true,
        error_code: !this.configured
          ? 'CANBOSO_NOT_CONFIGURED'
          : (row?.error_code ?? 'CANBOSO_SNAPSHOT_NOT_AVAILABLE'),
        data: null,
        ...metadata,
      };
    }
    if (!row?.fetched_at)
      throw new SupplierReadError(
        this.configured ? 'CANBOSO_SNAPSHOT_NOT_AVAILABLE' : 'CANBOSO_NOT_CONFIGURED',
      );
    const fetchedAt = new Date(row.fetched_at).toISOString();
    const stale = this.stateStore.isStale(this.configured, fetchedAt, row.error_code);
    if ((endpoint === 'products' || endpoint === 'orders') && !Array.isArray(row.data))
      throw new SupplierReadError('CANBOSO_SNAPSHOT_INVALID');
    if (
      endpoint === 'balance' &&
      (!row.data || typeof row.data !== 'object' || Array.isArray(row.data))
    )
      throw new SupplierReadError('CANBOSO_SNAPSHOT_INVALID');
    const data: SupplierReadSnapshot['data'] =
      endpoint === 'products' || endpoint === 'orders'
        ? {
            items: row.data as SupplierReadPage['items'],
            total: Number(row.data_count ?? 0),
            page,
            limit,
          }
        : (row.data as SupplierWallet);
    const result: SupplierReadSnapshot = {
      supplier_id: 'canboso',
      fetched_at: fetchedAt,
      last_attempt_at: row.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
      is_stale: stale,
      error_code: !this.configured ? 'CANBOSO_NOT_CONFIGURED' : (row.error_code ?? null),
      data,
      ...metadata,
    };
    if (endpoint === 'balance' && !isCanbosoWalletResponse({ snapshot: result }))
      throw new SupplierReadError('CANBOSO_SNAPSHOT_INVALID');
    return result;
  }

  /** Refreshes the persisted snapshot without reading its JSONB body back. */
  refreshMetadata(endpoint: CanbosoEndpoint): Promise<SupplierReadMetadata> {
    const task = this.pendingMetadata.get(endpoint);
    if (task) return task;
    const current = this.refreshOnce(endpoint, () =>
      this.stateStore.snapshotMetadata(this.configured, endpoint),
    ).finally(() => this.pendingMetadata.delete(endpoint));
    this.pendingMetadata.set(endpoint, current);
    return current;
  }

  refresh(endpoint: CanbosoEndpoint): Promise<SupplierReadSnapshot> {
    const task = this.pending.get(endpoint);
    if (task) return task;
    const current = this.refreshOnce(endpoint, () => this.snapshot(endpoint)).finally(() =>
      this.pending.delete(endpoint),
    );
    this.pending.set(endpoint, current);
    return current;
  }

  private async persistProductsInTx(
    c: PoolClient,
    offers: readonly SupplierOfferSnapshot[],
  ): Promise<void> {
    for (let offset = 0; offset < offers.length; offset += 100) {
      await c.query(
        `INSERT INTO supplier_offers(supplier_id,external_product_id,enabled,title,description,product_type,
        price_amount,price_currency,stock_count,stock_status,metadata,last_synced_at)
        SELECT 'canboso',x->>'externalId',false,x->>'title',x->>'description',x->>'productType',
          (x->'price'->>'amount')::numeric,x->'price'->>'currency',(x->>'stockCount')::int,x->>'stockStatus',x->'metadata',clock_timestamp()
        FROM jsonb_array_elements($1::jsonb) x
        ON CONFLICT(supplier_id,external_product_id) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,
          product_type=EXCLUDED.product_type,price_amount=EXCLUDED.price_amount,price_currency=EXCLUDED.price_currency,
          stock_count=EXCLUDED.stock_count,stock_status=EXCLUDED.stock_status,metadata=EXCLUDED.metadata,last_synced_at=EXCLUDED.last_synced_at`,
        [JSON.stringify(offers.slice(offset, offset + 100))],
      );
    }
    await syncSupplierOfferCategories(c, 'canboso', offers);
    await ensureOfferStoreProducts(
      c,
      'canboso',
      offers.map((offer) => offer.externalId),
      true,
    );
    if (this.autoEnableOffers) {
      await c.query(
        `UPDATE supplier_offers o
         SET enabled=true,updated_at=clock_timestamp()
         WHERE o.supplier_id='canboso'
           AND o.last_synced_at >= clock_timestamp()-interval '60 seconds'
           AND o.product_type='account'
           AND o.price_currency='VND'
           AND o.price_amount IS NOT NULL
           AND o.price_amount=trunc(o.price_amount)
           AND o.price_amount>0
           AND o.stock_status='IN_STOCK'
           AND COALESCE(o.stock_count,0)>0
           AND o.store_product_id IS NOT NULL
           AND NOT COALESCE((o.metadata->'purchaseRequirements'->>'customerEmail')::boolean,false)
           AND NOT COALESCE((o.metadata->'purchaseRequirements'->>'customerAccounts')::boolean,false)
           AND NOT COALESCE((o.metadata->'purchaseRequirements'->>'slotMonths')::boolean,false)
           AND EXISTS(
             SELECT 1 FROM suppliers s JOIN canboso_purchase_control pc ON pc.singleton
             WHERE s.id='canboso' AND s.status='ENABLED' AND pc.enabled
           )`,
      );
    }
  }

  private refreshOnce<T>(endpoint: CanbosoEndpoint, readAfter: () => Promise<T>): Promise<T> {
    return this.stateStore.withLockedRefresh({
      configured: this.configured,
      endpoint,
      fetchData: () =>
        endpoint === 'products'
          ? this.registry.offers('canboso')
          : endpoint === 'balance'
            ? this.registry.wallet('canboso')
            : this.registry.supplierOrders('canboso'),
      persistInTx: async (c, data) => {
        if (endpoint === 'products')
          await this.persistProductsInTx(c, data as readonly SupplierOfferSnapshot[]);
      },
      mapError: (e) => {
        const code = e instanceof CanbosoError ? `CANBOSO_${e.canbosoCode}` : 'CANBOSO_READ_FAILED';
        return new SupplierReadError(
          code,
          e instanceof CanbosoError && e.canbosoCode === 'RATE_LIMITED' ? 429 : 503,
          e instanceof CanbosoError ? e.retryAfterMs : 0,
        );
      },
      onFreshHit: readAfter,
      readResult: readAfter,
    });
  }
}
