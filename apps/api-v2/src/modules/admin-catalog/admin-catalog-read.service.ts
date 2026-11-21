import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import {
  adminCatalogQuery,
  adminProductColumns,
  adminProductDto,
  type AdminProductRow,
} from './admin-catalog.model.js';

const supplierId = z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/);
const operationalQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().max(200).default(''),
    q: z.string().max(200).optional(),
    categoryId: z.string().uuid().optional(),
    supplierId: supplierId.optional(),
    status: z
      .enum(['ACTIVE', 'DISABLED', 'IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN', 'UNPRICED', 'ATTENTION'])
      .optional(),
    sort: z
      .enum(['default', 'price_desc', 'price_asc', 'profit_desc', 'stock_desc'])
      .default('default'),
  })
  .strict()
  .refine((value) => (value.page - 1) * value.limit <= 10000);
const scopeQuery = z
  .object({
    search: z.string().max(200).default(''),
    q: z.string().max(200).optional(),
    categoryId: z.string().uuid().optional(),
    supplierId: supplierId.optional(),
  })
  .strict();
const titleApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title')`;
const operationalSelect = `SELECT s.id,s.website_image_path,s.display_name,s.display_description,s.usage_instructions,s.warranty_policy,s.sale_price_vnd,s.sellable,s.margin_floor_bps,s.version,s.sort_order,s.reviewed_cost_price_vnd,s.overrides_updated_at,${titleApproved} AS title_approved,s.updated_at,
 source.supplier_product_id,source.name AS supplier_name,source.description AS supplier_description,
 COALESCE(source.cost_price_vnd,CASE WHEN so.price_currency='VND' AND so.price_amount=trunc(so.price_amount) AND so.price_amount BETWEEN 0 AND 9007199254740991 THEN so.price_amount::bigint END) AS cost_price_vnd,
 source.stock_qty,source.stock_status,(source.supplier_active AND COALESCE(supplier_gate.status='ENABLED',true)) AS supplier_active,source.synced_at,source.availability_status,source.availability_reason,source.availability_source,source.availability_checked_at,source.availability_stock_qty,c.id AS category_id,c.name AS category_name,source.supplier_id,source.product_type,source.purchase_requirements,so.metadata->>'deliveryType' AS delivery_type
 FROM store_products s JOIN catalog_supplier_projection source ON source.id=COALESCE(s.supplier_product_id,s.supplier_offer_id) LEFT JOIN supplier_offers so ON so.id=s.supplier_offer_id LEFT JOIN suppliers supplier_gate ON supplier_gate.id=source.supplier_id LEFT JOIN categories c ON c.id=source.category_id`;

type OperationalRow = {
  id: string;
  website_image_path: string | null;
  display_name: string;
  display_description: string | null;
  usage_instructions: string | null;
  warranty_policy: string | null;
  sale_price_vnd: unknown;
  sellable: boolean;
  margin_floor_bps: number;
  version: number;
  sort_order: number;
  reviewed_cost_price_vnd: unknown;
  overrides_updated_at: Date | string | null;
  title_approved: boolean;
  updated_at: Date | string;
  supplier_product_id: string;
  supplier_name: string;
  supplier_description: string | null;
  cost_price_vnd: unknown;
  stock_qty: number | null;
  stock_status: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  supplier_active: boolean;
  synced_at: Date | string;
  availability_status: string | null;
  availability_reason: string | null;
  availability_source: string | null;
  availability_checked_at: Date | string | null;
  availability_stock_qty: number | null;
  category_id: string | null;
  category_name: string | null;
  supplier_id: string;
  product_type: string | null;
  purchase_requirements: unknown;
  delivery_type: string | null;
};

function money(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('MONEY_OUT_OF_RANGE');
  return n;
}
function iso(value: Date | string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}
function imageUrl(path: unknown, id: string, config: ApiV2Config): string | null {
  if (typeof path !== 'string' || !config.API_V2_SUPABASE_URL) return null;
  const valid = new RegExp(
    `^${id}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$`,
    'i',
  ).test(path);
  try {
    const url = new URL(config.API_V2_SUPABASE_URL);
    return valid && url.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)
      ? `${url.origin}/storage/v1/object/public/product-images/${path}`
      : null;
  } catch {
    return null;
  }
}

