import type { Pool } from 'pg';
import type { CatalogProductDto } from '@sumistore/contracts';
import { listQuerySchema, catalogScopeSchema, supplierFilterSchema } from './catalog-contracts.js';
import { catalogProductDto, iso, type CatalogPolicy } from './catalog-product-model.js';
import { catalogProductSelect } from './catalog-product-query.js';
import { CatalogError } from './sync-types.js';
import type { CatalogSupplierRegistry } from './catalog-supplier-registry.js';

/** Admin-only query model. No product writes or operational state live here. */
export class CatalogAdminRead {
  constructor(
    private readonly pool: Pick<Pool, 'query'>,
    private readonly policy: CatalogPolicy,
    private readonly suppliers: CatalogSupplierRegistry,
  ) {}
  async list(input: unknown) {
    const parsed = listQuerySchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    const q = parsed.data;
    if (q.supplierId) await this.suppliers.requireKnownSupplier(q.supplierId);
    // Fetch bounded catalog rows for exact derived-status filtering; SQL still restricts search/category.
    const where = `WHERE ($1='' OR s.display_name ILIKE '%'||$1||'%' OR source.name ILIKE '%'||$1||'%' OR source.supplier_product_id ILIKE '%'||$1||'%') AND ($2::uuid IS NULL OR c.id=$2) AND ($3::text IS NULL OR source.supplier_id=$3)`;
    const paged = q.status === undefined && q.sort === 'default';
    const rows = await this.pool.query(
      paged
        ? `WITH filtered AS MATERIALIZED (
             SELECT id,sort_order FROM (
               ${catalogProductSelect} ${where} ORDER BY s.sort_order,s.id LIMIT 10001
             ) candidates
           ), page_ids AS (
             SELECT id FROM filtered ORDER BY sort_order,id LIMIT $4 OFFSET $5
           )
           SELECT totals.total_count,product.*
           FROM (SELECT count(*)::int AS total_count FROM filtered) totals
           LEFT JOIN LATERAL (
             ${catalogProductSelect} ${where} AND s.id IN (SELECT id FROM page_ids)
           ) product ON true ORDER BY product.sort_order,product.id`
        : `${catalogProductSelect} ${where} ORDER BY s.sort_order,s.id LIMIT 10001`,
      paged
        ? [q.search, q.categoryId ?? null, q.supplierId ?? null, q.limit, (q.page - 1) * q.limit]
        : [q.search, q.categoryId ?? null, q.supplierId ?? null],
    );
    if (paged) {
      const total = Number(rows.rows[0]?.total_count ?? 0);
      if (total > 10000) throw new CatalogError('CATALOG_QUERY_TOO_BROAD', 422);
      const items = rows.rows
        .filter((r) => r.id != null)
        .map((r) => catalogProductDto(r, this.policy));
      return {
        items,
        page: q.page,
        limit: q.limit,
        total,
      };
    }
    if (rows.rows.length > 10000) throw new CatalogError('CATALOG_QUERY_TOO_BROAD', 422);
    const all = rows.rows
      .map((r) => catalogProductDto(r, this.policy))
      .filter((r) => {
        if (!q.status) return true;
        if (q.status === 'IN_STOCK') return r.stockStatus === 'IN_STOCK';
        if (q.status === 'OUT_OF_STOCK') return r.stockStatus === 'OUT_OF_STOCK';
        if (q.status === 'UNPRICED') return r.salePriceVnd === null || r.salePriceVnd === 0;
        if (q.status === 'ATTENTION')
          return (
            r.warnings.length > 0 ||
            (r.salePriceVnd !== null &&
              r.supplierCostVnd !== null &&
              r.salePriceVnd <= r.supplierCostVnd)
          );
        return r.status === q.status;
      });
    if (q.sort !== 'default') {
      all.sort((a, b) => {
        if (q.sort === 'price_desc') return (b.salePriceVnd ?? 0) - (a.salePriceVnd ?? 0);
        if (q.sort === 'price_asc') return (a.salePriceVnd ?? 0) - (b.salePriceVnd ?? 0);
        if (q.sort === 'profit_desc') return (b.marginVnd ?? 0) - (a.marginVnd ?? 0);
        return (b.availableStock ?? 0) - (a.availableStock ?? 0);
      });
    }
    return {
      items: all.slice((q.page - 1) * q.limit, q.page * q.limit),
      page: q.page,
      limit: q.limit,
      total: all.length,
    };
  }
  async stats(input: unknown = {}) {
    const parsed = catalogScopeSchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    const q = parsed.data;
    if (q.supplierId) await this.suppliers.requireKnownSupplier(q.supplierId);
    const rows = await this.pool.query(
      `SELECT id,sale_price_vnd,cost_price_vnd,reviewed_cost_price_vnd,margin_floor_bps,
        sellable,supplier_active,stock_status,synced_at,updated_at,supplier_id,
        availability_checked_at,availability_status,title_approved,overrides_updated_at
       FROM (${catalogProductSelect} WHERE ($1='' OR s.display_name ILIKE '%'||$1||'%' OR source.name ILIKE '%'||$1||'%' OR source.supplier_product_id ILIKE '%'||$1||'%') AND ($2::uuid IS NULL OR c.id=$2) AND ($3::text IS NULL OR source.supplier_id=$3) ORDER BY s.id LIMIT 10001) status_rows`,
      [q.search, q.categoryId ?? null, q.supplierId ?? null],
    );
    if (rows.rows.length > 10000) throw new CatalogError('CATALOG_QUERY_TOO_BROAD', 422);
    const all = rows.rows.map((r) => catalogProductDto(r, this.policy));
    return {
      total: all.length,
      active: all.filter((r) => r.status === 'ACTIVE').length,
      disabled: all.filter((r) => r.status === 'DISABLED').length,
      inStock: all.filter((r) => r.stockStatus === 'IN_STOCK').length,
      outOfStock: all.filter((r) => r.stockStatus === 'OUT_OF_STOCK').length,
      unpriced: all.filter((r) => r.salePriceVnd === null || r.salePriceVnd === 0).length,
      attention: all.filter(
        (r) =>
          r.warnings.length > 0 ||
          (r.salePriceVnd !== null &&
            r.supplierCostVnd !== null &&
            r.salePriceVnd <= r.supplierCostVnd),
      ).length,
    };
  }
  async detail(id: string): Promise<CatalogProductDto> {
    const r = (await this.pool.query(`${catalogProductSelect} WHERE s.id=$1`, [id])).rows[0];
    if (!r) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
    return catalogProductDto(r, this.policy);
  }
  async categories(input: unknown = {}) {
    const parsed = supplierFilterSchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    if (parsed.data.supplierId) await this.suppliers.requireKnownSupplier(parsed.data.supplierId);
    const r = await this.pool.query(
      `SELECT c.id,c.name,c.active,c.fetched_at,count(s.id)::integer AS product_count
      FROM categories c
      LEFT JOIN catalog_supplier_projection source ON source.category_id=c.id
      LEFT JOIN store_products s ON COALESCE(s.supplier_product_id,s.supplier_offer_id)=source.id
      WHERE ($1::text IS NULL OR COALESCE(source.supplier_id,
        CASE WHEN position(':' IN c.supplier_category_id)>0 THEN split_part(c.supplier_category_id,':',1) ELSE 'sumistore' END)=$1)
      GROUP BY c.id ORDER BY c.name,c.id`,
      [parsed.data.supplierId ?? null],
    );
    return r.rows.map((c) => ({
      id: c.id,
      name: c.name,
      active: c.active,
      productCount: c.product_count,
      lastSyncedAt: c.fetched_at ? iso(c.fetched_at) : null,
    }));
  }
}
