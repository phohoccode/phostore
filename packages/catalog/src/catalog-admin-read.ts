import type { Pool } from 'pg';
import type { CatalogProductDto } from '@sumistore/contracts';
import { listQuerySchema, catalogScopeSchema, supplierFilterSchema } from './catalog-contracts.js';
import { catalogProductDto, iso, type CatalogPolicy } from './catalog-product-model.js';
import { catalogProductSelect } from './catalog-product-query.js';
import { CatalogError } from './sync-types.js';
import type { CatalogSupplierRegistry } from './catalog-supplier-registry.js';

function categoryGroupKey(column: string): string {
  return `lower(btrim(regexp_replace(${column},'[[:space:]]+',' ','g')))`;
}

function catalogScopeWhere(categoryGroupId: string | undefined): string {
  const categoryFilter = categoryGroupId
    ? `c.id IN (
         SELECT member.id FROM categories member
         JOIN categories selected ON ${categoryGroupKey('member.name')} = ${categoryGroupKey('selected.name')}
         WHERE selected.id=$2::uuid
       )`
    : '($2::uuid IS NULL OR c.id=$2)';
  return `WHERE ($1='' OR s.display_name ILIKE '%'||$1||'%' OR source.name ILIKE '%'||$1||'%' OR source.supplier_product_id ILIKE '%'||$1||'%')
    AND ${categoryFilter} AND ($3::text IS NULL OR source.supplier_id=$3)`;
}

function catalogStatsQuery(where: string): string {
  return `WITH bounded AS MATERIALIZED (
    SELECT sale_price_vnd,cost_price_vnd,reviewed_cost_price_vnd,margin_floor_bps,
      sellable,supplier_active,stock_status,synced_at,supplier_id,
      availability_checked_at,availability_status,title_approved,overrides_updated_at
    FROM (${catalogProductSelect} ${where} ORDER BY s.id LIMIT 10001)
  ), priced AS (
    SELECT *,
      CASE WHEN sale_price_vnd IS NOT NULL AND cost_price_vnd IS NOT NULL
        AND sale_price_vnd <> 0
        THEN div((sale_price_vnd::numeric-cost_price_vnd::numeric)*10000,sale_price_vnd::numeric)
      END AS margin_bps,
      GREATEST($4::integer,margin_floor_bps) AS floor_bps,
      CASE WHEN synced_at IS NULL THEN false
        ELSE EXTRACT(EPOCH FROM ($5::timestamptz-date_trunc('milliseconds',synced_at))) BETWEEN -5 AND
          CASE WHEN supplier_id='canboso' THEN LEAST($6::integer,60) ELSE $6::integer END
      END AS is_fresh
    FROM bounded
  ), flagged AS (
    SELECT *,
      (
        (availability_checked_at IS NOT NULL AND synced_at IS NOT NULL
          AND date_trunc('milliseconds',availability_checked_at) >= date_trunc('milliseconds',synced_at)
          AND availability_status IS DISTINCT FROM 'AVAILABLE')
        OR sale_price_vnd IS NULL
        OR cost_price_vnd IS NULL
        OR (margin_bps IS NOT NULL AND margin_bps < floor_bps)
        OR (cost_price_vnd IS NOT NULL AND reviewed_cost_price_vnd IS NOT NULL
          AND cost_price_vnd > reviewed_cost_price_vnd
          AND (reviewed_cost_price_vnd=0 OR
            (cost_price_vnd::numeric-reviewed_cost_price_vnd::numeric)*10000 >
              reviewed_cost_price_vnd::numeric*$7::integer))
        OR NOT is_fresh
        OR NOT COALESCE(supplier_active,false)
        OR stock_status='UNKNOWN'
        OR stock_status='OUT_OF_STOCK'
        OR NOT COALESCE(title_approved,false)
        OR overrides_updated_at IS NULL
      ) AS has_warning
    FROM priced
  )
  SELECT count(*)::int AS total,
    count(*) FILTER (WHERE sellable AND COALESCE(supplier_active,false) AND NOT has_warning)::int AS active,
    count(*) FILTER (WHERE NOT sellable OR NOT COALESCE(supplier_active,false))::int AS disabled,
    count(*) FILTER (WHERE stock_status='IN_STOCK')::int AS in_stock,
    count(*) FILTER (WHERE stock_status='OUT_OF_STOCK')::int AS out_of_stock,
    count(*) FILTER (WHERE sale_price_vnd IS NULL OR sale_price_vnd=0)::int AS unpriced,
    count(*) FILTER (WHERE has_warning OR
      (sale_price_vnd IS NOT NULL AND cost_price_vnd IS NOT NULL AND sale_price_vnd<=cost_price_vnd))::int AS attention,
    bool_or(sale_price_vnd NOT BETWEEN 0 AND 9007199254740991
      OR cost_price_vnd NOT BETWEEN 0 AND 9007199254740991
      OR reviewed_cost_price_vnd NOT BETWEEN 0 AND 9007199254740991) AS invalid_money
  FROM flagged`;
}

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
    if (q.ids?.length) {
      const rows = await this.pool.query(
        `${catalogProductSelect} WHERE s.id=ANY($1::uuid[]) ORDER BY s.sort_order,s.id`,
        [q.ids],
      );
      const items = rows.rows.map((row) => catalogProductDto(row, this.policy));
      return { items, page: 1, limit: items.length, total: items.length };
    }
    // Fetch bounded catalog rows for exact derived-status filtering; SQL still restricts search/category.
    const where = catalogScopeWhere(q.categoryGroupId);
    const scope = [q.search, q.categoryGroupId ?? q.categoryId ?? null, q.supplierId ?? null];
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
        ? [...scope, q.limit, (q.page - 1) * q.limit]
        : scope,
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
    const where = catalogScopeWhere(q.categoryGroupId);
    const evaluatedAt = new Date();
    const row = (
      await this.pool.query(catalogStatsQuery(where), [
        q.search,
        q.categoryGroupId ?? q.categoryId ?? null,
        q.supplierId ?? null,
        this.policy.minMarginBps,
        evaluatedAt.toISOString(),
        this.policy.maxAgeSeconds,
        this.policy.costIncreaseHaltBps ?? 1000,
      ])
    ).rows[0];
    if (Number(row?.total ?? 0) > 10000) throw new CatalogError('CATALOG_QUERY_TOO_BROAD', 422);
    if (row?.invalid_money) throw new CatalogError('MONEY_OUT_OF_RANGE', 500);
    return {
      total: Number(row?.total ?? 0),
      active: Number(row?.active ?? 0),
      disabled: Number(row?.disabled ?? 0),
      inStock: Number(row?.in_stock ?? 0),
      outOfStock: Number(row?.out_of_stock ?? 0),
      unpriced: Number(row?.unpriced ?? 0),
      attention: Number(row?.attention ?? 0),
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
      `SELECT c.id,c.name,c.active,c.fetched_at,count(s.id)::integer AS product_count,
        ${categoryGroupKey('c.name')} AS group_key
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
      groupKey: c.group_key,
      active: c.active,
      productCount: c.product_count,
      lastSyncedAt: c.fetched_at ? iso(c.fetched_at) : null,
    }));
  }
}
