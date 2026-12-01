import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { VuaviaError, type VuaviaSupplierAdapter } from '@sumistore/sumistore';
import { SupplierReadError } from './canboso-read.js';

type VuaviaMetadata = {
  supplier_id: 'vuavia';
  configured: boolean;
  fetched_at: Date | string | null;
  last_attempt_at: Date | string | null;
  is_stale: boolean;
  error_code: string | null;
};

/** Uses the existing offer/draft/read-state tables. No delivery bodies are cached. */
export class VuaviaReadService {
  constructor(
    private readonly pool: Pool,
    readonly adapter: VuaviaSupplierAdapter,
  ) {}
  get isConfigured() {
    return this.adapter.client.configured;
  }

  async status() {
    const row = (
      await this.pool.query(`SELECT s.status,pc.enabled,pc.currency_verified,
      pc.approved_at FROM suppliers s CROSS JOIN vuavia_purchase_control pc WHERE s.id='vuavia' AND pc.singleton`)
    ).rows[0];
    const reads = (
      await this.pool.query(`SELECT endpoint,fetched_at,last_attempt_at,error_code
      FROM supplier_read_state WHERE supplier_id='vuavia' ORDER BY endpoint`)
    ).rows;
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
  async catalogHealth() {
    const snapshot = await this.snapshotMetadata('products');
    return {
      supplierId: 'vuavia' as const,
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
        `SELECT fetched_at,last_attempt_at,error_code
         FROM supplier_read_state WHERE supplier_id='vuavia' AND endpoint=$1`,
        [endpoint],
      )
    ).rows[0];
    return {
      supplier_id: 'vuavia' as const,
      configured: this.isConfigured,
      fetched_at: row?.fetched_at ?? null,
      last_attempt_at: row?.last_attempt_at ?? null,
      is_stale:
        !this.isConfigured ||
        !row?.fetched_at ||
        !!row.error_code ||
        Date.now() - new Date(row.fetched_at).getTime() > 60000,
      error_code: !this.isConfigured ? 'VUAVIA_NOT_CONFIGURED' : (row?.error_code ?? null),
    };
  }
  /** Refreshes the persisted snapshot without reading its JSONB body back. */
  async refreshMetadata(
    endpoint: 'products' | 'balance' | 'orders',
    actor = 'system:catalog-scheduler',
  ) {
    return this.refreshOnce(endpoint, actor, false);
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
      supplier_id: 'vuavia',
      configured: this.isConfigured,
      fetched_at: row?.fetched_at ?? null,
      last_attempt_at: row?.last_attempt_at ?? null,
      is_stale:
        !this.isConfigured ||
        !row?.fetched_at ||
        !!row.error_code ||
        Date.now() - new Date(row.fetched_at).getTime() > 60000,
      error_code: !this.isConfigured ? 'VUAVIA_NOT_CONFIGURED' : (row?.error_code ?? null),
      data: walletData,
    };
  }
  async refresh(endpoint: 'products' | 'balance' | 'orders', actor = 'system:catalog-scheduler') {
    return this.refreshOnce(endpoint, actor, true);
  }
  private async refreshOnce(
    endpoint: 'products' | 'balance' | 'orders',
    actor: string,
    includeData: true,
  ): Promise<Awaited<ReturnType<VuaviaReadService['snapshot']>>>;
  private async refreshOnce(
    endpoint: 'products' | 'balance' | 'orders',
    actor: string,
    includeData: false,
  ): Promise<VuaviaMetadata>;
  private async refreshOnce(
    endpoint: 'products' | 'balance' | 'orders',
    actor: string,
    includeData: boolean,
  ) {
    if (!this.isConfigured) throw new SupplierReadError('VUAVIA_NOT_CONFIGURED');
    const c = await this.pool.connect();
    let locked = false;
    try {
      locked =
        (
          await c.query(
            'SELECT pg_try_advisory_lock(73100061,hashtext(current_schema()||$1)) locked',
            [endpoint],
          )
        ).rows[0]?.locked === true;
      if (!locked) throw new SupplierReadError('VUAVIA_REFRESH_IN_PROGRESS', 409);
      const previous = (
        await c.query(
          `SELECT last_attempt_at FROM supplier_read_state WHERE supplier_id='vuavia' AND endpoint=$1`,
          [endpoint],
        )
      ).rows[0];
      const wait = previous?.last_attempt_at
        ? 60000 - (Date.now() - new Date(previous.last_attempt_at).getTime())
        : 0;
      if (wait > 0) throw new SupplierReadError('VUAVIA_REFRESH_COOLDOWN', 429, wait);
      await c.query(
        `INSERT INTO supplier_read_state(supplier_id,endpoint,last_attempt_at) VALUES('vuavia',$1,clock_timestamp())
        ON CONFLICT(supplier_id,endpoint) DO UPDATE SET last_attempt_at=clock_timestamp()`,
        [endpoint],
      );
      try {
        const data =
          endpoint === 'products'
            ? await this.adapter.getOffers()
            : endpoint === 'balance'
              ? await this.adapter.getWallet()
              : await this.listOrders({ page: 0, size: 100 });
        await c.query('BEGIN');
        if (endpoint === 'products') {
          const offers = data as Awaited<ReturnType<VuaviaSupplierAdapter['getOffers']>>;
          const categories = new Map<string, string>();
          for (const offer of offers) {
            const id = offer.metadata?.categoryId;
            const name = offer.metadata?.categoryName;
            if (id != null && typeof name === 'string' && name.trim())
              categories.set(String(id), name.trim());
          }
          if (categories.size)
            await c.query(
              `INSERT INTO categories(supplier_category_id,name,active,fetched_at)
            SELECT 'vuavia:'||x.id,x.name,true,clock_timestamp()
            FROM jsonb_to_recordset($1::jsonb) AS x(id text,name text)
            ORDER BY x.id
            ON CONFLICT(supplier_category_id) DO UPDATE SET
              name=excluded.name,active=true,fetched_at=excluded.fetched_at,updated_at=clock_timestamp()`,
              [JSON.stringify([...categories].map(([id, name]) => ({ id, name })))],
            );
          await c.query(
            `UPDATE categories SET active=false,fetched_at=clock_timestamp()
            WHERE supplier_category_id LIKE 'vuavia:%'
              AND NOT (supplier_category_id=ANY($1::text[]))`,
            [[...categories.keys()].map((id) => `vuavia:${id}`)],
          );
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
          await c.query(
            `INSERT INTO store_products(supplier_offer_id,display_name,sellable)
            SELECT id,title,false FROM supplier_offers WHERE supplier_id='vuavia'
              AND external_product_id=ANY($1::text[]) AND store_product_id IS NULL
            ORDER BY id ON CONFLICT(supplier_offer_id) DO NOTHING`,
            [offers.map((offer) => offer.externalId)],
          );
        }
        await c.query(
          `UPDATE supplier_read_state SET data=$2::jsonb,fetched_at=clock_timestamp(),error_code=NULL
          WHERE supplier_id='vuavia' AND endpoint=$1`,
          [endpoint, JSON.stringify(data)],
        );
        await c.query(
          `INSERT INTO audit_logs(action,aggregate_type,metadata)
          VALUES('VUAVIA_REFRESH','supplier',jsonb_build_object('actor',$1::text,'endpoint',$2::text))`,
          [actor, endpoint],
        );
        await c.query('COMMIT');
      } catch (error) {
        await c.query('ROLLBACK').catch(() => {});
        const code = error instanceof VuaviaError ? error.message : 'VUAVIA_READ_FAILED';
        await c.query(
          `UPDATE supplier_read_state SET error_code=$2 WHERE supplier_id='vuavia' AND endpoint=$1`,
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
                'SELECT pg_advisory_unlock(73100061,hashtext(current_schema()||$1)) unlocked',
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
  async listProducts(query: Parameters<VuaviaSupplierAdapter['client']['listProducts']>[0]) {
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
