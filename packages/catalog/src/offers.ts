import type { Pool } from 'pg';
import { z } from 'zod';
import type { CatalogSourceOfferPage } from '@sumistore/contracts';
import { CatalogError } from './sync.js';

export const offerQuerySchema = z
  .object({
    supplierId: z.enum(['sumistore', 'canboso', 'vuavia']).optional(),
    search: z.string().max(200).default(''),
    imported: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

/** Source inventory has its own identity and money contract, never a synthetic store product. */
export class CatalogOffers {
  constructor(
    private readonly pool: Pool,
    private readonly maxAgeSeconds = 60,
  ) {}

  async list(input: unknown): Promise<CatalogSourceOfferPage> {
    const parsed = offerQuerySchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    const q = parsed.data;
    const result = await this.pool.query(
      `WITH filtered AS MATERIALIZED (
      SELECT o.id,o.supplier_id,o.external_product_id,COALESCE(p.name,o.title,o.external_product_id) AS title,
        COALESCE(p.description,o.description) AS description,COALESCE(o.product_type,'account') AS product_type,
        CASE WHEN o.supplier_id='sumistore' THEN p.cost_price_vnd::text ELSE o.price_amount::text END AS amount,
        CASE WHEN o.supplier_id='sumistore' OR (o.supplier_id='vuavia' AND o.price_currency='UNVERIFIED') THEN 'VND' ELSE o.price_currency END AS currency,
        COALESCE(p.stock_qty,o.stock_count) AS stock_count,COALESCE(p.stock_status,o.stock_status) AS stock_status,
        o.metadata->'purchaseRequirements' AS purchase_requirements,o.store_product_id,
        COALESCE(p.synced_at,o.last_synced_at) AS fetched_at,o.updated_at
      FROM supplier_offers o LEFT JOIN supplier_products p ON p.id=o.legacy_supplier_product_id
      WHERE ($1::text IS NULL OR o.supplier_id=$1)
        AND ($2='' OR COALESCE(p.name,o.title,'') ILIKE '%'||$2||'%' OR o.external_product_id ILIKE '%'||$2||'%')
        AND ($3::boolean IS NULL OR (o.store_product_id IS NOT NULL)=$3)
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
