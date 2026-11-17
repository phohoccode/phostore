import { requestOrderRefund, verifiedCapturedPaymentSql } from './refund-request.js';
import { customerCancellationColumns } from './cancellation-policy.js';
export { customerCancellationColumns, customerCancellationRiskSql } from './cancellation-policy.js';
export {
  requestOrderRefund,
  RefundRequestError,
  verifiedCapturedPaymentSql,
} from './refund-request.js';
export * from './order-access.js';
export { customerOrderStatusLabels } from '@sumistore/contracts';
import {
  customerOrderState,
  customerOrderPaymentState,
  canCustomerCancelOrder,
} from '@sumistore/contracts';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import type { Pool, QueryResultRow } from 'pg';
import { ShoppingDraftRepository, MAX_PURCHASE_QUANTITY } from './shopping.js';
export {
  ShoppingDraftRepository,
  MAX_PURCHASE_QUANTITY,
  parseQuantity,
  type ShoppingDraft,
} from './shopping.js';

import type {
  CustomerStockLabel,
  CustomerCategory,
  CustomerProduct,
  CustomerProductPage,
  CustomerOrder,
  CustomerPreview,
} from '@sumistore/contracts';
export type {
  CustomerCategory,
  CustomerProduct,
  CustomerProductPage,
  CustomerOrder,
  CustomerPreview,
} from '@sumistore/contracts';
export { BotContentStore, BotContentCache } from './bot-content.js';
export type TelegramCustomerProfile = {
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
};
export type CustomerReadRepository = {
  ensureCustomer(telegramUserId: string, profile?: TelegramCustomerProfile): Promise<void>;
  claimUpdate(updateId: number, payloadHash: string): Promise<boolean>;
  categories(): Promise<CustomerCategory[]>;
  products(categoryToken: string | null, page: number): Promise<CustomerProductPage>;
  product(token: string): Promise<CustomerProduct | null>;
  orders(telegramUserId: string, page?: number, pageSize?: number): Promise<CustomerOrder[]>;
  /** Optional offset-based window used by high-volume bot pagination. */
  ordersWindow?(telegramUserId: string, offset: number, limit: number): Promise<CustomerOrder[]>;
  navigationSession?(
    ownerTelegramId: string,
    chatId: string,
  ): Promise<{
    messageId: number;
    messageKind: 'TEXT' | 'REPLY_HOME';
    version: number;
  } | null>;
  saveNavigationSession?(
    ownerTelegramId: string,
    chatId: string,
    messageId: number,
    messageKind: 'TEXT' | 'REPLY_HOME',
  ): Promise<void>;
  clearNavigationSession?(
    ownerTelegramId: string,
    chatId: string,
    messageId?: number,
  ): Promise<void>;
  orderResolution?(
    telegramUserId: string,
    publicCode: string,
  ): Promise<{
    publicCode: string;
    title?: string;
    amountVnd?: number;
    paymentState: string;
    purchaseState: string;
    fulfillmentState: string;
    resolutionState: string;
    refundStatus: string | null;
    canRequestRefund: boolean;
    canCancel?: boolean;
    canceledAt?: string | null;
    refundConsiderationAmountVnd?: number | null;
  }>;
  requestRefund?(
    telegramUserId: string,
    publicCode: string,
  ): Promise<{ publicCode: string; resolutionState: string; refundStatus: string }>;
  drafts?: ShoppingDraftRepository;
};
export type CustomerRepositoryOptions = {
  callbackSecret: string;
  maxAgeSeconds: number;
  pageSize?: number;
  lowStockThreshold?: number;
  quantityMax?: number;
  minMarginBps?: number;
  costIncreaseHaltBps?: number;
};
type Row = QueryResultRow;
const token = (prefix: string, id: string, secret: string) =>
  prefix + createHmac('sha256', secret).update(id).digest('base64url').slice(0, 18);
