import type { Pool, PoolClient, QueryResultRow } from 'pg';
import {
  catalogPublishReasonCodes,
  type PublicCatalogCategory,
  type PublicCatalogHome,
  type PublicCatalogProduct,
  type PublicCatalogProductPage,
  type CatalogProductDto,
  type CatalogSyncRunDto,
  type CatalogWalletDto,
} from '@sumistore/contracts';
import { z } from 'zod';
import { CatalogError } from './sync.js';
import { productImagePublicUrl } from './website-image-storage.js';
import { randomUUID } from 'node:crypto';
import { CatalogOffers } from './offers.js';

export const productPatchSchema = z
  .object({
    version: z.number().int().positive(),
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().max(10000).nullable().optional(),
    usageInstructions: z.string().max(10000).nullable().optional(),
    warrantyPolicy: z.string().max(10000).nullable().optional(),
    salePriceVnd: z.number().int().positive().safe().nullable().optional(),
    isPublished: z.boolean().optional(),
    sortOrder: z.number().int().min(-100000).max(100000).optional(),
    minimumMarginBps: z.number().int().min(0).max(10000).optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 1);
export const listQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().max(200).default(''),
    categoryId: z.string().uuid().optional(),
    status: z
      .enum(['ACTIVE', 'DISABLED', 'IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN', 'UNPRICED', 'ATTENTION'])
      .optional(),
    sort: z
      .enum(['default', 'price_desc', 'price_asc', 'profit_desc', 'stock_desc'])
      .default('default'),
    supplierId: z.enum(['sumistore', 'canboso']).optional(),
  })
  .strict();
export const supplierFilterSchema = z
  .object({ supplierId: z.enum(['sumistore', 'canboso']).optional() })
  .strict();
export const catalogScopeSchema = supplierFilterSchema.extend({
  search: z.string().max(200).default(''),
  categoryId: z.string().uuid().optional(),
});
export const publicCatalogListQuerySchema = z
  .object({
    q: z.string().trim().max(100).default(''),
    search: z.string().trim().max(100).optional(),
    category: z
      .string()
      .regex(
        /^(?:category-)?[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      )
      .optional(),
    availability: z.enum(['AVAILABLE', 'OUT_OF_STOCK', 'UNKNOWN']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  })
  .strict()
  .refine((q) => (q.page - 1) * q.limit <= 10000, { message: 'Pagination too deep' });
type Row = QueryResultRow;
const titleApproved = `(EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title'))`;
const descriptionApproved = `(EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'description'))`;
const sourceJoin = `LEFT JOIN supplier_products p ON p.id=s.supplier_product_id LEFT JOIN LATERAL (SELECT o.*,sp.status AS supplier_status,pc.enabled AS purchase_control_enabled FROM supplier_offers o JOIN suppliers sp ON sp.id=o.supplier_id LEFT JOIN canboso_purchase_control pc ON pc.singleton WHERE o.id=s.supplier_offer_id AND o.supplier_id='canboso' LIMIT 1) so ON true`;
const select = `SELECT s.id,s.website_image_path,s.display_name,s.display_description,s.usage_instructions,s.warranty_policy,s.sale_price_vnd,s.sellable,s.margin_floor_bps,s.version,s.sort_order,s.reviewed_cost_price_vnd,s.overrides_updated_at,${titleApproved} AS title_approved,s.updated_at,COALESCE(p.supplier_product_id,so.external_product_id) AS supplier_product_id,COALESCE(p.name,so.title) AS supplier_name,COALESCE(p.description,so.description) AS supplier_description,COALESCE(p.cost_price_vnd,CASE WHEN so.price_currency='VND' AND so.price_amount=trunc(so.price_amount) AND so.price_amount BETWEEN 0 AND 9007199254740991 THEN so.price_amount::bigint END) AS cost_price_vnd,COALESCE(p.stock_qty,so.stock_count) AS stock_qty,COALESCE(p.stock_status,so.stock_status,'UNKNOWN') AS stock_status,COALESCE(p.supplier_active,(so.enabled AND so.supplier_status='ENABLED' AND COALESCE(so.purchase_control_enabled,false))) AS supplier_active,COALESCE(p.synced_at,so.last_synced_at) AS synced_at, p.availability_status,p.availability_reason,p.availability_source,p.availability_checked_at,p.availability_stock_qty,c.id AS category_id,c.name AS category_name,COALESCE(so.supplier_id,'sumistore') AS supplier_id,so.product_type,so.metadata->'purchaseRequirements' AS purchase_requirements FROM store_products s ${sourceJoin} LEFT JOIN categories c ON c.id=p.category_id`;
function safeStockQuantity(value: unknown): number | null {
  if (value == null) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : null;
}
function safeMoney(value: unknown): number | null {
  if (value == null) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0)
    throw new CatalogError('MONEY_OUT_OF_RANGE', 500);
  return number;
}
const iso = (value: Date | string): string => new Date(value).toISOString();
const publicProductSlug = (id: string): string => `product-${id}`;
const publicCategorySlug = (id: string): string => `category-${id}`;
function publicIdFromSlug(value: string, prefix: 'product' | 'category'): string | null {
  const raw = value.startsWith(`${prefix}-`) ? value.slice(prefix.length + 1) : value;
  return z.string().uuid().safeParse(raw).success ? raw : null;
}
function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}
export class CatalogPublishValidationError extends CatalogError {
  constructor(
    readonly reasonCodes: ReturnType<typeof catalogPublishReasonCodes>,
    readonly diagnostics: {
      persistedPublished: boolean;
      requestedPublish: true;
      version: number;
      effectiveSellable: false;
      evaluatedAt: string;
      lastSyncedAt: string;
      maxAgeSeconds: number;
      supplierActive: boolean;
      stockStatus: CatalogProductDto['stockStatus'];
      availableStock: number | null;
      salePriceVnd: number | null;
      supplierCostVnd: number | null;
      marginBps: number | null;
      minimumMarginBps: number;
      reviewedCostVnd: number | null;
    },
  ) {
    super('PUBLISH_VALIDATION_FAILED', 422);
  }
}
export class CatalogRepository {
  private rateCleanupAfter = 0;
  readonly offers: CatalogOffers;
  constructor(
    private readonly pool: Pool,
    private readonly policy: {
      minMarginBps: number;
      maxAgeSeconds: number;
      lowBalanceVnd: number;
      costIncreaseHaltBps?: number;
    },
  ) {
    this.offers = new CatalogOffers(pool, policy.maxAgeSeconds);
  }