@Injectable()
export class AdminCatalogReadService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  private async member(reader: ReadExecutor, subject: string) {
    await requireMembership(reader, subject);
  }
  private search(input: { search?: string | undefined; q?: string | undefined }) {
    return (input.search ?? input.q ?? '')
      .replaceAll('\\', '\\\\')
      .replaceAll('%', '\\%')
      .replaceAll('_', '\\_');
  }

  private fullDto(row: OperationalRow) {
    const price = money(row.sale_price_vnd),
      cost = money(row.cost_price_vnd),
      reviewed = money(row.reviewed_cost_price_vnd);
    const margin = price !== null && cost !== null ? price - cost : null;
    const marginBps = margin !== null && price ? Math.floor((margin * 10000) / price) : null;
    const synced = new Date(row.synced_at).getTime(),
      age = Date.now() - synced;
    const fresh =
      Number.isFinite(synced) &&
      age >= -5000 &&
      age <=
        (row.supplier_id === 'canboso'
          ? Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS)
          : this.config.API_V2_STOCK_MAX_AGE_SECONDS) *
          1000;
    const warnings: string[] = [];
    if (
      row.availability_checked_at &&
      new Date(row.availability_checked_at).getTime() >= synced &&
      row.availability_status !== 'AVAILABLE'
    )
      warnings.push(`PREFLIGHT_${row.availability_status}`);
    if (price === null) warnings.push('PRICE_REQUIRED');
    if (cost === null) warnings.push('COST_UNKNOWN');
    if (
      marginBps !== null &&
      marginBps < Math.max(this.config.API_V2_CATALOG_MIN_MARGIN_BPS, row.margin_floor_bps ?? 0)
    )
      warnings.push('MARGIN_BELOW_MINIMUM');
    if (
      cost !== null &&
      reviewed !== null &&
      cost > reviewed &&
      (reviewed === 0 ||
        (cost - reviewed) * 10000 > reviewed * this.config.API_V2_CATALOG_COST_INCREASE_HALT_BPS)
    )
      warnings.push('COST_INCREASE_REVIEW_REQUIRED');
    if (!fresh) warnings.push('SUPPLIER_DATA_STALE');
    if (!row.supplier_active) warnings.push('SUPPLIER_UNAVAILABLE');
    if (row.stock_status === 'UNKNOWN') warnings.push('STOCK_UNKNOWN');
    if (row.stock_status === 'OUT_OF_STOCK') warnings.push('OUT_OF_STOCK');
    if (!row.title_approved || !row.overrides_updated_at) warnings.push('TITLE_APPROVAL_REQUIRED');
    const status =
      !row.sellable || !row.supplier_active
        ? 'DISABLED'
        : row.stock_status === 'OUT_OF_STOCK'
          ? 'OUT_OF_STOCK'
          : warnings.length
            ? 'UNKNOWN'
            : 'ACTIVE';
    return {
      id: row.id,
      websiteImageUrl: imageUrl(row.website_image_path, row.id, this.config),
      title: row.display_name,
      description: row.display_description,
      usageInstructions: row.usage_instructions,
      warrantyPolicy: row.warranty_policy,
      categoryId: row.category_id,
      categoryName: row.category_name ?? 'Chưa phân loại',
      salePriceVnd: price,
      supplierCostVnd: cost,
      currency: 'VND',
      availableStock: row.stock_qty,
      stockStatus: row.stock_status,
      status,
      isPublished: row.sellable,
      effectiveSellable: row.sellable && warnings.length === 0,
      lastSyncedAt: iso(row.synced_at),
      updatedAt: iso(row.updated_at),
      version: row.version,
      sortOrder: row.sort_order,
      marginVnd: margin,
      marginBps,
      minimumMarginBps: Math.max(
        this.config.API_V2_CATALOG_MIN_MARGIN_BPS,
        row.margin_floor_bps ?? 0,
      ),
      warnings,
      supplier: {
        externalId: row.supplier_product_id,
        title: row.supplier_name,
        description: row.supplier_description,
        active: row.supplier_active,
      },
      supplierId: row.supplier_id,
      productType: row.product_type,
      deliveryType: row.delivery_type,
      purchaseRequirements: row.purchase_requirements ?? null,
    };
  }

  private rows(reader: ReadExecutor, input: unknown) {
    const parsed = operationalQuery.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const q = parsed.data;
    const search = this.search(q);
    return reader
      .query<OperationalRow>(
        `${operationalSelect} WHERE ($1='' OR s.display_name ILIKE '%'||$1||'%' ESCAPE '\\' OR source.name ILIKE '%'||$1||'%' ESCAPE '\\' OR source.supplier_product_id ILIKE '%'||$1||'%' ESCAPE '\\') AND ($2::uuid IS NULL OR c.id=$2) AND ($3::text IS NULL OR source.supplier_id=$3) ORDER BY s.sort_order,s.id LIMIT 10001`,
        [search, q.categoryId ?? null, q.supplierId ?? null],
      )
      .then((result) => ({ q, rows: result.rows }));
  }

  listOperational(input: unknown, subject: string) {
    return this.database.read(async (reader) => {
      await this.member(reader, subject);
      const { q, rows } = await this.rows(reader, input);
      if (rows.length > 10000) throw new BadRequestException('CATALOG_QUERY_TOO_BROAD');
      let items = rows.map((row) => this.fullDto(row));
      if (q.status)
        items = items.filter((item) =>
          q.status === 'ATTENTION'
            ? item.warnings.length > 0 ||
              (item.salePriceVnd !== null &&
                item.supplierCostVnd !== null &&
                item.salePriceVnd <= item.supplierCostVnd)
            : q.status === 'UNPRICED'
              ? item.salePriceVnd === null || item.salePriceVnd === 0
              : q.status === 'IN_STOCK'
                ? item.stockStatus === 'IN_STOCK'
                : q.status === 'OUT_OF_STOCK'
                  ? item.stockStatus === 'OUT_OF_STOCK'
                  : item.status === q.status,
        );
      if (q.sort !== 'default')
        items.sort((a, b) =>
          q.sort === 'price_desc'
            ? (b.salePriceVnd ?? 0) - (a.salePriceVnd ?? 0)
            : q.sort === 'price_asc'
              ? (a.salePriceVnd ?? 0) - (b.salePriceVnd ?? 0)
              : q.sort === 'profit_desc'
                ? (b.marginVnd ?? 0) - (a.marginVnd ?? 0)
                : (b.availableStock ?? 0) - (a.availableStock ?? 0),
        );
      return {
        items: items.slice((q.page - 1) * q.limit, q.page * q.limit),
        page: q.page,
        limit: q.limit,
        total: items.length,
      };
    });
  }

  stats(input: unknown, subject: string) {
    return this.database.read(async (reader) => {
      await this.member(reader, subject);
      const parsed = scopeQuery.safeParse(input);
      if (!parsed.success) throw new BadRequestException();
      const { rows } = await this.rows(reader, { ...parsed.data, limit: 100, page: 1 });
      if (rows.length > 10000) throw new BadRequestException('CATALOG_QUERY_TOO_BROAD');
      const items = rows.map((row) => this.fullDto(row));
      return {
        total: items.length,
        active: items.filter((x) => x.status === 'ACTIVE').length,
        disabled: items.filter((x) => x.status === 'DISABLED').length,
        inStock: items.filter((x) => x.stockStatus === 'IN_STOCK').length,
        outOfStock: items.filter((x) => x.stockStatus === 'OUT_OF_STOCK').length,
        unpriced: items.filter((x) => x.salePriceVnd === null || x.salePriceVnd === 0).length,
        attention: items.filter(
          (x) =>
            x.warnings.length > 0 ||
            (x.salePriceVnd !== null &&
              x.supplierCostVnd !== null &&
              x.salePriceVnd <= x.supplierCostVnd),
        ).length,
      };
    });
  }

  categories(input: unknown, subject: string) {
    return this.database.read(async (reader) => {
      await this.member(reader, subject);
      const parsed = z.object({ supplierId: supplierId.optional() }).strict().safeParse(input);
      if (!parsed.success) throw new BadRequestException();
      if (
        parsed.data.supplierId &&
        !(await reader.query('SELECT 1 FROM suppliers WHERE id=$1', [parsed.data.supplierId]))
          .rows[0]
      )
        throw new NotFoundException();
      const result = await reader.query(
        `SELECT c.id,c.name,c.active,c.fetched_at,count(s.id)::integer AS product_count FROM categories c LEFT JOIN catalog_supplier_projection source ON source.category_id=c.id LEFT JOIN store_products s ON COALESCE(s.supplier_product_id,s.supplier_offer_id)=source.id WHERE ($1::text IS NULL OR source.supplier_id=$1) GROUP BY c.id ORDER BY c.name,c.id`,
        [parsed.data.supplierId ?? null],
      );
      return result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        active: row.active,
        productCount: row.product_count,
        lastSyncedAt: iso(row.fetched_at),
      }));
    });
  }

  syncRuns(id: string | undefined, subject: string) {
    return this.database.read(async (reader) => {
      await this.member(reader, subject);
      const result = await reader.query(
        `SELECT id,kind,status,started_at,completed_at,pages,products_seen,products_written,categories_seen,unavailable_count,error_code,duration_ms,trigger_source,inserted_count,updated_count,unchanged_count,failed_count FROM catalog_sync_runs WHERE ($1::uuid IS NULL OR id=$1) ORDER BY started_at DESC LIMIT 50`,
        [id ?? null],
      );
      return result.rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        status: r.status,
        startedAt: iso(r.started_at),
        completedAt: iso(r.completed_at),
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
    });
  }
  health(subject: string) {
    return this.database.read(async (reader) => {
      await this.member(reader, subject);
      const success = await reader.query(
        `SELECT max(completed_at) AS last_success_at FROM catalog_sync_runs WHERE kind='FULL' AND status='SUCCEEDED'`,
      );
      const latest = await this.syncRunsIn(reader);
      const last = iso(success.rows[0]?.last_success_at);
      return {
        botHealth: 'UNKNOWN',
        supplierHealth: !last
          ? 'UNKNOWN'
          : latest?.status === 'FAILED' ||
              Date.now() - Date.parse(last) > this.config.API_V2_STOCK_MAX_AGE_SECONDS * 1000
            ? 'DEGRADED'
            : 'ONLINE',
        lastSuccessfulSyncAt: last,
        latestRun: latest,
      };
    });
  }
  private async syncRunsIn(reader: ReadExecutor) {
    const r = await reader.query(
      `SELECT id,kind,status,started_at,completed_at,pages,products_seen,products_written,categories_seen,unavailable_count,error_code,duration_ms,trigger_source,inserted_count,updated_count,unchanged_count,failed_count FROM catalog_sync_runs WHERE kind<>'BALANCE' ORDER BY started_at DESC LIMIT 1`,
    );
    const x = r.rows[0];
    return x
      ? {
          id: x.id,
          kind: x.kind,
          status: x.status,
          startedAt: iso(x.started_at),
          completedAt: iso(x.completed_at),
          pages: x.pages,
          productsSeen: x.products_seen,
          productsWritten: x.products_written,
          categoriesSeen: x.categories_seen,
          unavailableCount: x.unavailable_count,
          errorCode: x.error_code,
          durationMs: x.duration_ms,
          trigger: x.trigger_source ?? 'manual',
          insertedCount: x.inserted_count ?? 0,
          updatedCount: x.updated_count ?? 0,
          unchangedCount: x.unchanged_count ?? 0,
          failedCount: x.failed_count ?? 0,
        }
      : null;
  }

  list(input: unknown, subject: string) {
    const parsed = adminCatalogQuery.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const q = parsed.data;
    const search = q.q.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
    return this.database.read(async (reader) => {
      await this.member(reader, subject);
      const result = await reader.query<{ total: number; items: AdminProductRow[] }>(
        `WITH filtered AS NOT MATERIALIZED (SELECT ${adminProductColumns} FROM store_products WHERE ($1='' OR display_name ILIKE '%'||$1||'%' ESCAPE '\\')),page AS (SELECT * FROM filtered ORDER BY updated_at DESC,id LIMIT $2 OFFSET $3) SELECT (SELECT count(*)::int FROM filtered) AS total,COALESCE((SELECT json_agg(page ORDER BY updated_at DESC,id) FROM page),'[]'::json) AS items`,
        [search, q.limit, (q.page - 1) * q.limit],
      );
      const row = result.rows[0]!;
      return {
        items: row.items.map(adminProductDto),
        total: row.total,
        page: q.page,
        limit: q.limit,
      };
    });
  }
  detail(id: string, subject: string) {
    return this.database.read(async (reader) => {
      await this.member(reader, subject);
      const result = await reader.query<AdminProductRow>(
        `SELECT ${adminProductColumns} FROM store_products WHERE id=$1`,
        [id],
      );
      if (!result.rows[0]) throw new NotFoundException();
      return adminProductDto(result.rows[0]);
    });
  }
}
