import type { Pool } from 'pg';
import type { CustomerCategory, CustomerProduct, CustomerProductPage } from '@sumistore/contracts';
import type {
  CheckoutSnapshot,
  CustomerPool,
  CustomerRepositoryOptions,
} from './customer-types.js';
import { CustomerPricingPolicy, equal, money, signedToken } from './customer-pricing.js';

// P02 copies source text on initial sync. Only explicit admin text edits approve it for customers.
export const titleApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title')`;
export const descriptionApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'description')`;
export const safeProductSql = `SELECT s.id,s.version,s.display_name,CASE WHEN ${descriptionApproved} THEN s.display_description END AS display_description,${titleApproved} AS title_approved,s.sale_price_vnd,s.sellable,s.overrides_updated_at,s.margin_floor_bps,s.reviewed_cost_price_vnd,s.sort_order,p.supplier_product_id,p.cost_price_vnd,p.stock_qty,p.stock_status,(p.supplier_active AND source_supplier.status='ENABLED') AS supplier_active,p.synced_at,p.availability_status,p.availability_checked_at,p.category_id,c.name AS category_name FROM store_products s JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id) JOIN suppliers source_supplier ON source_supplier.id=p.supplier_id LEFT JOIN categories c ON c.id=p.category_id`;
const safeProductBody = safeProductSql.slice('SELECT '.length);

export class CustomerCatalog {
  constructor(
    private readonly pool: CustomerPool,
    private readonly options: CustomerRepositoryOptions,
    private readonly pricing: CustomerPricingPolicy,
  ) {}

  private eligibleWhere(start = 1, extra: string[] = []) {
    let index = start;
    const values: unknown[] = [];
    const maxAge = Math.max(0, Math.floor(this.options.maxAgeSeconds));
    const minMargin = Math.max(0, Math.floor(this.options.minMarginBps ?? 1000));
    const halt = Math.max(0, Math.floor(this.options.costIncreaseHaltBps ?? 1000));
    const ageParam = `$${index++}`;
    const marginParam = `$${index++}`;
    const haltParam = `$${index++}`;
    values.push(maxAge, minMargin, halt);
    return {
      where: [
        's.sellable=true',
        's.overrides_updated_at IS NOT NULL',
        titleApproved,
        'p.supplier_active=true',
        "source_supplier.status='ENABLED'",
        `p.stock_status='IN_STOCK'`,
        'p.stock_qty IS NOT NULL',
        'p.stock_qty >= 1',
        's.sale_price_vnd IS NOT NULL',
        's.sale_price_vnd > 0',
        'p.cost_price_vnd IS NOT NULL',
        'p.cost_price_vnd >= 0',
        `p.synced_at >= now() - (${ageParam}::int * interval '1 second')`,
        `(p.availability_checked_at IS NULL OR p.availability_checked_at < p.synced_at OR p.availability_status='AVAILABLE')`,
        `(s.sale_price_vnd-p.cost_price_vnd)*10000 >= s.sale_price_vnd*GREATEST(s.margin_floor_bps,${marginParam}::int)`,
        `(s.reviewed_cost_price_vnd IS NULL OR p.cost_price_vnd <= s.reviewed_cost_price_vnd OR (s.reviewed_cost_price_vnd > 0 AND (p.cost_price_vnd-s.reviewed_cost_price_vnd)*10000 <= s.reviewed_cost_price_vnd*${haltParam}::int))`,
        ...extra,
      ].join(' AND '),
      values,
    };
  }

  async categories(): Promise<CustomerCategory[]> {
    const eligible = this.eligibleWhere();
    const rows = await this.pool.query(
      `SELECT (array_agg(c.id ORDER BY btrim(regexp_replace(c.name, '[[:space:]]+', ' ', 'g')), c.id))[1] AS id,
              (array_agg(btrim(regexp_replace(c.name, '[[:space:]]+', ' ', 'g')) ORDER BY btrim(regexp_replace(c.name, '[[:space:]]+', ' ', 'g')), c.id))[1] AS name,
              COUNT(*)::int AS product_count
       FROM store_products s
       JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id)
       JOIN suppliers source_supplier ON source_supplier.id=p.supplier_id
       JOIN categories c ON c.id=p.category_id
       WHERE ${eligible.where}
       GROUP BY lower(btrim(regexp_replace(c.name, '[[:space:]]+', ' ', 'g')))
       ORDER BY name, id`,
      eligible.values,
    );
    return rows.rows.map((row) => ({
      id: this.pricing.categoryToken(String(row.id)),
      name: String(row.name ?? 'Khác'),
      productCount: Number(row.product_count),
    }));
  }

  private async resolveCategory(value: string | null): Promise<string | null> {
    if (value === null) return null;
    if (!/^c[A-Za-z0-9_-]{18}$/.test(value)) return null;
    const rows = await this.pool.query('SELECT id FROM categories ORDER BY id LIMIT 10001');
    if (rows.rows.length > 10000) throw new Error('customer_category_limit');
    const row = rows.rows.find((candidate) =>
      equal(value, this.pricing.categoryToken(String(candidate.id))),
    );
    return row ? String(row.id) : null;
  }

  async products(categoryToken: string | null, page: number): Promise<CustomerProductPage> {
    if (!Number.isInteger(page) || page < 1 || page > 10000) throw new Error('invalid_page');
    const category = await this.resolveCategory(categoryToken);
    if (categoryToken !== null && !category)
      return {
        items: [],
        page,
        pageSize: this.options.pageSize!,
        total: 0,
        hasNext: false,
        categoryId: null,
      };
    const start = (page - 1) * this.options.pageSize!;
    const extra = category
      ? [
          `p.category_id IN (SELECT member.id FROM categories member JOIN categories selected ON lower(btrim(regexp_replace(member.name,'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace(selected.name,'[[:space:]]+',' ','g'))) WHERE selected.id=$4::uuid)`,
        ]
      : [];
    const eligible = this.eligibleWhere(1, extra);
    const values = category
      ? [...eligible.values, category, this.options.pageSize! + 1, start]
      : [...eligible.values, this.options.pageSize! + 1, start];
    const limitParam = category ? '$5' : '$4';
    const offsetParam = category ? '$6' : '$5';
    const rows = await this.pool.query(
      `WITH eligible AS (SELECT ${safeProductBody} WHERE ${eligible.where})
       SELECT eligible.*, COUNT(*) OVER()::int AS total_count
       FROM eligible
       ORDER BY sort_order,id
       LIMIT ${limitParam} OFFSET ${offsetParam}`,
      values,
    );
    const total = Number(rows.rows[0]?.total_count ?? 0);
    return {
      items: rows.rows
        .slice(0, this.options.pageSize)
        .map((row) => this.pricing.publicProduct(row)),
      page,
      pageSize: this.options.pageSize!,
      total,
      hasNext: start + this.options.pageSize! < total,
      categoryId: categoryToken,
    };
  }

  async product(value: string): Promise<CustomerProduct | null> {
    if (!/^p[A-Za-z0-9_-]{18}$/.test(value)) return null;
    const candidates = await this.pool.query(
      `SELECT s.id FROM store_products s WHERE s.sellable=true AND s.overrides_updated_at IS NOT NULL AND ${titleApproved} ORDER BY s.id LIMIT 10001`,
    );
    if (candidates.rows.length > 10000) throw new Error('customer_catalog_limit');
    const candidate = candidates.rows.find((row) =>
      equal(value, signedToken('p', String(row.id), this.options.callbackSecret)),
    );
    if (!candidate) return null;
    const row = (
      await this.pool.query(`${safeProductSql} WHERE s.id=$1 LIMIT 1`, [String(candidate.id)])
    ).rows[0];
    return row ? this.pricing.publicProduct(row) : null;
  }

  async checkoutProductId(value: string): Promise<string | null> {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
      return value.toLowerCase();
    if (!/^p[A-Za-z0-9_-]{18}$/.test(value)) return null;
    const candidates = (
      await this.pool.query('SELECT id FROM store_products ORDER BY id LIMIT 10001')
    ).rows;
    if (candidates.length > 10000) throw new Error('customer_catalog_limit');
    const candidate = candidates.find((row) =>
      equal(value, signedToken('p', String(row.id), this.options.callbackSecret)),
    );
    return candidate ? String(candidate.id) : null;
  }

  async checkoutSnapshot(value: string, lock = true): Promise<CheckoutSnapshot | null> {
    const canonicalId = /^[0-9a-f-]{36}$/i.test(value) ? value : null;
    if (!canonicalId && !/^p[A-Za-z0-9_-]{18}$/.test(value)) return null;
    const candidates = canonicalId
      ? (
          await this.pool.query(
            'SELECT id,supplier_offer_id FROM store_products WHERE id=$1 AND sellable=true',
            [canonicalId],
          )
        ).rows
      : (
          await this.pool.query(
            'SELECT id,supplier_offer_id FROM store_products WHERE sellable=true ORDER BY id LIMIT 10001',
          )
        ).rows;
    if (candidates.length > 10000) throw new Error('customer_catalog_limit');
    const candidate = canonicalId
      ? candidates[0]
      : candidates.find((row) =>
          equal(value, signedToken('p', String(row.id), this.options.callbackSecret)),
        );
    if (!candidate) return null;
    const native = candidate.supplier_offer_id
      ? (
          await this.pool.query(
            `SELECT s.*,${titleApproved} AS title_approved,o.id AS offer_id,o.external_product_id,
        o.supplier_id,o.product_type,o.metadata,projected.cost_price_vnd,o.price_currency,
        projected.stock_qty,projected.stock_status,projected.synced_at,
        projected.supplier_active AS supplier_active
       FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id AND o.store_product_id=s.id
       JOIN catalog_supplier_projection projected ON projected.id=o.id
       WHERE s.id=$1${lock ? ' FOR UPDATE OF s,o' : ''}`,
            [candidate.id],
          )
        ).rows[0]
      : undefined;
    if (native) {
      if (
        native.price_currency !== 'VND' ||
        !this.pricing.can(native, !lock) ||
        (native.supplier_id === 'vuavia' &&
          (Date.now() - new Date(native.synced_at).getTime() > 60000 ||
            Date.now() - new Date(native.synced_at).getTime() < -5000))
      )
        return null;
      return {
        shopId: String(native.id),
        supplierProductId: String(native.external_product_id),
        supplierId: String(native.supplier_id),
        supplierOfferId: String(native.offer_id),
        productType: String(native.product_type || 'unknown'),
        purchaseRequirements: native.metadata?.purchaseRequirements || {},
        title: String(native.display_name),
        version: Number(native.version),
        unitPriceVnd: money(native.sale_price_vnd)!,
        costVnd: money(native.cost_price_vnd, true)!,
        stockQty: Number(native.stock_qty),
      };
    }
    if (lock)
      await this.pool.query(
        `SELECT s.id FROM store_products s
      JOIN supplier_products p ON p.id=s.supplier_product_id WHERE s.id=$1 FOR UPDATE OF s,p`,
        [candidate.id],
      );
    const locked = await this.pool.query(
      `${safeProductSql} WHERE s.id=$1${lock ? ' FOR UPDATE OF s' : ''}`,
      [candidate.id],
    );
    const row = locked.rows[0];
    if (!row || !this.pricing.can(row, !lock)) return null;
    return {
      shopId: String(row.id),
      supplierProductId: String(row.supplier_product_id),
      title: String(row.display_name),
      version: Number(row.version),
      unitPriceVnd: money(row.sale_price_vnd)!,
      costVnd: money(row.cost_price_vnd, true)!,
      stockQty: Number(row.stock_qty),
    };
  }
}

export type CustomerCatalogPool = Pick<Pool, 'query'>;