  /** Shared anonymous traffic bucket; keeps rate limiting effective across API instances. */
  async claimPublicCatalogRequest(ip: string): Promise<string | null> {
    const now = Date.now();
    const result = await this.pool.query(
      `INSERT INTO public_catalog_rate_limits(bucket_start,client_ip,request_count)
       VALUES(date_trunc('minute',clock_timestamp()),$1,1)
       ON CONFLICT(bucket_start,client_ip)
       DO UPDATE SET request_count=public_catalog_rate_limits.request_count+1
       WHERE public_catalog_rate_limits.request_count < 600
       RETURNING request_count`,
      [ip],
    );
    // Opportunistic cleanup keeps the shared table bounded without a background job.
    if (now >= this.rateCleanupAfter) {
      this.rateCleanupAfter = now + 60_000;
      await this.pool.query(
        `DELETE FROM public_catalog_rate_limits WHERE bucket_start < clock_timestamp()-interval '2 minutes'`,
      );
    }
    if (!result.rows[0]) return null;
    const token = randomUUID();
    const lease = await this.pool.query(
      `UPDATE public_catalog_request_slots SET lease_token=$1,leased_until=clock_timestamp()+interval '30 seconds'
       WHERE slot_id=(SELECT slot_id FROM public_catalog_request_slots
         WHERE leased_until IS NULL OR leased_until <= clock_timestamp()
         ORDER BY slot_id FOR UPDATE SKIP LOCKED LIMIT 1)
       RETURNING slot_id`,
      [token],
    );
    return lease.rowCount ? token : null;
  }
  async releasePublicCatalogRequest(token: string): Promise<void> {
    await this.pool.query(
      `UPDATE public_catalog_request_slots SET lease_token=NULL,leased_until=NULL WHERE lease_token=$1`,
      [token],
    );
  }
  private dto(r: Row, evaluatedAt = Date.now()): CatalogProductDto {
    const price = safeMoney(r.sale_price_vnd),
      cost = safeMoney(r.cost_price_vnd);
    const margin = price !== null && cost !== null ? price - cost : null;
    const bps = margin !== null && price ? Number((BigInt(margin) * 10000n) / BigInt(price)) : null;
    const floor = Math.max(this.policy.minMarginBps, Number(r.margin_floor_bps));
    const age = evaluatedAt - new Date(r.synced_at).getTime();
    const maxAgeSeconds =
      r.supplier_id === 'canboso'
        ? Math.min(60, this.policy.maxAgeSeconds)
        : this.policy.maxAgeSeconds;
    const fresh = r.synced_at != null && age >= -5000 && age <= maxAgeSeconds * 1000;
    const warnings: string[] = [];
    if (
      r.availability_checked_at &&
      new Date(r.availability_checked_at).getTime() >= new Date(r.synced_at).getTime() &&
      r.availability_status !== 'AVAILABLE'
    )
      warnings.push(`PREFLIGHT_${r.availability_status}`);
    if (price === null) warnings.push('PRICE_REQUIRED');
    if (cost === null) warnings.push('COST_UNKNOWN');
    if (bps !== null && bps < floor) warnings.push('MARGIN_BELOW_MINIMUM');
    const reviewed = safeMoney(r.reviewed_cost_price_vnd);
    if (
      cost !== null &&
      reviewed !== null &&
      cost > reviewed &&
      (reviewed === 0 ||
        BigInt(cost - reviewed) * 10000n >
          BigInt(reviewed) * BigInt(this.policy.costIncreaseHaltBps ?? 1000))
    )
      warnings.push('COST_INCREASE_REVIEW_REQUIRED');
    if (!fresh) warnings.push('SUPPLIER_DATA_STALE');
    if (!r.supplier_active) warnings.push('SUPPLIER_UNAVAILABLE');
    if (r.stock_status === 'UNKNOWN') warnings.push('STOCK_UNKNOWN');
    if (r.stock_status === 'OUT_OF_STOCK') warnings.push('OUT_OF_STOCK');
    if (!r.title_approved || !r.overrides_updated_at) warnings.push('TITLE_APPROVAL_REQUIRED');
    const effective = Boolean(r.sellable) && warnings.length === 0;
    const status =
      !r.sellable || !r.supplier_active
        ? 'DISABLED'
        : r.stock_status === 'OUT_OF_STOCK'
          ? 'OUT_OF_STOCK'
          : !effective
            ? 'UNKNOWN'
            : 'ACTIVE';
    return {
      supplierAvailability: {
        status: r.availability_status ?? 'UNKNOWN',
        reason: r.availability_reason ?? null,
        source: r.availability_source ?? null,
        checkedAt: r.availability_checked_at ? iso(r.availability_checked_at) : null,
        freshness: !r.availability_checked_at
          ? 'UNKNOWN'
          : evaluatedAt - new Date(r.availability_checked_at).getTime() <= 45000
            ? 'FRESH'
            : 'STALE',
        stockQty: r.availability_stock_qty ?? null,
      },
      id: r.id,
      websiteImageUrl: productImagePublicUrl(r.website_image_path, String(r.id)),
      title: r.display_name,
      description: r.display_description,
      usageInstructions: r.usage_instructions,
      warrantyPolicy: r.warranty_policy,
      categoryId: r.category_id,
      categoryName: r.category_name ?? 'Chưa phân loại',
      salePriceVnd: price,
      supplierCostVnd: cost,
      availableStock: r.stock_qty,
      stockStatus: r.stock_status,
      status,
      isPublished: r.sellable,
      effectiveSellable: effective,
      lastSyncedAt: iso(r.synced_at),
      updatedAt: iso(r.updated_at),
      version: r.version,
      sortOrder: r.sort_order,
      marginVnd: margin,
      marginBps: bps,
      minimumMarginBps: floor,
      warnings,
      supplier: {
        externalId: r.supplier_product_id,
        title: r.supplier_name,
        description: r.supplier_description,
        active: r.supplier_active,
      },
      supplierId: String(r.supplier_id || 'sumistore'),
      productType: r.product_type == null ? null : String(r.product_type),
      purchaseRequirements: r.purchase_requirements ?? null,
    };
  }
  async list(input: unknown) {
    const parsed = listQuerySchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    const q = parsed.data;
    // Fetch bounded catalog rows for exact derived-status filtering; SQL still restricts search/category.
    const rows = await this.pool.query(
      `${select} WHERE ($1='' OR s.display_name ILIKE '%'||$1||'%' OR p.name ILIKE '%'||$1||'%' OR so.title ILIKE '%'||$1||'%' OR COALESCE(p.supplier_product_id,so.external_product_id) ILIKE '%'||$1||'%') AND ($2::uuid IS NULL OR c.id=$2) AND ($3::text IS NULL OR COALESCE(so.supplier_id,'sumistore')=$3) ORDER BY s.sort_order,s.id LIMIT 10001`,
      [q.search, q.categoryId ?? null, q.supplierId ?? null],
    );
    if (rows.rows.length > 10000) throw new CatalogError('CATALOG_QUERY_TOO_BROAD', 422);
    const all = rows.rows
      .map((r) => this.dto(r))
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
  private publicRow(r: Row): PublicCatalogProduct {
    const now = new Date(r.evaluated_at).getTime();
    const syncedAt = new Date(r.synced_at).getTime();
    const supplierFresh = now >= syncedAt && now - syncedAt <= this.policy.maxAgeSeconds * 1000;
    const checkedAt = r.availability_checked_at
      ? new Date(r.availability_checked_at).getTime()
      : null;
    const preflightCurrent = checkedAt !== null && checkedAt >= syncedAt;
    const preflightFresh = preflightCurrent && checkedAt <= now && now - checkedAt <= 45_000;
    const preflightStatus =
      r.availability_status === 'AVAILABLE' ||
      r.availability_status === 'OUT_OF_STOCK' ||
      r.availability_status === 'UNKNOWN'
        ? r.availability_status
        : 'UNKNOWN';
    // Never let a positive preflight result advertise stock after the latest
    // catalog snapshot reports zero stock. The admin inventory view and the
    // public storefront must share this conservative sellability decision.
    const catalogOutOfStock =
      r.stock_status === 'OUT_OF_STOCK' ||
      (r.stock_qty !== null && r.stock_qty !== undefined && Number(r.stock_qty) <= 0);
    const catalogStockQuantity = safeStockQuantity(r.stock_qty);
    const preflightStockQuantity = safeStockQuantity(r.availability_stock_qty);
    let availability: PublicCatalogProduct['availability'];
    let freshness: PublicCatalogProduct['stockFreshness'];
    if (catalogOutOfStock) {
      availability = 'OUT_OF_STOCK';
      freshness = !supplierFresh ? 'STALE' : 'FRESH';
    } else if (preflightCurrent) {
      // A newer but expired preflight must become UNKNOWN; never fall back to an older
      // supplier snapshot that could incorrectly advertise stock.
      availability = preflightFresh
        ? preflightStatus === 'AVAILABLE' || preflightStatus === 'OUT_OF_STOCK'
          ? preflightStatus
          : 'UNKNOWN'
        : 'UNKNOWN';
      freshness = preflightFresh ? (preflightStatus === 'UNKNOWN' ? 'UNKNOWN' : 'FRESH') : 'STALE';
    } else {
      availability = !supplierFresh
        ? 'UNKNOWN'
        : r.stock_status === 'IN_STOCK'
          ? 'AVAILABLE'
          : r.stock_status === 'OUT_OF_STOCK'
            ? 'OUT_OF_STOCK'
            : 'UNKNOWN';
      freshness = !supplierFresh ? 'STALE' : r.stock_status === 'UNKNOWN' ? 'UNKNOWN' : 'FRESH';
    }
    // Expose a quantity only when it belongs to the observation used for the
    // availability decision. This prevents an old positive snapshot or a
    // stale preflight from displaying a misleading count to customers.
    const stockQuantity =
      freshness !== 'FRESH' || availability === 'UNKNOWN'
        ? null
        : availability === 'OUT_OF_STOCK'
          ? 0
          : preflightCurrent
            ? preflightStockQuantity
            : catalogStockQuantity;
    const category = r.category_id
      ? {
          id: r.category_id,
          slug: publicCategorySlug(r.category_id),
          name: r.category_name ?? 'Chưa phân loại',
        }
      : null;
    return {
      id: r.id,
      slug: publicProductSlug(r.id),
      imageUrl: productImagePublicUrl(r.website_image_path, String(r.id)),
      title: r.display_name,
      shortDescription: r.display_description ? String(r.display_description).slice(0, 240) : null,
      description: r.display_description ?? null,
      category,
      priceVnd: safeMoney(r.sale_price_vnd)!,
      currency: 'VND',
      availability,
      stockFreshness: freshness,
      stockQuantity,
      productType: r.product_type || 'account',
      purchaseRequirements: r.purchase_requirements || null,
      lastSyncedAt: iso(r.synced_at),
      ...(r.usage_instructions ? { usageInstructions: r.usage_instructions } : {}),
      ...(r.warranty_policy ? { warrantyPolicy: r.warranty_policy } : {}),
    };
  }
  private publicWhere(categoryId: string | null, search: string) {
    return {
      sql: `WHERE s.sellable=true AND s.sale_price_vnd IS NOT NULL AND s.sale_price_vnd>0
        AND p.supplier_active=true AND ${titleApproved}
        AND (p.category_id IS NULL OR c.id IS NOT NULL)
        AND ($1='' OR s.display_name ILIKE '%'||$1||'%' ESCAPE '\\' OR (${descriptionApproved} AND s.display_description ILIKE '%'||$1||'%' ESCAPE '\\'))
        AND ($2::uuid IS NULL OR c.id=$2)`,
      params: [escapeLike(search), categoryId],
    };
  }
  async publicCategories(
    executor: Pick<Pool, 'query'> = this.pool,
  ): Promise<PublicCatalogCategory[]> {
    const r = await executor.query(
      `SELECT c.id,c.name,COUNT(s.id)::integer AS product_count
       FROM categories c
       JOIN supplier_products p ON p.category_id=c.id
       JOIN store_products s ON s.supplier_product_id=p.id
       WHERE c.active=true AND s.sellable=true AND s.sale_price_vnd IS NOT NULL AND s.sale_price_vnd>0
         AND p.supplier_active=true AND ${titleApproved}
       GROUP BY c.id,c.name ORDER BY c.name,c.id`,
    );
    return r.rows.map((row) => ({
      id: row.id,
      slug: publicCategorySlug(row.id),
      name: row.name,
      productCount: Number(row.product_count),
    }));
  }
  async publicList(
    input: unknown,
    executor: Pick<Pool, 'query'> = this.pool,
  ): Promise<PublicCatalogProductPage> {
    const parsed = publicCatalogListQuerySchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    const q = parsed.data;
    const categoryId = q.category ? publicIdFromSlug(q.category, 'category') : null;
    if (q.category && !categoryId) throw new CatalogError('INVALID_QUERY', 400);
    const where = this.publicWhere(categoryId, q.q || q.search || '');
    const order =
      q.sort === 'price_asc'
        ? 'sale_price_vnd ASC,id ASC'
        : q.sort === 'price_desc'
          ? 'sale_price_vnd DESC,id ASC'
          : 'updated_at DESC,id ASC';
    const availabilitySql = q.availability
      ? ` AND CASE
          WHEN p.stock_status='OUT_OF_STOCK' OR (p.stock_qty IS NOT NULL AND p.stock_qty <= 0) THEN 'OUT_OF_STOCK'
          WHEN p.availability_checked_at >= p.synced_at THEN
            CASE WHEN p.availability_checked_at > now() OR now() - p.availability_checked_at > interval '45 seconds' THEN 'UNKNOWN'
              WHEN p.availability_status IN ('AVAILABLE','OUT_OF_STOCK','UNKNOWN') THEN p.availability_status
              ELSE 'UNKNOWN' END
          WHEN p.synced_at > now() OR now()-p.synced_at > ($3::integer * interval '1 second') THEN 'UNKNOWN'
          WHEN p.stock_status='IN_STOCK' THEN 'AVAILABLE'
          WHEN p.stock_status='OUT_OF_STOCK' THEN 'OUT_OF_STOCK'
          ELSE 'UNKNOWN' END=$4`
      : '';
    const params = q.availability
      ? [...where.params, this.policy.maxAgeSeconds, q.availability]
      : [...where.params];
    const result = await executor.query(
      `WITH filtered AS NOT MATERIALIZED (
         SELECT now() AS evaluated_at,s.id,s.website_image_path,s.display_name,
                CASE WHEN ${descriptionApproved} THEN s.display_description END AS display_description,
                s.usage_instructions,s.warranty_policy,s.sale_price_vnd,s.updated_at,
                p.synced_at,p.stock_status,p.stock_qty,p.availability_checked_at,p.availability_status,p.availability_stock_qty,p.supplier_id,p.product_type,p.purchase_requirements,
                c.id AS category_id,c.name AS category_name
         FROM store_products s
         JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id)
         LEFT JOIN categories c ON c.id=p.category_id AND c.active=true
         ${where.sql}${availabilitySql}
       ), page AS (
         SELECT * FROM filtered
         ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}
       )
       SELECT (SELECT COUNT(*)::integer FROM filtered) AS total,
              COALESCE((SELECT json_agg(page ORDER BY ${order}) FROM page), '[]'::json) AS items`,
      [...params, q.limit, (q.page - 1) * q.limit],
    );
    const row = result.rows[0] ?? { total: 0, items: [] };
    const total = Number(row.total ?? 0);
    const items: Row[] = Array.isArray(row.items) ? (row.items as Row[]) : [];
    return {
      items: items.map((item) => this.publicRow(item)),
      page: q.page,
      limit: q.limit,
      total,
      hasNext: q.page * q.limit < total,
    };
  }
  async publicDetail(slug: string): Promise<PublicCatalogProduct> {
    const id = publicIdFromSlug(slug, 'product');
    if (!id) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
    const result = await this.pool.query(
      `SELECT now() AS evaluated_at,s.id,s.website_image_path,s.display_name,
              CASE WHEN ${descriptionApproved} THEN s.display_description END AS display_description,
              s.usage_instructions,s.warranty_policy,s.sale_price_vnd,s.updated_at,
              p.synced_at,p.stock_status,p.stock_qty,p.availability_checked_at,p.availability_status,p.availability_stock_qty,p.supplier_id,p.product_type,p.purchase_requirements,
              c.id AS category_id,c.name AS category_name
       FROM store_products s JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id) LEFT JOIN categories c ON c.id=p.category_id AND c.active=true
       WHERE s.id=$1 AND s.sellable=true AND s.sale_price_vnd IS NOT NULL AND s.sale_price_vnd>0 AND p.supplier_active=true AND ${titleApproved}
         AND (p.category_id IS NULL OR c.id IS NOT NULL)`,
      [id],
    );
    if (!result.rows[0]) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
    return this.publicRow(result.rows[0]);
  }
  async publicHome(): Promise<PublicCatalogHome> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const categories = await this.publicCategories(client);
      const products = await this.publicList({ page: 1, limit: 12, sort: 'newest', q: '' }, client);
      await client.query('COMMIT');
      return { categories, products };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  async stats(input: unknown = {}) {
    const parsed = catalogScopeSchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    const q = parsed.data;
    const rows = await this.pool.query(
      `${select} WHERE ($1='' OR s.display_name ILIKE '%'||$1||'%' OR p.name ILIKE '%'||$1||'%' OR so.title ILIKE '%'||$1||'%' OR COALESCE(p.supplier_product_id,so.external_product_id) ILIKE '%'||$1||'%') AND ($2::uuid IS NULL OR c.id=$2) AND ($3::text IS NULL OR COALESCE(so.supplier_id,'sumistore')=$3) ORDER BY s.id LIMIT 10001`,
      [q.search, q.categoryId ?? null, q.supplierId ?? null],
    );
    if (rows.rows.length > 10000) throw new CatalogError('CATALOG_QUERY_TOO_BROAD', 422);
    const all = rows.rows.map((r) => this.dto(r));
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
    const r = (await this.pool.query(`${select} WHERE s.id=$1`, [id])).rows[0];
    if (!r) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
    return this.dto(r);
  }
  async categories(input: unknown = {}) {
    const parsed = supplierFilterSchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_QUERY', 400);
    if (parsed.data.supplierId === 'canboso') return [];
    const r = await this.pool.query(
      'SELECT c.id,c.name,c.active,c.fetched_at,count(s.id)::integer AS product_count FROM categories c LEFT JOIN supplier_products p ON p.category_id=c.id LEFT JOIN store_products s ON s.supplier_product_id=p.id GROUP BY c.id ORDER BY c.name,c.id',
    );
    return r.rows.map((c) => ({
      id: c.id,
      name: c.name,
      active: c.active,
      productCount: c.product_count,
      lastSyncedAt: c.fetched_at ? iso(c.fetched_at) : null,
    }));
  }
  async update(id: string, input: unknown, actor: string): Promise<CatalogProductDto> {
    const parsed = productPatchSchema.safeParse(input);
    if (!parsed.success) throw new CatalogError('INVALID_PRODUCT_PATCH', 400);
    const p = parsed.data,
      client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const r = (await client.query(`${select} WHERE s.id=$1 FOR UPDATE OF s`, [id])).rows[0];
      if (!r) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
      await client.query(
        'SELECT id FROM supplier_products WHERE id=(SELECT supplier_product_id FROM store_products WHERE id=$1) FOR UPDATE',
        [id],
      );
      await client.query(
        'SELECT id FROM supplier_offers WHERE id=(SELECT supplier_offer_id FROM store_products WHERE id=$1) FOR UPDATE',
        [id],
      );
      if (r.version !== p.version) throw new CatalogError('STALE_PRODUCT_VERSION');
      const next = {
        ...r,
        // The title supplied in this transaction becomes the explicit customer-safe approval
        // recorded by the audit write below. A price/publish-only edit must remain blocked.
        title_approved: Boolean(r.title_approved) || p.title !== undefined,
        overrides_updated_at: r.overrides_updated_at ?? new Date(),
        display_name: p.title ?? r.display_name,
        display_description: p.description !== undefined ? p.description : r.display_description,
        sale_price_vnd: p.salePriceVnd !== undefined ? p.salePriceVnd : r.sale_price_vnd,
        sellable: p.isPublished ?? r.sellable,
        margin_floor_bps: p.minimumMarginBps ?? r.margin_floor_bps,
        // Validate activation against the last explicitly reviewed supplier
        // cost. The current cost is acknowledged only after the write passes.
        reviewed_cost_price_vnd: r.reviewed_cost_price_vnd,
      };
      const evaluatedAt = Date.now();
      const dto = this.dto(next, evaluatedAt);
      // Only false -> true activates the product. Repeated true on a published
      // row is an edit; supplier/margin/freshness gates still control availability.
      const activating = !r.sellable && p.isPublished === true;
      if (activating && !dto.effectiveSellable)
        throw new CatalogPublishValidationError(catalogPublishReasonCodes(dto.warnings), {
          requestedPublish: true,
          persistedPublished: Boolean(r.sellable),
          version: p.version,
          effectiveSellable: false,
          evaluatedAt: new Date(evaluatedAt).toISOString(),
          lastSyncedAt: dto.lastSyncedAt,
          maxAgeSeconds: this.policy.maxAgeSeconds,
          supplierActive: dto.supplier.active,
          stockStatus: dto.stockStatus,
          availableStock: dto.availableStock,
          salePriceVnd: dto.salePriceVnd,
          supplierCostVnd: dto.supplierCostVnd,
          marginBps: dto.marginBps,
          minimumMarginBps: dto.minimumMarginBps,
          reviewedCostVnd: safeMoney(r.reviewed_cost_price_vnd),
        });
      const acknowledgedCost = safeMoney(r.cost_price_vnd);
      await client.query(
        'UPDATE store_products SET display_name=$2,display_description=$3,sale_price_vnd=$4,sellable=$5,sort_order=COALESCE($6,sort_order),margin_floor_bps=$7,version=version+1,overrides_updated_at=now(),reviewed_cost_price_vnd=$8,usage_instructions=$9,warranty_policy=$10 WHERE id=$1',
        [
          id,
          next.display_name,
          next.display_description,
          next.sale_price_vnd,
          next.sellable,
          p.sortOrder ?? null,
          next.margin_floor_bps,
          acknowledgedCost,
          p.usageInstructions !== undefined ? p.usageInstructions : r.usage_instructions,
          p.warrantyPolicy !== undefined ? p.warrantyPolicy : r.warranty_policy,
        ],
      );
      await client.query(
        "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata) VALUES('STORE_PRODUCT_UPDATED','store_product',$1,$2,$3)",
        [
          id,
          actor,
          JSON.stringify({
            previousVersion: r.version,
            version: r.version + 1,
            fields: Object.keys(p).filter((k) => k !== 'version'),
            previousPriceVnd: safeMoney(r.sale_price_vnd),
            priceVnd: safeMoney(next.sale_price_vnd),
            previousPublished: r.sellable,
            published: next.sellable,
          }),
        ],
      );
      const updated = this.dto((await client.query(`${select} WHERE s.id=$1`, [id])).rows[0]);
      await client.query('COMMIT');
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  async wallet(): Promise<CatalogWalletDto> {
    const [snapshotResult, failureResult] = await Promise.all([
      this.pool.query('SELECT * FROM supplier_balance_snapshots ORDER BY checked_at DESC LIMIT 1'),
      this.pool.query(
        "SELECT status,error_code,started_at FROM catalog_sync_runs WHERE kind='BALANCE' ORDER BY started_at DESC LIMIT 1",
      ),
    ]);
    const row = snapshotResult.rows[0];
    const failure = failureResult.rows[0];
    return {
      lastAttemptAt: failure?.started_at ? iso(failure.started_at) : null,
      refreshAvailableAt: failure?.started_at
        ? new Date(new Date(failure.started_at).getTime() + 10000).toISOString()
        : null,
      supplierBalanceVnd: row ? safeMoney(row.amount_vnd) : null,
      supplierBalanceCheckedAt: row ? iso(row.checked_at) : null,
      lowBalanceThresholdVnd: this.policy.lowBalanceVnd,
      isLowBalance: row ? Number(row.amount_vnd) < this.policy.lowBalanceVnd : null,
      freshness: !row
        ? 'UNKNOWN'
        : failure?.status === 'FAILED' ||
            Date.now() - new Date(row.checked_at).getTime() > this.policy.maxAgeSeconds * 1000
          ? 'STALE'
          : 'FRESH',
      lastErrorCode: failure?.error_code ?? null,
      recentTransactions: [],
    };
  }
  async runs(id?: string, excludeBalance = false): Promise<CatalogSyncRunDto[]> {
    const rows = await this.pool.query(
      "SELECT * FROM catalog_sync_runs WHERE ($1::uuid IS NULL OR id=$1) AND (NOT $2::boolean OR kind<>'BALANCE') ORDER BY started_at DESC LIMIT 50",
      [id ?? null, excludeBalance],
    );
    return rows.rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      startedAt: iso(r.started_at),
      completedAt: r.completed_at ? iso(r.completed_at) : null,
      pages: r.pages,
      productsSeen: r.products_seen,
      productsWritten: r.products_written,
      categoriesSeen: r.categories_seen,
      unavailableCount: r.unavailable_count,
      errorCode: r.error_code,
      durationMs: r.duration_ms,
      trigger: r.trigger_source ?? 'manual',
      insertedCount: r.inserted_count ?? 0,
      updatedCount: r.updated_count ?? 0,
      unchangedCount: r.unchanged_count ?? 0,
      failedCount: r.failed_count ?? 0,
    }));
  }
  async health() {
    const [successResult, latestRuns] = await Promise.all([
      this.pool.query(
        "SELECT max(completed_at) AS last_success_at FROM catalog_sync_runs WHERE kind='FULL' AND status='SUCCEEDED'",
      ),
      this.runs(undefined, true),
    ]);
    const r = successResult.rows[0];
    const latest = latestRuns.find((run) => run.kind !== 'BALANCE') ?? null;
    const last = r.last_success_at ? iso(r.last_success_at) : null;
    return {
      botHealth: 'UNKNOWN' as const,
      supplierHealth: !last
        ? 'UNKNOWN'
        : latest?.status === 'FAILED' ||
            Date.now() - new Date(last).getTime() > this.policy.maxAgeSeconds * 1000
          ? 'DEGRADED'
          : 'ONLINE',
      lastSuccessfulSyncAt: last,
      latestRun: latest,
    };
  }
}
