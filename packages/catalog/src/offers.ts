import type { QueryResultRow } from 'pg';
import { z } from 'zod';
import type { CatalogSourceOfferPage } from '@sumistore/contracts';
import { CatalogError } from './sync.js';
import { SUPPLIER_ID_PATTERN } from '@sumistore/contracts';

export const offerQuerySchema = z
  .object({
    supplierId: z.string().regex(SUPPLIER_ID_PATTERN).optional(),
    search: z.string().max(200).default(''),
    imported: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

/** Source inventory has its own identity and money contract, never a synthetic store product. */
export class CatalogOffers {
  private supplierIdsCache: { expiresAt: number; ids: Set<string> } | null = null;

  constructor(
    private readonly pool: {
      query(sql: string, values?: unknown[]): Promise<{ rows: QueryResultRow[] }>;
    },
    private readonly maxAgeSeconds = 60,
  ) {}

  private async supplierKnown(id: string): Promise<boolean> {
    const now = Date.now();
    if (!this.supplierIdsCache || this.supplierIdsCache.expiresAt <= now) {
      const rows = await this.pool.query(`SELECT id FROM suppliers ORDER BY id`);
      this.supplierIdsCache = {
        expiresAt: now + 30_000,
        ids: new Set(rows.rows.map((row) => String(row.id))),
      };
    }
    return this.supplierIdsCache.ids.has(id);
  }

  async list(input: unknown): Promise<CatalogSourceOfferPage> {
    const parsed = offerQuerySchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    const q = parsed.data;
    // Registry gate: a well-formed id that is not registered fails closed (no SumiStore fallback).
    if (q.supplierId) {
      if (!(await this.supplierKnown(q.supplierId)))
        throw new CatalogError('INVALID_SUPPLIER_ID', 400);
    }
    const result = await this.pool.query(
      `WITH filtered AS MATERIALIZED (
      SELECT projected.id,projected.supplier_id,projected.supplier_product_id AS external_product_id,
        projected.name AS title,projected.description,COALESCE(projected.product_type,'account') AS product_type,
        CASE WHEN projected.supplier_id='sumistore' THEN projected.cost_price_vnd::text ELSE offer.price_amount::text END AS amount,
        CASE WHEN projected.supplier_id='sumistore' THEN 'VND' ELSE offer.price_currency END AS currency,
        projected.stock_qty AS stock_count,projected.stock_status,
        projected.purchase_requirements,store.id AS store_product_id,
        projected.synced_at AS fetched_at,
        COALESCE(offer.updated_at,store.updated_at,projected.synced_at) AS updated_at
      FROM catalog_supplier_projection projected
      LEFT JOIN supplier_offers offer ON offer.id=projected.id
      LEFT JOIN store_products store ON COALESCE(store.supplier_product_id,store.supplier_offer_id)=projected.id
      WHERE ($1::text IS NULL OR projected.supplier_id=$1)
        AND ($2='' OR COALESCE(projected.name,'') ILIKE '%'||$2||'%' OR projected.supplier_product_id ILIKE '%'||$2||'%')
        AND ($3::boolean IS NULL OR (store.id IS NOT NULL)=$3)
    ), page AS (SELECT * FROM filtered ORDER BY title,id LIMIT $4 OFFSET $5)
    SELECT totals.total,page.* FROM (SELECT count(*)::integer AS total FROM filtered) totals LEFT JOIN page ON true
    ORDER BY page.title,page.id`,
      [q.supplierId ?? null, q.search, q.imported ?? null, q.limit, (q.page - 1) * q.limit],
    );
    return {
      page: q.page,
      limit: q.limit,
      total: result.rows[0]?.total ?? 0,
      items: result.rows
        .filter((r) => r.id != null)
        .map((r) => ({
          offerId: r.id,
          supplierId: r.supplier_id,
          externalProductId: r.external_product_id,
          title: r.title,
          description: r.description,
          productType: r.product_type,
          price:
            r.amount == null || r.currency == null
              ? null
              : { amount: r.amount, currency: r.currency },
          stockCount: r.stock_count,
          stockStatus: r.stock_status,
          purchaseRequirements: r.purchase_requirements ?? null,
          storeProductId: r.store_product_id,
          imported: r.store_product_id != null,
          fetchedAt: r.fetched_at ? new Date(r.fetched_at).toISOString() : null,
          updatedAt: new Date(r.updated_at).toISOString(),
          isStale:
            !r.fetched_at ||
            Date.now() - new Date(r.fetched_at).getTime() < -5000 ||
            Date.now() - new Date(r.fetched_at).getTime() >
              (r.supplier_id === 'canboso'
                ? Math.min(60, this.maxAgeSeconds)
                : this.maxAgeSeconds) *
                1000,
        })),
    };
  }
}