const equal = (a: string, b: string) => {
  const aa = Buffer.from(a),
    bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
};
const money = (value: unknown, allowZero = false): number | null => {
  if (value == null) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && (allowZero ? n >= 0 : n > 0) ? n : null;
};
const iso = (value: Date | string) => new Date(value).toISOString();
// P02 copies source text on initial sync. Only explicit admin text edits approve it for customers.
const titleApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title')`;
const descriptionApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'description')`;
const safeProductSql = `SELECT s.id,s.version,s.display_name,CASE WHEN ${descriptionApproved} THEN s.display_description END AS display_description,${titleApproved} AS title_approved,s.sale_price_vnd,s.sellable,s.overrides_updated_at,s.margin_floor_bps,s.reviewed_cost_price_vnd,s.sort_order,p.supplier_product_id,p.cost_price_vnd,p.stock_qty,p.stock_status,p.supplier_active,p.synced_at,p.availability_status,p.availability_checked_at,p.category_id,c.name AS category_name FROM store_products s JOIN supplier_products p ON p.id=s.supplier_product_id LEFT JOIN categories c ON c.id=p.category_id`;
const safeProductBody = safeProductSql.slice('SELECT '.length);
export class CustomerRepository implements CustomerReadRepository {
  readonly drafts: ShoppingDraftRepository;
  private readonly pageSize: number;
  private readonly lowStock: number;
  private readonly quantityMax: number;
  constructor(
    private readonly pool: Pick<Pool, 'query'>,
    private readonly options: CustomerRepositoryOptions,
  ) {
    this.drafts = new ShoppingDraftRepository(pool);
    if (!options.callbackSecret || options.callbackSecret.length < 32)
      throw new Error('BOT_CALLBACK_SECRET is required');
    this.pageSize = options.pageSize ?? 6;
    this.lowStock = options.lowStockThreshold ?? 5;
    this.quantityMax = options.quantityMax ?? MAX_PURCHASE_QUANTITY;
    if (
      !Number.isInteger(this.pageSize) ||
      this.pageSize < 1 ||
      this.pageSize > 20 ||
      !Number.isInteger(this.quantityMax) ||
      this.quantityMax < 1 ||
      this.quantityMax > 100
    )
      throw new Error('Invalid customer catalog limits');
  }
  async ensureCustomer(telegramUserId: string, profile?: TelegramCustomerProfile): Promise<void> {
    if (!/^[0-9]{1,30}$/.test(telegramUserId)) throw new Error('invalid_telegram_user_id');
    if (profile) {
      const name = (value: string | null | undefined) =>
        typeof value === 'string'
          ? Array.from(value.replace(/\p{Cc}/gu, ' ').trim())
              .slice(0, 128)
              .join('') || null
          : null;
      const username = profile.username?.trim() || null;
      await this.pool.query(
        `INSERT INTO customers(telegram_user_id,telegram_username,telegram_first_name,telegram_last_name,telegram_profile_updated_at)
         VALUES($1,$2,$3,$4,clock_timestamp())
         ON CONFLICT(telegram_user_id) WHERE telegram_user_id IS NOT NULL DO UPDATE SET
           telegram_username=excluded.telegram_username,telegram_first_name=excluded.telegram_first_name,
           telegram_last_name=excluded.telegram_last_name,telegram_profile_updated_at=excluded.telegram_profile_updated_at
         WHERE customers.telegram_profile_updated_at IS NULL OR
           ROW(customers.telegram_username,customers.telegram_first_name,customers.telegram_last_name)
           IS DISTINCT FROM ROW(excluded.telegram_username,excluded.telegram_first_name,excluded.telegram_last_name)`,
        [
          telegramUserId,
          username && /^[A-Za-z0-9_]{1,32}$/.test(username) ? username : null,
          name(profile.first_name),
          name(profile.last_name),
        ],
      );
      return;
    }
    await this.pool.query(
      'INSERT INTO customers(telegram_user_id) VALUES($1) ON CONFLICT DO NOTHING',
      [telegramUserId],
    );
  }
  async claimUpdate(updateId: number, payloadHash: string): Promise<boolean> {
    if (!Number.isSafeInteger(updateId) || updateId < 0 || !/^[a-f0-9]{64}$/.test(payloadHash))
      throw new Error('invalid_update');
    const r = await this.pool.query(
      'INSERT INTO telegram_updates(update_id,payload_hash) VALUES($1,$2) ON CONFLICT(update_id) DO NOTHING RETURNING update_id',
      [updateId, payloadHash],
    );
    return r.rowCount === 1;
  }
  private can(r: Row, ignoreObservation = false): boolean {
    const price = money(r.sale_price_vnd),
      cost = money(r.cost_price_vnd, true);
    if (
      !r.sellable ||
      !r.title_approved ||
      !r.overrides_updated_at ||
      !r.supplier_active ||
      r.stock_status !== 'IN_STOCK' ||
      !Number.isInteger(r.stock_qty) ||
      r.stock_qty < 1 ||
      price === null ||
      cost === null
    )
      return false;
    if (
      !ignoreObservation &&
      r.availability_checked_at &&
      new Date(r.availability_checked_at).getTime() >= new Date(r.synced_at).getTime() &&
      r.availability_status !== 'AVAILABLE'
    )
      return false;
    if (!(Date.now() - new Date(r.synced_at).getTime() <= this.options.maxAgeSeconds * 1000))
      return false;
    const margin = ((BigInt(price) - BigInt(cost)) * 10000n) / BigInt(price);
    if (margin < BigInt(Math.max(Number(r.margin_floor_bps), this.options.minMarginBps ?? 1000)))
      return false;
    const reviewed = money(r.reviewed_cost_price_vnd, true);
    const rise =
      reviewed !== null &&
      cost > reviewed &&
      (reviewed === 0 ||
        BigInt(cost - reviewed) * 10000n >
          BigInt(reviewed) * BigInt(this.options.costIncreaseHaltBps ?? 1000));
    if (rise) return false;
    return true;
  }
  private publicProduct(r: Row): CustomerProduct {
    const price = money(r.sale_price_vnd),
      stock = r.stock_qty == null ? null : Number(r.stock_qty),
      fresh = Date.now() - new Date(r.synced_at).getTime() <= this.options.maxAgeSeconds * 1000;
    let stockLabel: CustomerStockLabel = 'UNKNOWN';
    if (!fresh || stock === null || r.stock_status === 'UNKNOWN') stockLabel = 'UNKNOWN';
    else if (r.stock_status === 'OUT_OF_STOCK' || stock === 0) stockLabel = 'OUT_OF_STOCK';
    else if (stock !== null && stock <= this.lowStock) stockLabel = 'LOW_STOCK';
    else stockLabel = 'AVAILABLE';
    const canPreview = this.can(r);
    return {
      id: token('p', String(r.id), this.options.callbackSecret),
      title: String(r.display_name),
      description: r.display_description == null ? null : String(r.display_description),
      categoryId: r.category_id
        ? token('c', String(r.category_id), this.options.callbackSecret)
        : null,
      priceVnd: price,
      stockLabel,
      canPreview,
      availableStock: fresh ? stock : null,
      version: Number(r.version),
      quantityMax: canPreview ? Math.min(this.quantityMax, stock ?? 1) : 1,
    };
  }
  private categoryToken(id: string) {
    return token('c', id, this.options.callbackSecret);
  }
  /**
   * Keep the public visibility policy in SQL so list/category reads do not
   * transfer the entire catalog and filter it in Node. `can()` remains the
   * final projection guard for defense in depth and checkout rechecks.
   */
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
      `SELECT p.category_id AS id, c.name, COUNT(*)::int AS product_count
       FROM store_products s
       JOIN supplier_products p ON p.id=s.supplier_product_id
       JOIN categories c ON c.id=p.category_id
       WHERE ${eligible.where}
       GROUP BY p.category_id,c.id,c.name
       ORDER BY c.name,c.id`,
      eligible.values,
    );
    return rows.rows.map((r) => ({
      id: this.categoryToken(String(r.id)),
      name: String(r.name ?? 'Khác'),
      productCount: Number(r.product_count),
    }));
  }
  private async resolveCategory(t: string | null): Promise<string | null> {
    if (t === null) return null;
    if (!/^c[A-Za-z0-9_-]{18}$/.test(t)) return null;
    const rows = await this.pool.query('SELECT id FROM categories ORDER BY id LIMIT 10001');
    if (rows.rows.length > 10000) throw new Error('customer_category_limit');
    const row = rows.rows.find((r) => equal(t, this.categoryToken(String(r.id))));
    return row ? String(row.id) : null;
  }
  async products(categoryToken: string | null, page: number): Promise<CustomerProductPage> {
    if (!Number.isInteger(page) || page < 1 || page > 10000) throw new Error('invalid_page');
    const category = await this.resolveCategory(categoryToken);
    if (categoryToken !== null && !category)
      return {
        items: [],
        page,
        pageSize: this.pageSize,
        total: 0,
        hasNext: false,
        categoryId: null,
      };
    const start = (page - 1) * this.pageSize;
    const extra = category ? [`p.category_id=$4`] : [];
    const eligible = this.eligibleWhere(1, extra);
    const values = category
      ? [...eligible.values, category, this.pageSize + 1, start]
      : [...eligible.values, this.pageSize + 1, start];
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
      items: rows.rows.slice(0, this.pageSize).map((r) => this.publicProduct(r)),
      page,
      pageSize: this.pageSize,
      total,
      hasNext: start + this.pageSize < total,
      categoryId: categoryToken,
    };
  }
  async product(t: string): Promise<CustomerProduct | null> {
    if (!/^p[A-Za-z0-9_-]{18}$/.test(t)) return null;
    const candidates = await this.pool.query(
      `SELECT s.id FROM store_products s WHERE s.sellable=true AND s.overrides_updated_at IS NOT NULL AND ${titleApproved} ORDER BY s.id LIMIT 10001`,
    );
    if (candidates.rows.length > 10000) throw new Error('customer_catalog_limit');
    const candidate = candidates.rows.find((r) =>
      equal(t, token('p', String(r.id), this.options.callbackSecret)),
    );
    if (!candidate) return null;
    const row = (
      await this.pool.query(`${safeProductSql} WHERE s.id=$1 LIMIT 1`, [String(candidate.id)])
    ).rows[0];
    return row ? this.publicProduct(row) : null;
  }
  /** Backend-only checkout projection; call inside a transaction. Never serialize to customers. */
  async checkoutProductId(t: string): Promise<string | null> {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t))
      return t.toLowerCase();
    if (!/^p[A-Za-z0-9_-]{18}$/.test(t)) return null;
    const candidates = (
      await this.pool.query('SELECT id FROM store_products ORDER BY id LIMIT 10001')
    ).rows;
    if (candidates.length > 10000) throw new Error('customer_catalog_limit');
    const candidate = candidates.find((r) =>
      equal(t, token('p', String(r.id), this.options.callbackSecret)),
    );
    return candidate ? String(candidate.id) : null;
  }
  async checkoutSnapshot(
    t: string,
    lock = true,
  ): Promise<{
    shopId: string;
    supplierProductId: string;
    title: string;
    version: number;
    unitPriceVnd: number;
    costVnd: number;
    stockQty: number;
    supplierId?: string;
    supplierOfferId?: string;
    productType?: string;
    purchaseRequirements?: import('@sumistore/contracts').PurchaseRequirements;
  } | null> {
    const canonicalId = /^[0-9a-f-]{36}$/i.test(t) ? t : null;
    if (!canonicalId && !/^p[A-Za-z0-9_-]{18}$/.test(t)) return null;
    // Resolve the opaque token using IDs only. Policy is re-evaluated below on
    // the current row (and under locks for checkout), never from a cached DTO.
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
      : candidates.find((r) => equal(t, token('p', String(r.id), this.options.callbackSecret)));
    if (!candidate) return null;
    const native = candidate.supplier_offer_id
      ? (
          await this.pool.query(
            `SELECT s.*,${titleApproved} AS title_approved,o.id AS offer_id,o.external_product_id,
        o.product_type,o.metadata,o.price_amount AS cost_price_vnd,o.price_currency,
        o.stock_count AS stock_qty,o.stock_status,o.last_synced_at AS synced_at,
        (o.enabled AND sp.status='ENABLED' AND pc.enabled) AS supplier_active
       FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id AND o.store_product_id=s.id
       JOIN suppliers sp ON sp.id=o.supplier_id JOIN canboso_purchase_control pc ON pc.singleton
       WHERE s.id=$1 AND o.supplier_id='canboso'${lock ? ' FOR UPDATE OF s,o' : ''}`,
            [candidate.id],
          )
        ).rows[0]
      : undefined;
    if (native) {
      if (native.price_currency !== 'VND' || !this.can(native, !lock)) return null;
      return {
        shopId: String(native.id),
        supplierProductId: String(native.external_product_id),
        supplierId: 'canboso',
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
    const locked = await this.pool.query(
      `${safeProductSql} WHERE s.id=$1${lock ? ' FOR UPDATE OF s,p' : ''}`,
      [candidate.id],
    );
    const r = locked.rows[0];
    if (!r || !this.can(r, !lock)) return null;
    return {
      shopId: String(r.id),
      supplierProductId: String(r.supplier_product_id),
      title: String(r.display_name),
      version: Number(r.version),
      unitPriceVnd: money(r.sale_price_vnd)!,
      costVnd: money(r.cost_price_vnd, true)!,
      stockQty: Number(r.stock_qty),
    };
  }
  async navigationSession(telegramUserId: string, chatId: string) {
    if (!/^[1-9][0-9]{0,15}$/.test(telegramUserId) || !/^[1-9][0-9]{0,15}$/.test(chatId))
      return null;
    const row = (
      await this.pool.query(
        `SELECT message_id,message_kind,version FROM telegram_navigation_sessions
         WHERE owner_telegram_id=$1 AND chat_id=$2`,
        [telegramUserId, chatId],
      )
    ).rows[0];
    if (!row) return null;
    const messageId = Number(row.message_id);
    const version = Number(row.version);
    if (!Number.isSafeInteger(messageId) || messageId < 1 || !Number.isSafeInteger(version))
      return null;
    return {
      messageId,
      messageKind: String(row.message_kind) as 'TEXT' | 'REPLY_HOME',
      version,
    };
  }
  async saveNavigationSession(
    telegramUserId: string,
    chatId: string,
    messageId: number,
    messageKind: 'TEXT' | 'REPLY_HOME',
  ): Promise<void> {
    if (
      !/^[1-9][0-9]{0,15}$/.test(telegramUserId) ||
      !/^[1-9][0-9]{0,15}$/.test(chatId) ||
      !Number.isSafeInteger(messageId) ||
      messageId < 1
    )
      return;
    await this.pool.query(
      `INSERT INTO telegram_navigation_sessions(chat_id,owner_telegram_id,message_id,message_kind)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(chat_id) DO UPDATE SET owner_telegram_id=excluded.owner_telegram_id,
         message_id=excluded.message_id,message_kind=excluded.message_kind,
         version=telegram_navigation_sessions.version+1,updated_at=now()`,
      [chatId, telegramUserId, messageId, messageKind],
    );
  }
  async clearNavigationSession(
    telegramUserId: string,
    chatId: string,
    messageId?: number,
  ): Promise<void> {
    if (!/^[1-9][0-9]{0,15}$/.test(telegramUserId) || !/^[1-9][0-9]{0,15}$/.test(chatId)) return;
    await this.pool.query(
      `DELETE FROM telegram_navigation_sessions
       WHERE owner_telegram_id=$1 AND chat_id=$2 AND ($3::bigint IS NULL OR message_id=$3)`,
      [telegramUserId, chatId, messageId ?? null],
    );
  }
  async orders(telegramUserId: string, page = 1, pageSize = 10): Promise<CustomerOrder[]> {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 10000 ||
      !Number.isInteger(pageSize) ||
      pageSize < 1 ||
      pageSize > 10
    )
      throw new Error('INVALID_ORDER_PAGE');
    return this.ordersWindow(telegramUserId, (page - 1) * pageSize, pageSize);
  }
  async ordersWindow(
    telegramUserId: string,
    offset: number,
    limit: number,
  ): Promise<CustomerOrder[]> {
    if (
      !Number.isInteger(offset) ||
      offset < 0 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 10
    )
      throw new Error('INVALID_ORDER_PAGE');
    if (!/^[0-9]{1,30}$/.test(telegramUserId)) return [];
    const rows = await this.pool.query(
      `SELECT o.public_code,o.quantity,o.sale_price_snapshot_vnd,o.payment_state,i.status AS intent_status,o.purchase_state,o.fulfillment_state,o.created_at,o.payment_mode,COALESCE(o.product_title_snapshot,CASE WHEN ${titleApproved} THEN s.display_name END) AS display_name FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN store_products s ON s.id=o.store_product_id LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL WHERE c.telegram_user_id=$1 AND (o.owner_telegram_snapshot IS NULL OR o.owner_telegram_snapshot=$1) ORDER BY o.created_at DESC,o.id DESC LIMIT $2 OFFSET $3`,
      [telegramUserId, limit, offset],
    );
    return rows.rows.map((r) => {
      const unit = money(r.sale_price_snapshot_vnd);
      const total = unit === null ? null : BigInt(unit) * BigInt(r.quantity);
      if (total === null || total > BigInt(Number.MAX_SAFE_INTEGER))
        throw new Error('order_amount_out_of_range');
      return {
        publicCode: String(r.public_code),
        productTitle:
          (r.payment_mode === 'TEST' ? '[TEST] ' : '') + String(r.display_name ?? 'Sản phẩm'),
        quantity: Number(r.quantity),
        paymentState: customerOrderPaymentState(String(r.payment_state), r.intent_status),
        purchaseState: String(r.purchase_state),
        fulfillmentState: String(r.fulfillment_state),
        amountVnd: Number(total),
        state: customerOrderState(
          r as {
            payment_state: string;
            purchase_state: string;
            fulfillment_state: string;
            intent_status?: string;
          },
        ),
        createdAt: iso(r.created_at),
      };
    });
  }
  async orderResolution(telegramUserId: string, publicCode: string) {
    if (!/^SS[A-Z0-9]{1,32}$/.test(publicCode) || !/^[0-9]{1,16}$/.test(telegramUserId))
      throw new Error('ORDER_NOT_FOUND');
    const r = (
      await this.pool.query(
        `SELECT o.public_code,o.product_title_snapshot,o.total_snapshot_vnd,o.canceled_at,o.payment_expires_at,o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,${customerCancellationColumns},p17_resolution_state(o.payment_state,o.purchase_state,o.fulfillment_state,o.refund_state,r.status) AS order_resolution_state,r.status refund_status,pay.amount_vnd AS captured_amount_vnd
      FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN refund_requests r ON r.order_id=o.id
      LEFT JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL LEFT JOIN payments p ON p.id=i.payment_id
      LEFT JOIN LATERAL (${verifiedCapturedPaymentSql}) pay ON true
      WHERE o.public_code=$1 AND c.telegram_user_id=$2 AND o.owner_telegram_snapshot=$2`,
        [publicCode, telegramUserId],
      )
    ).rows[0];
    if (!r) throw new Error('ORDER_NOT_FOUND');
    return {
      publicCode: String(r.public_code),
      title: String(r.product_title_snapshot ?? 'Sản phẩm'),
      amountVnd: Number(r.total_snapshot_vnd ?? 0),
      canCancel: canCustomerCancelOrder(r),
      canceledAt: r.canceled_at ? iso(r.canceled_at) : null,
      paymentState: customerOrderPaymentState(String(r.payment_state), r.intent_status),
      purchaseState: String(r.purchase_state),
      fulfillmentState: String(r.fulfillment_state),
      resolutionState: String(r.order_resolution_state),
      refundStatus: r.refund_status ? String(r.refund_status) : null,
      refundConsiderationAmountVnd:
        r.captured_amount_vnd == null ? null : Number(r.captured_amount_vnd),
      canRequestRefund:
        r.payment_state === 'PAID' &&
        r.fulfillment_state !== 'DELIVERED' &&
        r.refund_state === 'NONE' &&
        !r.refund_status &&
        r.captured_amount_vnd != null,
    };
  }
  async requestRefund(telegramUserId: string, publicCode: string) {
    if (!('connect' in this.pool)) throw new Error('REFUND_UNAVAILABLE');
    return requestOrderRefund(this.pool as Pool, telegramUserId, publicCode);
  }
}
export function createPreview(product: CustomerProduct, quantity: number): CustomerPreview | null {
  if (
    !product.canPreview ||
    product.priceVnd === null ||
    !Number.isSafeInteger(product.priceVnd) ||
    product.priceVnd < 1 ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > product.quantityMax
  )
    return null;
  const total = BigInt(product.priceVnd) * BigInt(quantity);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return {
    productId: product.id,
    title: product.title,
    quantity,
    unitPriceVnd: product.priceVnd,
    totalVnd: Number(total),
    paymentEnabled: false,
  };
}
export function updateHash(update: unknown): string {
  return createHash('sha256').update(JSON.stringify(update)).digest('hex');
}
