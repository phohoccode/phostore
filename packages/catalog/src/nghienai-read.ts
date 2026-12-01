import type { Pool } from 'pg';
import { NghienaiError, type NghienaiSupplierAdapter } from '@sumistore/sumistore';
import { SupplierReadError } from './canboso-read.js';

type NghienaiMetadata = {
  supplier_id: 'nghienai';
  configured: boolean;
  fetched_at: Date | string | null;
  last_attempt_at: Date | string | null;
  is_stale: boolean;
  error_code: string | null;
};

/** Snapshot read/sync service for NghienAI B2B catalog, wallet, and orders. */
export class NghienaiReadService {
  constructor(
    private readonly pool: Pool,
    readonly adapter: NghienaiSupplierAdapter,
    private readonly autoEnableOffers = false,
  ) {}

  get isConfigured() {
    return this.adapter.client.configured;
  }

  async status() {
    const row = (
      await this.pool.query(
        `SELECT s.status, pc.enabled
         FROM suppliers s
         CROSS JOIN nghienai_purchase_control pc
         WHERE s.id = 'nghienai' AND pc.singleton`,
      )
    ).rows[0];
    const reads = (
      await this.pool.query(
        `SELECT endpoint, fetched_at, last_attempt_at, error_code
         FROM supplier_read_state
         WHERE supplier_id = 'nghienai'
         ORDER BY endpoint`,
      )
    ).rows;
    return {
      supplierId: 'nghienai',
      configured: this.isConfigured,
      status: row?.status ?? 'DISABLED',
      purchaseEnabled: row?.enabled === true && row?.status === 'ENABLED',
      reads,
    };
  }

  async catalogHealth() {
    const snapshot = await this.snapshotMetadata('products');
    return {
      supplierId: 'nghienai' as const,
      configured: this.isConfigured,
      freshness: !snapshot.fetched_at
        ? ('UNKNOWN' as const)
        : snapshot.is_stale
          ? ('STALE' as const)
          : ('FRESH' as const),
      fetchedAt: snapshot.fetched_at ? new Date(snapshot.fetched_at).toISOString() : null,
      lastAttemptAt: snapshot.last_attempt_at
        ? new Date(snapshot.last_attempt_at).toISOString()
        : null,
      refreshAvailableAt: snapshot.last_attempt_at
        ? new Date(new Date(snapshot.last_attempt_at).getTime() + 60000).toISOString()
        : null,
      errorCode: snapshot.error_code,
    };
  }

  private async snapshotMetadata(endpoint: 'products' | 'balance' | 'orders') {
    const row = (
      await this.pool.query(
        `SELECT fetched_at, last_attempt_at, error_code
         FROM supplier_read_state
         WHERE supplier_id = 'nghienai' AND endpoint = $1`,
        [endpoint],
      )
    ).rows[0];
    return {
      supplier_id: 'nghienai' as const,
      configured: this.isConfigured,
      fetched_at: row?.fetched_at ?? null,
      last_attempt_at: row?.last_attempt_at ?? null,
      is_stale:
        !this.isConfigured ||
        !row?.fetched_at ||
        !!row.error_code ||
        Date.now() - new Date(row.fetched_at).getTime() > 60000,
      error_code: !this.isConfigured ? 'NGHIENAI_NOT_CONFIGURED' : (row?.error_code ?? null),
    };
  }

  async refreshMetadata(
    endpoint: 'products' | 'balance' | 'orders',
    actor = 'system:catalog-scheduler',
  ) {
    return this.refreshOnce(endpoint, actor, false);
  }

  async snapshot(endpoint: 'products' | 'balance' | 'orders') {
    const row = (
      await this.pool.query(
        `SELECT data, fetched_at, last_attempt_at, error_code
         FROM supplier_read_state
         WHERE supplier_id = 'nghienai' AND endpoint = $1`,
        [endpoint],
      )
    ).rows[0];
    return {
      supplier_id: 'nghienai' as const,
      configured: this.isConfigured,
      fetched_at: row?.fetched_at ?? null,
      last_attempt_at: row?.last_attempt_at ?? null,
      is_stale:
        !this.isConfigured ||
        !row?.fetched_at ||
        !!row.error_code ||
        Date.now() - new Date(row.fetched_at).getTime() > 60000,
      error_code: !this.isConfigured ? 'NGHIENAI_NOT_CONFIGURED' : (row?.error_code ?? null),
      data: row?.data ?? null,
    };
  }

