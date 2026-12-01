import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { VuaviaError, type VuaviaSupplierAdapter } from '@sumistore/sumistore';
import {
  SupplierReadError,
  SupplierReadStateStore,
  type SupplierReadMetadataSnapshot,
  ensureOfferStoreProducts,
  syncSupplierOfferCategories,
} from './supplier-read-state-store.js';

type VuaviaMetadata = SupplierReadMetadataSnapshot<'vuavia'>;

/** Uses the existing offer/draft/read-state tables. No delivery bodies are cached. */
export class VuaviaReadService {
  private readonly stateStore: SupplierReadStateStore<'vuavia'>;

  constructor(
    private readonly pool: Pool,
    readonly adapter: VuaviaSupplierAdapter,
  ) {
    this.stateStore = new SupplierReadStateStore({
      pool,
      supplierId: 'vuavia',
      lockKey: 73100061,
      notConfiguredCode: 'VUAVIA_NOT_CONFIGURED',
      refreshInProgressCode: 'VUAVIA_REFRESH_IN_PROGRESS',
      refreshCooldownCode: 'VUAVIA_REFRESH_COOLDOWN',
      defaultReadErrorCode: 'VUAVIA_READ_FAILED',
      auditAction: 'VUAVIA_REFRESH',
    });
  }

  get isConfigured() {
    return this.adapter.client.configured;
  }

  async status() {
    const row = (
      await this.pool.query(`SELECT s.status,pc.enabled,pc.currency_verified,
      pc.approved_at FROM suppliers s CROSS JOIN vuavia_purchase_control pc WHERE s.id='vuavia' AND pc.singleton`)
    ).rows[0];
    const reads = await this.stateStore.statusReads();
    return {
      supplierId: 'vuavia',
      configured: this.isConfigured,
      status: row?.status ?? 'DISABLED',
      purchaseEnabled: row?.enabled === true && row?.status === 'ENABLED',
      currencyVerified: row?.currency_verified === true,
      approvedAt: row?.approved_at ?? null,
      reads,
    };
  }

  catalogHealth() {
    return this.stateStore.catalogHealth(this.isConfigured);
  }

  /** Refreshes the persisted snapshot without reading its JSONB body back. */
  refreshMetadata(
    endpoint: 'products' | 'balance' | 'orders',
    actor = 'system:catalog-scheduler',
  ): Promise<VuaviaMetadata> {
    return this.refreshOnce(endpoint, actor, () =>
      this.stateStore.snapshotMetadata(this.isConfigured, endpoint),
    );
  }

