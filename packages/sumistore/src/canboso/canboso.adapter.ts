import { SupplierError } from '../core/supplier.errors.js';
import type {
  CatalogPage,
  CatalogProduct,
  ProductQuery,
  SupplierOfferSnapshot,
  SupplierWallet,
  SupplierOrderMetadata,
} from '../core/supplier.contracts.js';
import {
  SUPPLIER_CONTRACT_VERSION,
  type RegisteredSupplierAdapter,
} from '../core/supplier.types.js';
import { CanbosoReadClient } from './canboso.client.js';
import { CanbosoError } from './canboso.errors.js';
import { CanbosoPurchaseProvider } from './canboso.purchase.js';

export const CANBOSO_CAPABILITIES = {
  pagination: false,
  stockSemantics: 'quantity' as const,
  productTypes: ['account', 'slot', 'upgrade_account'],
  fulfillment: 'mixed' as const,
  orderLookup: 'supported' as const,
  idempotency: 'unverified' as const,
  currency: 'multi',
  operationalCurrency: 'VND' as const,
  idempotencyGuarantee: 'UNVERIFIED' as const,
  retryAfter: true,
  purchasePolicy: {
    purchaseEnabled: true,
    purchaseRetry: 'NEVER',
    requiresReconciliation: true,
    requiresApproval: false,
    supportsDurableIdempotencyKey: true,
    vendorIdempotency: 'UNVERIFIED' as const,
  },
} as const;

export class CanbosoSupplierAdapter implements RegisteredSupplierAdapter {
  readonly contractVersion = SUPPLIER_CONTRACT_VERSION;
  readonly id = 'canboso' as const;
  get status() {
    return this.client.configured || this.purchaseProvider
      ? ('enabled' as const)
      : ('disabled' as const);
  }
  readonly capabilities = CANBOSO_CAPABILITIES;
  readonly purchaseProvider?: CanbosoPurchaseProvider;
  constructor(
    readonly client: CanbosoReadClient,
    purchaseEnabled = false,
  ) {
    if (purchaseEnabled && client.purchaseConfigured)
      this.purchaseProvider = new CanbosoPurchaseProvider({
        buyerKey: client.buyerKey,
        enabled: true,
        timeoutMs: client.requestTimeoutMs,
        maxBodyBytes: client.requestMaxBodyBytes,
        run: (call, signal) => client.runQuota(call, signal),
        penalize: (milliseconds) => client.penalizeQuota(milliseconds),
        ...(client.fetchImpl ? { fetchImpl: client.fetchImpl } : {}),
      });
  }
  private mapProduct(product: SupplierOfferSnapshot): CatalogProduct {
    const v =
      product.price.currency === 'VND' && !product.price.amount.includes('.')
        ? Number(product.price.amount)
        : null;
    const categoryId =
      typeof product.metadata.categoryId === 'string' ? product.metadata.categoryId : null;
    const categoryName =
      typeof product.metadata.categoryName === 'string' ? product.metadata.categoryName : null;
    return {
      externalId: product.externalId,
      title: product.title,
      description: product.description,
      categoryId,
      categoryName,
      costVnd: Number.isSafeInteger(v) ? v : null,
      stockCount: product.stockCount,
      stockStatus: product.stockStatus,
      active: true,
    };
  }
  async getProducts(query: ProductQuery = {}, signal?: AbortSignal): Promise<CatalogPage> {
    if (query.page !== undefined && query.page !== 1)
      throw new CanbosoError('NOT_SUPPORTED', 'canboso_products_pagination_not_supported');
    const rows = await this.getOffers(signal),
      search = query.search?.toLowerCase();
    const filtered = rows.filter(
      (x) =>
        (!search || `${x.externalId} ${x.title}`.toLowerCase().includes(search)) &&
        (!query.inStockOnly || x.stockStatus === 'IN_STOCK'),
    );
    const requested = query.limit ?? Math.max(1, filtered.length),
      limit = Math.min(requested, 100);
    return {
      products: filtered.slice(0, limit).map((x) => this.mapProduct(x)),
      page: 1,
      limit,
      total: filtered.length,
    };
  }
  async getProduct(id: string, signal?: AbortSignal): Promise<CatalogProduct> {
    const row = (await this.getOffers(signal)).find((x) => x.externalId === id);
    if (!row) throw new SupplierError(this.id, 'invalid_input', 'canboso_product_not_found');
    return this.mapProduct(row);
  }
  async getCategories(): Promise<never> {
    throw new SupplierError(this.id, 'unsupported', 'canboso_categories_not_supported');
  }
  async getBalance(signal?: AbortSignal): Promise<number> {
    const balance = await this.getWallet(signal);
    if (balance.money.currency !== 'VND' || balance.money.amount.includes('.'))
      throw new CanbosoError('NOT_SUPPORTED', 'canboso_non_vnd_balance_not_legacy_safe');
    const value = Number(balance.money.amount);
    if (!Number.isSafeInteger(value)) throw new CanbosoError('INVALID_RESPONSE');
    return value;
  }
  async getOffers(signal?: AbortSignal): Promise<readonly SupplierOfferSnapshot[]> {
    return this.client.products(signal);
  }
  async getWallet(signal?: AbortSignal): Promise<SupplierWallet> {
    return this.client.balance(signal);
  }
  async getSupplierOrders(
    orderCode?: string,
    signal?: AbortSignal,
  ): Promise<readonly SupplierOrderMetadata[]> {
    return this.client.orders(orderCode, signal);
  }
}

export function createCanbosoSupplierAdapter(
  options: ConstructorParameters<typeof CanbosoReadClient>[0] & { purchaseEnabled?: boolean } = {},
): CanbosoSupplierAdapter {
  const { purchaseEnabled, ...clientOptions } = options;
  return new CanbosoSupplierAdapter(new CanbosoReadClient(clientOptions), purchaseEnabled === true);
}
