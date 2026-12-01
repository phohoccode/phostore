import { createHash } from 'node:crypto';
import type { RegisteredSupplierAdapter } from '../core/supplier.types.js';
import { SUPPLIER_CONTRACT_VERSION } from '../core/supplier.types.js';
import type {
  CatalogProduct,
  ProductQuery,
  SupplierOfferSnapshot,
  SupplierOrderMetadata,
} from '../core/supplier.contracts.js';
import { NghienaiClient, NghienaiError } from './nghienai.client.js';
import type { NghienaiProduct } from './nghienai.schema.js';
import { NghienaiPurchaseProvider } from './nghienai.purchase.js';

export function nghienaiCategoryId(categoryName: string): string {
  const trimmed = categoryName.trim();
  const ascii = trimmed
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (ascii && ascii.length <= 64) return ascii;
  return `cat_${createHash('sha256').update(trimmed).digest('hex').slice(0, 16)}`;
}

function mapProductTypeAndRequirements(product: NghienaiProduct) {
  const fixedQty =
    product.quantity_fixed ??
    (product.min_quantity &&
    product.max_quantity &&
    product.min_quantity === product.max_quantity
      ? product.min_quantity
      : undefined);

  if (product.input_mode === 'email') {
    return {
      productType: 'slot' as const,
      purchaseRequirements: {
        customerEmail: true,
        quantityFixed: fixedQty ?? 1,
      },
    };
  }
  if (product.input_mode === 'username') {
    return {
      productType: 'upgrade_account' as const,
      purchaseRequirements: {
        customerAccounts: true,
        quantityFixed: fixedQty ?? 1,
      },
    };
  }
  return {
    productType: 'account' as const,
    purchaseRequirements: {
      ...(fixedQty ? { quantityFixed: fixedQty } : {}),
    },
  };
}

export class NghienaiSupplierAdapter implements RegisteredSupplierAdapter {
  readonly contractVersion = SUPPLIER_CONTRACT_VERSION;
  readonly id = 'nghienai' as const;
  readonly capabilities = {
    pagination: true,
    stockSemantics: 'quantity' as const,
    productTypes: ['account', 'slot', 'upgrade_account'],
    fulfillment: 'mixed' as const,
    orderLookup: 'supported' as const,
    idempotency: 'verified' as const,
    currency: 'VND',
    operationalCurrency: 'VND' as const,
    idempotencyGuarantee: 'VERIFIED' as const,
    retryAfter: true,
    purchasePolicy: {
      purchaseEnabled: true,
      purchaseRetry: 'NEVER',
      requiresReconciliation: true,
      requiresApproval: false,
      supportsDurableIdempotencyKey: true,
      vendorIdempotency: 'VERIFIED' as const,
    },
  } as const;
  readonly purchaseProvider: NghienaiPurchaseProvider;

  get status() {
    return this.client.configured ? ('enabled' as const) : ('disabled' as const);
  }

  constructor(
    readonly client: NghienaiClient,
    purchaseOptions?: ConstructorParameters<typeof NghienaiPurchaseProvider>[1],
  ) {
    this.purchaseProvider = new NghienaiPurchaseProvider(client, purchaseOptions);
  }

  private mapCatalogProduct(product: NghienaiProduct): CatalogProduct {
    const categoryId = nghienaiCategoryId(product.category);
    return {
      externalId: String(product.id),
      title: product.name,
      description: product.description ?? null,
      categoryId,
      categoryName: product.category.trim(),
      costVnd: product.currency === 'VND' && Number.isSafeInteger(product.price) ? product.price : null,
      stockCount: product.stock,
      stockStatus: product.in_stock && product.stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      active: product.input_mode !== 'otp_rental' && product.currency === 'VND',
    };
  }

  async getProducts(query: ProductQuery = {}, signal?: AbortSignal) {
    const res = await this.client.listProducts(
      {
        page: query.page ?? 1,
        per_page: Math.min(query.limit ?? 20, 200),
        ...(query.search ? { q: query.search } : {}),
        ...(query.inStockOnly ? { in_stock: '1' } : {}),
      },
      signal,
    );
    const products = res.data
      .filter((product) => product.input_mode !== 'otp_rental')
      .map((product) => this.mapCatalogProduct(product));
    return {
      products,
      page: res.meta.page,
      limit: res.meta.per_page,
      total: res.meta.total,
    };
  }

