import type { Pool, PoolClient } from 'pg';
import type {
  PublicCatalogCategory,
  PublicCatalogHome,
  PublicCatalogProduct,
  PublicCatalogProductPage,
} from '@sumistore/contracts';
import { z } from 'zod';
import { reconcileStock } from './stock-reconciliation.js';
import { productImagePublicUrl } from './website-image-storage.js';
import { publicCatalogListQuerySchema } from './catalog-contracts.js';
import {
  titleApproved,
  descriptionApproved,
  categoryGroupKey,
  categoryDisplayNameSql,
  categoryGroupMemberSql,
} from './catalog-product-query.js';
import { safeMoney, iso, type CatalogRow as Row } from './catalog-product-model.js';
import { CatalogError } from './sync-types.js';

const publicProductSlug = (id: string): string => `product-${id}`;
const publicCategorySlug = (id: string): string => `category-${id}`;
function publicIdFromSlug(value: string, prefix: 'product' | 'category'): string | null {
  const raw = value.startsWith(`${prefix}-`) ? value.slice(prefix.length + 1) : value;
  return z.string().uuid().safeParse(raw).success ? raw : null;
}
function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}
/** Customer-safe query projection with snapshot-consistent home reads. */
export class PublicCatalogRead {
  constructor(
    private readonly pool: Pool,
    private readonly policy: { maxAgeSeconds: number },
  ) {}
  private publicRow(r: Row): PublicCatalogProduct {
    const stock = reconcileStock({
      evaluatedAt: r.evaluated_at,
      syncedAt: r.synced_at,
      stockStatus: r.stock_status,
      stockQty: r.stock_qty,
      availabilityCheckedAt: r.availability_checked_at,
      availabilityStatus: r.availability_status,
      availabilityStockQty: r.availability_stock_qty,
      maxAgeSeconds: this.policy.maxAgeSeconds,
    });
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
      ...stock,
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
        AND p.supplier_active=true
        AND EXISTS(SELECT 1 FROM suppliers source_supplier WHERE source_supplier.id=p.supplier_id AND source_supplier.status='ENABLED')
        AND ${titleApproved}
        AND (p.category_id IS NULL OR c.id IS NOT NULL)
        AND ($1='' OR s.display_name ILIKE '%'||$1||'%' ESCAPE '\\' OR (${descriptionApproved} AND s.display_description ILIKE '%'||$1||'%' ESCAPE '\\'))
        AND ($2::uuid IS NULL OR ${categoryGroupMemberSql('c.id', '$2::uuid', true)})`,
      params: [escapeLike(search), categoryId],
    };
  }
  async categories(executor: Pick<Pool, 'query'> = this.pool): Promise<PublicCatalogCategory[]> {
    const r = await executor.query(
      `SELECT (array_agg(c.id ORDER BY ${categoryDisplayNameSql('c.name')},c.id))[1] AS id,
              (array_agg(${categoryDisplayNameSql('c.name')} ORDER BY ${categoryDisplayNameSql('c.name')},c.id))[1] AS name,
              COUNT(s.id)::integer AS product_count
       FROM categories c
       JOIN catalog_supplier_projection p ON p.category_id=c.id
       JOIN store_products s ON COALESCE(s.supplier_product_id,s.supplier_offer_id)=p.id
       JOIN suppliers source_supplier ON source_supplier.id=p.supplier_id
       WHERE c.active=true AND s.sellable=true AND s.sale_price_vnd IS NOT NULL AND s.sale_price_vnd>0
         AND p.supplier_active=true AND source_supplier.status='ENABLED' AND ${titleApproved}
       GROUP BY ${categoryGroupKey('c.name')}
       ORDER BY name,id`,
    );
    return r.rows.map((row) => ({
      id: row.id,
      slug: publicCategorySlug(row.id),
      name: row.name,
      productCount: Number(row.product_count),
    }));
  }
  async list(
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
  async detail(slug: string): Promise<PublicCatalogProduct> {
    const id = publicIdFromSlug(slug, 'product');
    if (!id) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
    const result = await this.pool.query(
      `SELECT now() AS evaluated_at,s.id,s.website_image_path,s.display_name,
              CASE WHEN ${descriptionApproved} THEN s.display_description END AS display_description,
              s.usage_instructions,s.warranty_policy,s.sale_price_vnd,s.updated_at,
              p.synced_at,p.stock_status,p.stock_qty,p.availability_checked_at,p.availability_status,p.availability_stock_qty,p.supplier_id,p.product_type,p.purchase_requirements,
              c.id AS category_id,c.name AS category_name
       FROM store_products s JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id) LEFT JOIN categories c ON c.id=p.category_id AND c.active=true
       WHERE s.id=$1 AND s.sellable=true AND s.sale_price_vnd IS NOT NULL AND s.sale_price_vnd>0 AND p.supplier_active=true
         AND EXISTS(SELECT 1 FROM suppliers source_supplier WHERE source_supplier.id=p.supplier_id AND source_supplier.status='ENABLED')
         AND ${titleApproved}
         AND (p.category_id IS NULL OR c.id IS NOT NULL)`,
      [id],
    );
    if (!result.rows[0]) throw new CatalogError('PRODUCT_NOT_FOUND', 404);
    return this.publicRow(result.rows[0]);
  }
  async home(): Promise<PublicCatalogHome> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const categories = await this.categories(client);
      const products = await this.list({ page: 1, limit: 12, sort: 'newest', q: '' }, client);
      await client.query('COMMIT');
      return { categories, products };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
