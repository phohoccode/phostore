import { HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { parseQuery, type ProductRow } from './catalog-read.model.js';

const titleApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id
  AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title')`;
const descriptionApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id
  AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'description')`;
const publicRows = `SELECT s.id,s.website_image_path,s.display_name,
  CASE WHEN ${descriptionApproved} THEN s.display_description END AS display_description,
  s.usage_instructions,s.warranty_policy,s.sale_price_vnd,s.updated_at,
  p.synced_at,p.stock_status,p.stock_qty,p.availability_checked_at,
  p.availability_status,p.availability_reason,p.availability_source,p.availability_stock_qty,
  p.supplier_id,p.product_type,p.purchase_requirements,c.id AS category_id,c.name AS category_name,
  now() AS evaluated_at
FROM store_products s
JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id)
LEFT JOIN categories c ON c.id=p.category_id AND c.active=true
JOIN suppliers source_supplier ON source_supplier.id=p.supplier_id
WHERE s.sellable=true AND s.sale_price_vnd IS NOT NULL AND s.sale_price_vnd>0
  AND p.supplier_active=true AND source_supplier.status='ENABLED'
  AND ${titleApproved} AND (p.category_id IS NULL OR c.id IS NOT NULL)`;

const stockCtes = (ageParam: string) => `observed AS (
 SELECT *,COALESCE(synced_at<=evaluated_at AND synced_at>=evaluated_at-(${ageParam}::int*interval '1 second'),false) AS supplier_fresh,
   COALESCE(availability_checked_at>=synced_at,false) AS preflight_current,
   COALESCE(availability_checked_at<=evaluated_at AND availability_checked_at>=evaluated_at-interval '45 seconds',false) AS preflight_fresh,
   (stock_status='OUT_OF_STOCK' OR (stock_qty IS NOT NULL AND stock_qty<=0)) AS catalog_empty
 FROM candidates
), classified AS (
 SELECT *,CASE
   WHEN catalog_empty THEN 'OUT_OF_STOCK'
   WHEN preflight_current THEN CASE WHEN preflight_fresh AND availability_status IN ('AVAILABLE','OUT_OF_STOCK') THEN availability_status ELSE 'UNKNOWN' END
   WHEN NOT supplier_fresh THEN 'UNKNOWN'
   WHEN stock_status='IN_STOCK' THEN 'AVAILABLE' ELSE 'UNKNOWN' END AS availability,
 CASE
   WHEN catalog_empty THEN CASE WHEN supplier_fresh THEN 'FRESH' ELSE 'STALE' END
   WHEN preflight_current THEN CASE WHEN NOT preflight_fresh THEN 'STALE' WHEN availability_status IN ('AVAILABLE','OUT_OF_STOCK') THEN 'FRESH' ELSE 'UNKNOWN' END
   WHEN NOT supplier_fresh THEN 'STALE'
   WHEN stock_status='UNKNOWN' THEN 'UNKNOWN' ELSE 'FRESH' END AS stock_freshness
 FROM observed
), stocked AS (
 SELECT *,CASE WHEN stock_freshness<>'FRESH' OR availability='UNKNOWN' THEN NULL
   WHEN availability='OUT_OF_STOCK' THEN 0
   WHEN preflight_current THEN availability_stock_qty ELSE stock_qty END AS stock_quantity
 FROM classified
)`;

function money(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function iso(value: Date | string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function imageUrl(path: unknown, id: string, config: ApiV2Config): string | null {
  if (typeof path !== 'string') return null;
  const match = new RegExp(
    `^(${id})/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})[.]webp$`,
    'i',
  ).test(path);
  if (!match || !config.API_V2_SUPABASE_URL) return null;
  try {
    const url = new URL(config.API_V2_SUPABASE_URL);
    if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)) return null;
    return `${url.origin}/storage/v1/object/public/product-images/${path}`;
  } catch {
    return null;
  }
}

type PublicRow = ProductRow & {
  website_image_path: string | null;
  usage_instructions: string | null;
  warranty_policy: string | null;
  product_type: string | null;
  purchase_requirements: unknown;
  availability_reason: string | null;
  availability_source: string | null;
  availability_status: string | null;
  availability_stock_qty: number | null;
};

@Injectable()
export class CatalogReadService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  private read<T>(task: (reader: ReadExecutor) => Promise<T>): Promise<T> {
    return this.database.read(async (reader) => {
      try {
        return await task(reader);
      } catch (error) {
        if (error instanceof HttpException) throw error;
        throw error;
      }
    });
  }

  private dto(row: PublicRow) {
    const price = money(row.sale_price_vnd);
    if (price === null || price === 0)
      throw new HttpException({ error: { code: 'CATALOG_DATA_INVALID' } }, 503);
    return {
      id: row.id,
      slug: `product-${row.id}`,
      imageUrl: imageUrl(row.website_image_path, String(row.id), this.config),
      title: row.display_name,
      shortDescription: row.display_description
        ? String(row.display_description).slice(0, 240)
        : null,
      description: row.display_description,
      category: row.category_id
        ? {
            id: row.category_id,
            slug: `category-${row.category_id}`,
            name: row.category_name ?? 'Chưa phân loại',
          }
        : null,
      priceVnd: price,
      currency: 'VND' as const,
      availability: row.availability,
      stockFreshness: row.stock_freshness,
      stockQuantity:
        row.stock_freshness === 'FRESH' && row.availability !== 'UNKNOWN'
          ? money(row.stock_quantity)
          : null,
      productType: row.product_type || 'account',
      lastSyncedAt: iso(row.synced_at),
      ...(row.usage_instructions ? { usageInstructions: row.usage_instructions } : {}),
      ...(row.warranty_policy ? { warrantyPolicy: row.warranty_policy } : {}),
    };
  }

  categories() {
    return this.read(async (reader) => {
      const result = await reader.query<{ id: string; name: string; product_count: number }>(
        `SELECT category_id AS id,category_name AS name,count(*)::integer AS product_count
         FROM (${publicRows}) products WHERE category_id IS NOT NULL
         GROUP BY category_id,category_name ORDER BY category_name,category_id`,
      );
      return result.rows.map((row) => ({
        id: row.id,
        slug: `category-${row.id}`,
        name: row.name,
        productCount: row.product_count,
      }));
    });
  }

  products(input: unknown) {
    const parsed = parseQuery(input);
    const q = parsed;
    const order =
      q.sort === 'price_asc'
        ? 'sale_price_vnd ASC,id ASC'
        : q.sort === 'price_desc'
          ? 'sale_price_vnd DESC,id ASC'
          : 'updated_at DESC,id ASC';
    const search = (q.q || q.search || '')
      .replaceAll('\\', '\\\\')
      .replaceAll('%', '\\%')
      .replaceAll('_', '\\_');
    return this.read(async (reader) => {
      const result = await reader.query<{ total: number; items: PublicRow[] }>(
        `WITH candidates AS (SELECT * FROM (${publicRows}) public_products WHERE ($1='' OR display_name ILIKE '%'||$1||'%' ESCAPE '\\' OR display_description ILIKE '%'||$1||'%' ESCAPE '\\') AND ($2::uuid IS NULL OR category_id=$2)),
          ${stockCtes('$3')}, filtered AS NOT MATERIALIZED (SELECT * FROM stocked WHERE ($4::text IS NULL OR availability=$4)), page AS (SELECT * FROM filtered ORDER BY ${order} LIMIT $5 OFFSET $6)
         SELECT (SELECT count(*)::integer FROM filtered) AS total,COALESCE((SELECT json_agg(page ORDER BY ${order}) FROM page),'[]'::json) AS items`,
        [
          search,
          q.category ?? null,
          this.config.API_V2_STOCK_MAX_AGE_SECONDS,
          q.availability ?? null,
          q.limit,
          (q.page - 1) * q.limit,
        ],
      );
      const row = result.rows[0]!;
      return {
        items: row.items.map((item) => this.dto(item)),
        page: q.page,
        limit: q.limit,
        total: row.total,
        hasNext: q.page * q.limit < row.total,
      };
    });
  }

  detail(slug: string) {
    const raw = slug.replace(/^product-/, '');
    if (!z.string().uuid().safeParse(raw).success) throw new NotFoundException();
    return this.read(async (reader) => {
      const result = await reader.query<PublicRow>(
        `WITH candidates AS (SELECT * FROM (${publicRows}) products WHERE id=$1), ${stockCtes('$2')} SELECT * FROM stocked`,
        [raw, this.config.API_V2_STOCK_MAX_AGE_SECONDS],
      );
      if (!result.rows[0]) throw new NotFoundException();
      return this.dto(result.rows[0]);
    });
  }

  home() {
    return this.read(async (reader) => {
      const [categories, products] = await Promise.all([
        this.categoriesIn(reader),
        this.productsIn(reader),
      ]);
      return { categories, products };
    });
  }

  private async categoriesIn(reader: ReadExecutor) {
    const result = await reader.query<{ id: string; name: string; product_count: number }>(
      `SELECT category_id AS id,category_name AS name,count(*)::integer AS product_count FROM (${publicRows}) products WHERE category_id IS NOT NULL GROUP BY category_id,category_name ORDER BY category_name,category_id`,
    );
    return result.rows.map((row) => ({
      id: row.id,
      slug: `category-${row.id}`,
      name: row.name,
      productCount: row.product_count,
    }));
  }
  private async productsIn(reader: ReadExecutor) {
    const result = await reader.query<{ total: number; items: PublicRow[] }>(
      `WITH candidates AS (SELECT * FROM (${publicRows}) public_products), ${stockCtes('$1')}, page AS (SELECT * FROM stocked ORDER BY updated_at DESC,id ASC LIMIT 12) SELECT (SELECT count(*)::integer FROM stocked) AS total,COALESCE((SELECT json_agg(page ORDER BY updated_at DESC,id ASC) FROM page),'[]'::json) AS items`,
      [this.config.API_V2_STOCK_MAX_AGE_SECONDS],
    );
    const row = result.rows[0]!;
    return {
      items: row.items.map((item) => this.dto(item)),
      page: 1,
      limit: 12,
      total: row.total,
      hasNext: row.total > 12,
    };
  }
}
