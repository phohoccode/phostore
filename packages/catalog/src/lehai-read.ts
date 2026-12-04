import type { Pool } from 'pg';
import { LehaiError, type LehaiSupplierAdapter } from '@sumistore/sumistore';
import {
  SupplierReadError,
  SupplierReadStateStore,
  type SupplierReadMetadataSnapshot,
  ensureOfferStoreProducts,
  syncSupplierOfferCategories,
} from './supplier-read-state-store.js';

type LehaiMetadata = SupplierReadMetadataSnapshot<'lehai'>;

/** Snapshot read/sync service for LeHai Premium Buyer API catalog and wallet. */
export class LehaiReadService {
  private readonly stateStore: SupplierReadStateStore<'lehai'>;

  constructor(
    private readonly pool: Pool,
    readonly adapter: LehaiSupplierAdapter,
    private readonly autoEnableOffers = false,
  ) {
    this.stateStore = new SupplierReadStateStore({
      pool,
      supplierId: 'lehai',
      lockKey: 73100064,
      notConfiguredCode: 'LEHAI_NOT_CONFIGURED',
      refreshInProgressCode: 'LEHAI_REFRESH_IN_PROGRESS',
      refreshCooldownCode: 'LEHAI_REFRESH_COOLDOWN',
      defaultReadErrorCode: 'LEHAI_READ_FAILED',
      auditAction: 'LEHAI_REFRESH',
    });
  }

  get isConfigured() {
    return this.adapter.client.configured;
  }

  async status() {
    const row = (
      await this.pool.query(
        `SELECT s.status, pc.enabled
         FROM suppliers s
         CROSS JOIN lehai_purchase_control pc
         WHERE s.id = 'lehai' AND pc.singleton`,
      )
    ).rows[0];
    const reads = await this.stateStore.statusReads();
    return {
      supplierId: 'lehai',
      configured: this.isConfigured,
      status: row?.status ?? 'DISABLED',
      purchaseEnabled: row?.enabled === true && row?.status === 'ENABLED',
      reads,
    };
  }

  catalogHealth() {
    return this.stateStore.catalogHealth(this.isConfigured);
  }

  refreshMetadata(
    endpoint: 'products' | 'balance' | 'orders',
    actor = 'system:catalog-scheduler',
  ): Promise<LehaiMetadata> {
    return this.refreshOnce(endpoint, actor, () =>
      this.stateStore.snapshotMetadata(this.isConfigured, endpoint),
    );
  }

  async snapshot(endpoint: 'products' | 'balance' | 'orders') {
    const row = (
      await this.pool.query(
        `SELECT data, fetched_at, last_attempt_at, error_code
         FROM supplier_read_state
         WHERE supplier_id = 'lehai' AND endpoint = $1`,
        [endpoint],
      )
    ).rows[0];
    return {
      supplier_id: 'lehai' as const,
      configured: this.isConfigured,
      fetched_at: row?.fetched_at ?? null,
      last_attempt_at: row?.last_attempt_at ?? null,
      is_stale: this.stateStore.isStale(this.isConfigured, row?.fetched_at, row?.error_code),
      error_code: !this.isConfigured ? 'LEHAI_NOT_CONFIGURED' : (row?.error_code ?? null),
      data: row?.data ?? null,
    };
  }

  refresh(endpoint: 'products' | 'balance' | 'orders', actor = 'system:catalog-scheduler') {
    return this.refreshOnce(endpoint, actor, () => this.snapshot(endpoint));
  }

  private refreshOnce<T>(
    endpoint: 'products' | 'balance' | 'orders',
    actor: string,
    readAfter: () => Promise<T>,
  ): Promise<T> {
    return this.stateStore.withLockedRefresh({
      configured: this.isConfigured,
      endpoint,
      actor,
      fetchData: () =>
        endpoint === 'products'
          ? this.adapter.getOffers()
          : endpoint === 'balance'
            ? this.adapter.getWallet()
            : this.adapter.getSupplierOrders(),
      persistInTx: async (c, data) => {
        if (endpoint !== 'products') return;
        const offers = data as Awaited<ReturnType<LehaiSupplierAdapter['getOffers']>>;
        await syncSupplierOfferCategories(c, 'lehai', offers);

        for (let offset = 0; offset < offers.length; offset += 100) {
          await c.query(
            `INSERT INTO supplier_offers(
               supplier_id, external_product_id, title, description, product_type,
               price_amount, price_currency, stock_count, stock_status, metadata, last_synced_at
             )
             SELECT 'lehai', x->>'externalId', x->>'title', x->>'description',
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
                 AND COALESCE(excluded.metadata->>'unsupportedReason', '') = ''
                 AND EXISTS(
                   SELECT 1 FROM lehai_purchase_control pc
                   JOIN suppliers s ON s.id = 'lehai'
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

        const externalIds = offers.map((offer) => offer.externalId);
        await ensureOfferStoreProducts(c, 'lehai', externalIds, true);

        if (this.autoEnableOffers && offers.length) {
          await c.query(
            `UPDATE supplier_offers
             SET enabled = true, updated_at = now()
             WHERE supplier_id = 'lehai'
               AND external_product_id = ANY($1::text[])
               AND NOT enabled
               AND product_type IN ('account', 'slot', 'upgrade_account')
               AND COALESCE(metadata->>'unsupportedReason', '') = ''
               AND price_currency = 'VND'
               AND price_amount IS NOT NULL
               AND price_amount > 0
               AND price_amount = trunc(price_amount)
               AND stock_status = 'IN_STOCK'
               AND COALESCE(stock_count, 0) > 0
               AND store_product_id IS NOT NULL
               AND EXISTS(
                 SELECT 1 FROM lehai_purchase_control pc
                 JOIN suppliers s ON s.id = 'lehai'
                 WHERE pc.singleton AND pc.enabled AND s.status = 'ENABLED'
               )`,
            [externalIds],
          );
        }
      },
      mapError: (error) =>
        new SupplierReadError(
          error instanceof LehaiError ? error.message : 'LEHAI_READ_FAILED',
          error instanceof LehaiError && error.httpStatus === 429 ? 429 : 503,
          error instanceof LehaiError ? error.retryAfterMs : 0,
        ),
      onFreshHit: readAfter,
      readResult: readAfter,
    });
  }
}