  async refresh(endpoint: 'products' | 'balance' | 'orders', actor = 'system:catalog-scheduler') {
    return this.refreshOnce(endpoint, actor, true);
  }

  private async refreshOnce(
    endpoint: 'products' | 'balance' | 'orders',
    actor: string,
    includeData: true,
  ): Promise<Awaited<ReturnType<NghienaiReadService['snapshot']>>>;
  private async refreshOnce(
    endpoint: 'products' | 'balance' | 'orders',
    actor: string,
    includeData: false,
  ): Promise<NghienaiMetadata>;
  private async refreshOnce(
    endpoint: 'products' | 'balance' | 'orders',
    actor: string,
    includeData: boolean,
  ) {
    if (!this.isConfigured) throw new SupplierReadError('NGHIENAI_NOT_CONFIGURED');
    const c = await this.pool.connect();
    let locked = false;
    try {
      locked =
        (
          await c.query(
            'SELECT pg_try_advisory_lock(73100063, hashtext(current_schema()||$1)) locked',
            [endpoint],
          )
        ).rows[0]?.locked === true;
      if (!locked) throw new SupplierReadError('NGHIENAI_REFRESH_IN_PROGRESS', 409);
      const previous = (
        await c.query(
          `SELECT last_attempt_at FROM supplier_read_state
           WHERE supplier_id = 'nghienai' AND endpoint = $1`,
          [endpoint],
        )
      ).rows[0];
      const wait = previous?.last_attempt_at
        ? 60000 - (Date.now() - new Date(previous.last_attempt_at).getTime())
        : 0;
      if (wait > 0) throw new SupplierReadError('NGHIENAI_REFRESH_COOLDOWN', 429, wait);

      await c.query(
        `INSERT INTO supplier_read_state(supplier_id, endpoint, last_attempt_at)
         VALUES ('nghienai', $1, clock_timestamp())
         ON CONFLICT(supplier_id, endpoint) DO UPDATE SET last_attempt_at = clock_timestamp()`,
        [endpoint],
      );

      try {
        const data =
          endpoint === 'products'
            ? await this.adapter.getOffers()
            : endpoint === 'balance'
              ? await this.adapter.getWallet()
              : await this.adapter.getSupplierOrders();

        await c.query('BEGIN');
        if (endpoint === 'products') {
          const offers = data as Awaited<ReturnType<NghienaiSupplierAdapter['getOffers']>>;
          const categories = new Map<string, string>();
          for (const offer of offers) {
            const id = offer.metadata?.categoryId;
            const name = offer.metadata?.categoryName;
            if (typeof id === 'string' && id && typeof name === 'string' && name.trim()) {
              categories.set(id, name.trim());
            }
          }
          if (categories.size) {
            await c.query(
              `INSERT INTO categories(supplier_category_id, name, active, fetched_at)
               SELECT 'nghienai:' || x.id, x.name, true, clock_timestamp()
               FROM jsonb_to_recordset($1::jsonb) AS x(id text, name text)
               ORDER BY x.id
               ON CONFLICT(supplier_category_id) DO UPDATE SET
                 name = excluded.name,
                 active = true,
                 fetched_at = excluded.fetched_at,
                 updated_at = clock_timestamp()`,
              [JSON.stringify([...categories].map(([id, name]) => ({ id, name })))],
            );
          }
          await c.query(
            `UPDATE categories SET active = false, fetched_at = clock_timestamp()
             WHERE supplier_category_id LIKE 'nghienai:%'
               AND NOT (supplier_category_id = ANY($1::text[]))`,
            [[...categories.keys()].map((id) => `nghienai:${id}`)],
          );

          for (let offset = 0; offset < offers.length; offset += 100) {
            await c.query(
              `INSERT INTO supplier_offers(
                 supplier_id, external_product_id, title, description, product_type,
                 price_amount, price_currency, stock_count, stock_status, metadata, last_synced_at
               )
               SELECT 'nghienai', x->>'externalId', x->>'title', x->>'description',
                 x->>'productType', (x->'price'->>'amount')::numeric, x->'price'->>'currency',
                 (x->>'stockCount')::integer, x->>'stockStatus', x->'metadata', clock_timestamp()
               FROM jsonb_array_elements($1::jsonb) x
               ON CONFLICT(supplier_id, external_product_id) DO UPDATE SET
                 title = excluded.title,
                 description = COALESCE(excluded.description, supplier_offers.description),
                 product_type = excluded.product_type,
                 enabled = supplier_offers.enabled
                   AND excluded.price_currency = 'VND'
                   AND excluded.price_amount > 0
                   AND excluded.price_amount = trunc(excluded.price_amount)
                   AND excluded.product_type IN ('account', 'slot', 'upgrade_account')
                   AND EXISTS(
                     SELECT 1 FROM nghienai_purchase_control pc
                     JOIN suppliers s ON s.id = 'nghienai'
                     WHERE pc.singleton AND pc.enabled AND s.status = 'ENABLED'
                   ),
                 price_amount = excluded.price_amount,
                 price_currency = excluded.price_currency,
                 stock_count = excluded.stock_count,
                 stock_status = excluded.stock_status,
                 metadata = excluded.metadata,
                 last_synced_at = excluded.last_synced_at,
                 updated_at = clock_timestamp()`,
              [JSON.stringify(offers.slice(offset, offset + 100))],
            );
          }

          await c.query(
            `INSERT INTO store_products(supplier_offer_id, display_name, display_description, sellable)
             SELECT id, COALESCE(title, external_product_id), description, false
             FROM supplier_offers
             WHERE supplier_id = 'nghienai'
               AND external_product_id = ANY($1::text[])
               AND store_product_id IS NULL
             ORDER BY id
             ON CONFLICT(supplier_offer_id) DO NOTHING`,
            [offers.map((offer) => offer.externalId)],
          );

          if (this.autoEnableOffers && offers.length) {
            await c.query(
              `UPDATE supplier_offers
               SET enabled = true, updated_at = now()
               WHERE supplier_id = 'nghienai'
                 AND external_product_id = ANY($1::text[])
                 AND NOT enabled
                 AND product_type IN ('account', 'slot', 'upgrade_account')
                 AND price_currency = 'VND'
                 AND price_amount IS NOT NULL
                 AND price_amount > 0
                 AND price_amount = trunc(price_amount)
                 AND stock_status = 'IN_STOCK'
                 AND COALESCE(stock_count, 0) > 0
                 AND store_product_id IS NOT NULL
                 AND EXISTS(
                   SELECT 1 FROM nghienai_purchase_control pc
                   JOIN suppliers s ON s.id = 'nghienai'
                   WHERE pc.singleton AND pc.enabled AND s.status = 'ENABLED'
                 )`,
              [offers.map((offer) => offer.externalId)],
            );
          }
        }

        await c.query(
          `UPDATE supplier_read_state
           SET data = $2::jsonb, fetched_at = clock_timestamp(), error_code = NULL
           WHERE supplier_id = 'nghienai' AND endpoint = $1`,
          [endpoint, JSON.stringify(data)],
        );
        await c.query(
          `INSERT INTO audit_logs(action, aggregate_type, metadata)
           VALUES ('NGHIENAI_REFRESH', 'supplier', jsonb_build_object('actor', $1::text, 'endpoint', $2::text))`,
          [actor, endpoint],
        );
        await c.query('COMMIT');
      } catch (error) {
        await c.query('ROLLBACK').catch(() => {});
        const code = error instanceof NghienaiError ? error.message : 'NGHIENAI_READ_FAILED';
        await c.query(
          `UPDATE supplier_read_state SET error_code = $2
           WHERE supplier_id = 'nghienai' AND endpoint = $1`,
          [endpoint, code],
        );
        throw new SupplierReadError(code);
      }

      return includeData ? this.snapshot(endpoint) : this.snapshotMetadata(endpoint);
    } finally {
      let discard = false;
      if (locked) {
        try {
          discard =
            (
              await c.query(
                'SELECT pg_advisory_unlock(73100063, hashtext(current_schema()||$1)) unlocked',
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