  async getOffers(signal?: AbortSignal): Promise<readonly SupplierOfferSnapshot[]> {
    const products: NghienaiProduct[] = [];
    const seen = new Set<number>();
    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(120000)])
      : AbortSignal.timeout(120000);
    let expectedTotal: number | undefined;
    for (let page = 1; page <= 100; page++) {
      const result = await this.client.listProducts({ page, per_page: 100 }, deadline);
      if (
        result.meta.page !== page ||
        result.meta.total_pages > 100 ||
        (expectedTotal !== undefined && expectedTotal !== result.meta.total)
      )
        throw new NghienaiError('PAGINATION_INVALID');
      expectedTotal = result.meta.total;
      for (const product of result.data) {
        if (seen.has(product.id)) throw new NghienaiError('PAGINATION_INVALID');
        seen.add(product.id);
        products.push(product);
      }
      if (page >= result.meta.total_pages || result.meta.total_pages === 0) {
        if (products.length !== expectedTotal) throw new NghienaiError('PAGINATION_INVALID');
        // Phase 1 excludes otp_rental (requires interactive OTP swap/cancel UI).
        return products
          .filter((product) => product.input_mode !== 'otp_rental')
          .map((product) => {
            const { productType, purchaseRequirements } = mapProductTypeAndRequirements(product);
            const categoryName = product.category.trim();
            return {
              supplierId: this.id,
              externalId: String(product.id),
              title: product.name,
              description: product.description ?? null,
              productType,
              price: { amount: String(product.price), currency: product.currency },
              stockCount: product.stock,
              stockStatus: product.in_stock && product.stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
              metadata: {
                inputMode: product.input_mode,
                categoryId: nghienaiCategoryId(categoryName),
                categoryName,
                purchaseRequirements,
                ...(product.min_quantity ? { minQuantity: product.min_quantity } : {}),
                ...(product.max_quantity ? { maxQuantity: product.max_quantity } : {}),
                ...(product.user_guide ? { userGuide: product.user_guide } : {}),
                ...(product.warranty ? { warranty: product.warranty } : {}),
              },
            };
          });
      }
      if (!result.data.length) throw new NghienaiError('PAGINATION_INVALID');
    }
    throw new NghienaiError('PAGINATION_INVALID');
  }

  async getBalance(signal?: AbortSignal): Promise<number> {
    const me = await this.client.getMe(signal);
    if (me.currency !== 'VND' || !Number.isSafeInteger(me.balance))
      throw new NghienaiError('INVALID_SCHEMA');
    return me.balance;
  }

  async getWallet(signal?: AbortSignal) {
    const me = await this.client.getMe(signal);
    return {
      supplierId: this.id,
      money: { amount: String(me.balance), currency: me.currency },
      updatedAt: null,
    };
  }

  async getSupplierOrders(
    _code?: string,
    signal?: AbortSignal,
  ): Promise<readonly SupplierOrderMetadata[]> {
    const res = await this.client.listOrders({}, signal);
    return res.data.map((order) => ({
      supplierId: this.id,
      supplierOrderId: order.order_code,
      productName: order.product_name ?? null,
      status:
        order.status === 'delivered'
          ? 'completed'
          : order.status === 'processing'
            ? 'processing'
            : order.status === 'failed' || order.status === 'refunded'
              ? 'failed'
              : 'unknown',
      quantity: order.quantity,
      amountVnd: order.currency === 'VND' ? String(order.total_price) : null,
      amountUsd: null,
      createdAt: order.created_at,
      paidAt: order.created_at,
      deliveredAt: order.completed_at ?? null,
    }));
  }
}

export function createNghienaiSupplierAdapter(options: {
  apiKey?: string | undefined;
  purchaseEnabled?: boolean;
  authorizePurchase?: () => Promise<boolean>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
}) {
  const client = new NghienaiClient({
    apiKey: options.apiKey,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.maxRetries === undefined ? {} : { maxRetries: options.maxRetries }),
  });
  return new NghienaiSupplierAdapter(client, {
    enabled: options.purchaseEnabled === true && client.configured,
    ...(options.authorizePurchase ? { authorize: options.authorizePurchase } : {}),
    ...(options.apiKey ? { secret: options.apiKey } : {}),
  });
}
