import type { Pool } from 'pg';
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

export class SupplierReadError extends Error {
  constructor(
    readonly code: string,
    readonly httpStatus = 503,
    readonly retryAfterMs = 0,
  ) {
    super(code);
  }
}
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
type SupplierReadMetadata = Omit<SupplierReadSnapshot, 'data'>;
export class CanbosoReadService {
  private readonly pending = new Map<CanbosoEndpoint, Promise<SupplierReadSnapshot>>();
  private readonly pendingMetadata = new Map<CanbosoEndpoint, Promise<SupplierReadMetadata>>();
  constructor(
    private readonly pool: Pool,
    private readonly registry: SupplierRegistry,
    private readonly configured: boolean,
    private readonly autoEnableOffers = false,
  ) {}
  get isConfigured(): boolean {
    return this.configured;
  }
  async catalogHealth(): Promise<CatalogSupplierHealth> {
    const row = (
      await this.pool.query(`SELECT fetched_at,last_attempt_at,error_code FROM supplier_read_state
      WHERE supplier_id='canboso' AND endpoint='products'`)
    ).rows[0];
    const quota = (
      await this.pool
        .query(`SELECT CASE WHEN isfinite(blocked_until) THEN blocked_until END AS blocked_until
      FROM supplier_read_quota WHERE supplier_id='canboso'`)
    ).rows[0];
    const fetchedAt = row?.fetched_at ? new Date(row.fetched_at).toISOString() : null;
    const next = Math.max(
      row?.last_attempt_at ? new Date(row.last_attempt_at).getTime() + 60000 : 0,
      quota?.blocked_until ? new Date(quota.blocked_until).getTime() : 0,
    );
    return {
      supplierId: 'canboso',
      configured: this.configured,
      freshness: !fetchedAt
        ? 'UNKNOWN'
        : !this.configured || row.error_code || Date.now() - new Date(fetchedAt).getTime() > 60000
          ? 'STALE'
          : 'FRESH',
      fetchedAt,
      lastAttemptAt: row?.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
      refreshAvailableAt: next ? new Date(next).toISOString() : null,
      errorCode: !this.configured
        ? 'CANBOSO_NOT_CONFIGURED'
        : (row?.error_code ?? (!fetchedAt ? 'CANBOSO_SNAPSHOT_NOT_AVAILABLE' : null)),
    };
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
    const nextAttempt = Math.max(
      row?.last_attempt_at ? new Date(row.last_attempt_at).getTime() + 60000 : 0,
      quota?.blocked_until ? new Date(quota.blocked_until).getTime() : 0,
    );
    const metadata = {
      configured: this.configured,
      refresh_available_at: nextAttempt > 0 ? new Date(nextAttempt).toISOString() : null,
    };
    if (!row?.fetched_at && endpoint === 'balance')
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
    if (!row?.fetched_at)
      throw new SupplierReadError(
        this.configured ? 'CANBOSO_SNAPSHOT_NOT_AVAILABLE' : 'CANBOSO_NOT_CONFIGURED',
      );
    const fetchedAt = new Date(row.fetched_at).toISOString();
    const stale =
      !!row.error_code || !this.configured || Date.now() - new Date(fetchedAt).getTime() > 60000;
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
    const current = this.refreshOnce(endpoint, false).finally(() =>
      this.pendingMetadata.delete(endpoint),
    );
    this.pendingMetadata.set(endpoint, current);
    return current;
  }
  refresh(endpoint: CanbosoEndpoint): Promise<SupplierReadSnapshot> {
    const task = this.pending.get(endpoint);
    if (task) return task;
    const current = this.refreshOnce(endpoint, true).finally(() => this.pending.delete(endpoint));
    this.pending.set(endpoint, current);
    return current;
  }
  private async snapshotMetadata(endpoint: CanbosoEndpoint): Promise<SupplierReadMetadata> {
    const row = (
      await this.pool.query(
        `SELECT fetched_at,last_attempt_at,error_code
         FROM supplier_read_state WHERE supplier_id='canboso' AND endpoint=$1`,
        [endpoint],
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
    const fetchedAt = row?.fetched_at ? new Date(row.fetched_at).toISOString() : null;
    const nextAttempt = Math.max(
      row?.last_attempt_at ? new Date(row.last_attempt_at).getTime() + 60000 : 0,
      quota?.blocked_until ? new Date(quota.blocked_until).getTime() : 0,
    );
    return {
      supplier_id: 'canboso',
      fetched_at: fetchedAt,
      last_attempt_at: row?.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null,
      is_stale:
        !fetchedAt ||
        !this.configured ||
        !!row?.error_code ||
        Date.now() - new Date(fetchedAt).getTime() > 60000,
      error_code: !this.configured
        ? 'CANBOSO_NOT_CONFIGURED'
        : (row?.error_code ?? (!fetchedAt ? 'CANBOSO_SNAPSHOT_NOT_AVAILABLE' : null)),
      configured: this.configured,
      refresh_available_at: nextAttempt > 0 ? new Date(nextAttempt).toISOString() : null,
    };
  }
  private async refreshOnce(
    endpoint: CanbosoEndpoint,
    includeData: true,
  ): Promise<SupplierReadSnapshot>;
  private async refreshOnce(
    endpoint: CanbosoEndpoint,
    includeData: false,
  ): Promise<SupplierReadMetadata>;
  private async refreshOnce(endpoint: CanbosoEndpoint, includeData: boolean) {
    if (!this.configured) throw new SupplierReadError('CANBOSO_NOT_CONFIGURED');
    const c = await this.pool.connect();
    let locked = false;
    try {
      locked =
        (
          await c.query(
            'SELECT pg_try_advisory_lock(73100060,hashtext(current_schema()||$1)) locked',
            [endpoint],
          )
        ).rows[0]?.locked === true;
      if (!locked) throw new SupplierReadError('CANBOSO_REFRESH_IN_PROGRESS', 409);
      const previous = (
        await c.query(
          "SELECT fetched_at,last_attempt_at,error_code FROM supplier_read_state WHERE supplier_id='canboso' AND endpoint=$1",
          [endpoint],
        )
      ).rows[0];
      if (
        previous?.fetched_at &&
        !previous.error_code &&
        Date.now() - new Date(previous.fetched_at).getTime() < 60000
      )
        return includeData ? this.snapshot(endpoint) : this.snapshotMetadata(endpoint);
      if (
        previous?.last_attempt_at &&
        Date.now() - new Date(previous.last_attempt_at).getTime() < 60000
      )
        throw new SupplierReadError(
          'CANBOSO_REFRESH_COOLDOWN',
          429,
          Math.max(1, 60000 - (Date.now() - new Date(previous.last_attempt_at).getTime())),
        );
      await c.query(
        `INSERT INTO supplier_read_state(supplier_id,endpoint,last_attempt_at) VALUES('canboso',$1,clock_timestamp())
        ON CONFLICT(supplier_id,endpoint) DO UPDATE SET last_attempt_at=clock_timestamp()`,
        [endpoint],
      );
      try {
        const data =
          endpoint === 'products'
            ? await this.registry.offers('canboso')
            : endpoint === 'balance'
              ? await this.registry.wallet('canboso')
              : await this.registry.supplierOrders('canboso');
        await c.query('BEGIN');
        if (endpoint === 'products') {
          const offers = data as readonly SupplierOfferSnapshot[];
          // Entire response is validated before BEGIN; batches commit together. Missing offers are retained.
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
          // CanBoSo has no categories endpoint. The normalized emoji grouping is
          // persisted as a namespaced category so Admin filtering remains useful
          // without colliding with SumiStore or another native supplier.
          const categoryKeys = [
            ...new Set(
              offers.flatMap((offer) => {
                const id = offer.metadata.categoryId;
                const name = offer.metadata.categoryName;
                return typeof id === 'string' && typeof name === 'string' && name.trim()
                  ? [`canboso:${id}`]
                  : [];
              }),
            ),
          ];
          await c.query(
            `WITH input AS (
               SELECT DISTINCT
                 'canboso:' || NULLIF(x->'metadata'->>'categoryId','') AS supplier_category_id,
                 NULLIF(trim(x->'metadata'->>'categoryName'),'') AS name
               FROM jsonb_array_elements($1::jsonb) x
             )
             INSERT INTO categories(supplier_category_id,name,active,fetched_at)
             SELECT supplier_category_id,name,true,clock_timestamp()
             FROM input
             WHERE supplier_category_id IS NOT NULL AND name IS NOT NULL
             ON CONFLICT(supplier_category_id) DO UPDATE SET
               name=excluded.name,active=true,fetched_at=excluded.fetched_at`,
            [JSON.stringify(offers)],
          );
          await c.query(
            `UPDATE categories SET active=false,fetched_at=clock_timestamp()
             WHERE supplier_category_id LIKE 'canboso:%'
               AND NOT (supplier_category_id = ANY($1::text[]))`,
            [categoryKeys],
          );
          // Match SumiStore: every observed source product enters the shop catalog
          // automatically, unpublished and unpriced. Existing admin overrides are immutable here.
          await c.query(
            `INSERT INTO store_products(supplier_offer_id,display_name,display_description,sellable)
            SELECT id,COALESCE(title,external_product_id),description,false
            FROM supplier_offers WHERE supplier_id='canboso'
              AND external_product_id=ANY($1::text[])
              AND last_synced_at IS NOT NULL AND store_product_id IS NULL
            ORDER BY id ON CONFLICT(supplier_offer_id) DO NOTHING`,
            [offers.map((offer) => offer.externalId)],
          );
          // Once the operator has enabled the source, keep newly eligible
          // offers in the same ready state as SumiStore. They remain
          // unpublished until the store product itself is explicitly
          // published by Admin. The deployment purchase gate must also be
          // live; a read-only runtime never changes offer enablement.
          if (this.autoEnableOffers)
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
        await c.query(
          "UPDATE supplier_read_state SET data=$2::jsonb,fetched_at=clock_timestamp(),error_code=NULL WHERE supplier_id='canboso' AND endpoint=$1",
          [endpoint, JSON.stringify(data)],
        );
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        const code = e instanceof CanbosoError ? `CANBOSO_${e.canbosoCode}` : 'CANBOSO_READ_FAILED';
        await c.query(
          "UPDATE supplier_read_state SET error_code=$2 WHERE supplier_id='canboso' AND endpoint=$1",
          [endpoint, code],
        );
        throw new SupplierReadError(
          code,
          e instanceof CanbosoError && e.canbosoCode === 'RATE_LIMITED' ? 429 : 503,
          e instanceof CanbosoError ? e.retryAfterMs : 0,
        );
      }
      return includeData ? this.snapshot(endpoint) : this.snapshotMetadata(endpoint);
    } finally {
      let discard = false;
      if (locked) {
        try {
          discard =
            (
              await c.query(
                'SELECT pg_advisory_unlock(73100060,hashtext(current_schema()||$1)) unlocked',
                [endpoint],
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