  async snapshot(endpoint: 'products' | 'balance' | 'orders') {
    const row = (
      await this.pool.query(
        `SELECT data,fetched_at,last_attempt_at,error_code
         FROM supplier_read_state WHERE supplier_id='vuavia' AND endpoint=$1`,
        [endpoint],
      )
    ).rows[0];
    // Relabel existing wallet snapshots without changing the amount, freshness or
    // purchase approval. The owner confirmed the wallet denomination as VND.
    const data = row?.data ?? null;
    const walletData =
      endpoint === 'balance' && data?.money?.currency === 'UNVERIFIED'
        ? { ...data, money: { ...data.money, currency: 'VND' } }
        : data;
    return {
      supplier_id: 'vuavia' as const,
      configured: this.isConfigured,
      fetched_at: row?.fetched_at ?? null,
      last_attempt_at: row?.last_attempt_at ?? null,
      is_stale: this.stateStore.isStale(this.isConfigured, row?.fetched_at, row?.error_code),
      error_code: !this.isConfigured ? 'VUAVIA_NOT_CONFIGURED' : (row?.error_code ?? null),
      data: walletData,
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
            : this.listOrders({ page: 0, size: 100 }),
      persistInTx: async (c, data) => {
        if (endpoint !== 'products') return;
        const offers = data as Awaited<ReturnType<VuaviaSupplierAdapter['getOffers']>>;
        await syncSupplierOfferCategories(c, 'vuavia', offers);
        for (let offset = 0; offset < offers.length; offset += 100) {
          await c.query(
            `INSERT INTO supplier_offers(supplier_id,external_product_id,title,description,product_type,
            price_amount,price_currency,stock_count,stock_status,metadata,last_synced_at)
            SELECT 'vuavia',x->>'externalId',x->>'title',NULL,'opaque',(x->'price'->>'amount')::numeric,
              $2,(x->>'stockCount')::integer,x->>'stockStatus',x->'metadata',clock_timestamp()
            FROM jsonb_array_elements($1::jsonb) x
            ON CONFLICT(supplier_id,external_product_id) DO UPDATE SET title=excluded.title,
              enabled=supplier_offers.enabled AND excluded.price_currency='VND'
                AND excluded.price_amount>0 AND excluded.price_amount=trunc(excluded.price_amount)
                AND COALESCE(excluded.metadata->>'deliveryType','') IN ('AUTO','MANUAL')
                AND EXISTS(SELECT 1 FROM vuavia_purchase_control pc JOIN suppliers s ON s.id='vuavia'
                  WHERE pc.singleton AND pc.enabled AND pc.currency_verified AND s.status='ENABLED'),
              price_amount=excluded.price_amount,price_currency=excluded.price_currency,stock_count=excluded.stock_count,
              stock_status=excluded.stock_status,metadata=excluded.metadata,last_synced_at=excluded.last_synced_at,updated_at=clock_timestamp()`,
            [JSON.stringify(offers.slice(offset, offset + 100)), 'VND'],
          );
        }
        await ensureOfferStoreProducts(
          c,
          'vuavia',
          offers.map((offer) => offer.externalId),
          false,
        );
      },
      mapError: (error) =>
        new SupplierReadError(error instanceof VuaviaError ? error.message : 'VUAVIA_READ_FAILED'),
      onFreshHit: readAfter,
      readResult: readAfter,
    });
  }

  listProducts(query: Parameters<VuaviaSupplierAdapter['client']['listProducts']>[0]) {
    return this.adapter.client.listProducts(query);
  }

  async listOrders(query: Parameters<VuaviaSupplierAdapter['client']['listOrders']>[0]) {
    const page = await this.adapter.client.listOrders(query);
    return {
      ...page,
      content: page.content.map((order) => ({
        id: order.id,
        productName: order.productName ?? null,
        status: order.status,
        totalAmount: order.totalAmount,
        currency: 'UNVERIFIED',
        quantity: order.quantity,
        createdAt: order.createdAt,
      })),
    };
  }

  async order(id: number) {
    const order = await this.adapter.client.getOrder(id);
    return {
      id: order.id,
      productName: order.productName ?? null,
      status: order.status,
      totalAmount: order.totalAmount,
      currency: 'UNVERIFIED',
      quantity: order.quantity,
      createdAt: order.createdAt,
      deliveredCount: order.deliveredItems.length,
    };
  }

  async reconciliation(page = 0, size = 20) {
    return (
      await this.pool.query(
        `SELECT s.order_id,s.id AS purchase_id,s.state,s.supplier_order_code,
      s.last_error_code,s.supplier_poll_count,s.supplier_next_poll_at,s.supplier_poll_enabled,
      r.status AS reconciliation_status FROM supplier_purchases s LEFT JOIN reconciliation_cases r ON r.order_id=s.order_id
      WHERE s.supplier_id='vuavia' AND s.state IN ('RECONCILING','FAILED') ORDER BY s.started_at DESC,s.id LIMIT $1 OFFSET $2`,
        [size, page * size],
      )
    ).rows;
  }

  /** Owner attests an exact vendor reference from independent evidence, never a fuzzy match. */
  async bindReference(
    orderId: string,
    externalOrderId: number,
    verificationReference: string,
    actor: string,
  ) {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const result = await c.query(
        `UPDATE supplier_purchases SET supplier_order_code=$2,
        supplier_poll_enabled=true,supplier_next_poll_at=clock_timestamp(),supplier_poll_count=0
        WHERE supplier_id='vuavia' AND order_id=$1 AND state='RECONCILING' AND supplier_order_code IS NULL
          AND EXISTS(SELECT 1 FROM orders o WHERE o.id=order_id AND o.payment_state='PAID' AND o.refund_state='NONE')
        RETURNING id`,
        [orderId, String(externalOrderId)],
      );
      if (result.rowCount !== 1)
        throw new SupplierReadError('VUAVIA_REFERENCE_BINDING_UNAVAILABLE', 409);
      await c.query(
        `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
        VALUES('VUAVIA_BIND_REFERENCE','order',$1,jsonb_build_object('actor',$2::text,'supplierOrderId',$3::text,'verificationHash',$4::text))`,
        [
          orderId,
          actor,
          String(externalOrderId),
          createHash('sha256').update(verificationReference).digest('hex'),
        ],
      );
      await c.query('COMMIT');
      return { orderId, supplierOrderId: String(externalOrderId), supplierPosts: 0 };
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally {
      c.release();
    }
  }
}
