import type { RegisteredSupplierAdapter } from '../core/supplier.types.js';
import { SUPPLIER_CONTRACT_VERSION } from '../core/supplier.types.js';
import type {
  CatalogProduct,
  ProductQuery,
  SupplierOfferSnapshot,
  SupplierOrderMetadata,
} from '../core/supplier.contracts.js';
import { VuaviaClient, VuaviaError, type VuaviaClientOptions } from './vuavia.client.js';
import type { VuaviaProduct } from './vuavia.schema.js';
import { VuaviaPurchaseProvider } from './vuavia.purchase.js';

export class VuaviaSupplierAdapter implements RegisteredSupplierAdapter {
  readonly contractVersion = SUPPLIER_CONTRACT_VERSION;
  readonly id = 'vuavia';
  readonly capabilities = {
    pagination: true,
    stockSemantics: 'quantity' as const,
    productTypes: ['AUTO', 'MANUAL'],
    fulfillment: 'mixed' as const,
    orderLookup: 'supported' as const,
    idempotency: 'unverified' as const,
    currency: 'VND',
    operationalCurrency: 'VND' as const,
    idempotencyGuarantee: 'UNVERIFIED' as const,
    retryAfter: false,
    purchasePolicy: {
      purchaseEnabled: true,
      purchaseRetry: 'NEVER',
      requiresReconciliation: true,
      requiresApproval: true,
      supportsDurableIdempotencyKey: false,
      vendorIdempotency: 'UNVERIFIED' as const,
      purchaseDisabledReason: 'VUAVIA_PURCHASE_DISABLED',
    },
  } as const;
  readonly purchaseProvider: VuaviaPurchaseProvider;
  get status() {
    return this.client.configured ? ('enabled' as const) : ('disabled' as const);
  }
  constructor(
    readonly client: VuaviaClient,
    purchaseOptions?: ConstructorParameters<typeof VuaviaPurchaseProvider>[1],
  ) {
    this.purchaseProvider = new VuaviaPurchaseProvider(client, purchaseOptions);
  }
  private product(product: VuaviaProduct): CatalogProduct {
    return {
      externalId: String(product.id),
      title: product.name,
      description: null,
      categoryId: product.categoryId == null ? null : String(product.categoryId),
      categoryName: product.categoryName ?? null,
      costVnd: Number.isSafeInteger(product.price) ? product.price : null,
      stockCount: product.stockCount,
      stockStatus: product.stockCount ? 'IN_STOCK' : 'OUT_OF_STOCK',
      active: product.deliveryType === 'AUTO' || product.deliveryType === 'MANUAL',
    };
  }
  async getProducts(query: ProductQuery = {}, signal?: AbortSignal) {
    const page = await this.client.listProducts(
      {
        page: (query.page ?? 1) - 1,
        size: query.limit ?? 20,
        ...(query.search ? { q: query.search } : {}),
        ...(query.categoryId ? { categoryId: Number(query.categoryId) } : {}),
      },
      signal,
    );
    return {
      products: page.content.map((product) => this.product(product)),
      page: page.number + 1,
      limit: page.size ?? query.limit ?? 20,
      total: page.totalElements,
    };
  }
  async getOffers(signal?: AbortSignal): Promise<readonly SupplierOfferSnapshot[]> {
    const products: VuaviaProduct[] = [];
    const seen = new Set<number>();
    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(120000)])
      : AbortSignal.timeout(120000);
    let expectedTotal: number | undefined;
    for (let page = 0; page < 100; page++) {
      const result = await this.client.listProducts({ page, size: 100 }, deadline);
      if (
        result.number !== page ||
        result.totalPages > 100 ||
        (expectedTotal !== undefined && expectedTotal !== result.totalElements)
      )
        throw new VuaviaError('PAGINATION_INVALID');
      expectedTotal = result.totalElements;
      for (const product of result.content) {
        if (seen.has(product.id)) throw new VuaviaError('PAGINATION_INVALID');
        seen.add(product.id);
        products.push(product);
      }
      if (page + 1 >= result.totalPages) {
        if (products.length !== expectedTotal) throw new VuaviaError('PAGINATION_INVALID');
        return products.map((product) => ({
          supplierId: this.id,
          externalId: String(product.id),
          title: product.name,
          description: null,
          productType: 'opaque',
          price: { amount: String(product.price), currency: 'VND' },
          stockCount: product.stockCount,
          stockStatus: product.stockCount ? 'IN_STOCK' : 'OUT_OF_STOCK',
          metadata: {
            deliveryType: product.deliveryType,
            categoryId: product.categoryId ?? null,
            categoryName: product.categoryName ?? null,
          },
        }));
      }
      if (!result.content.length) throw new VuaviaError('PAGINATION_INVALID');
    }
    throw new VuaviaError('PAGINATION_INVALID');
  }
  async getBalance(signal?: AbortSignal): Promise<number> {
    const balance = await this.getWallet(signal);
    if (balance.money.currency !== 'VND' || balance.money.amount.includes('.'))
      throw new VuaviaError('INVALID_SCHEMA');
    const value = Number(balance.money.amount);
    if (!Number.isSafeInteger(value) || value < 0) throw new VuaviaError('INVALID_SCHEMA');
    return value;
  }
  async getWallet(signal?: AbortSignal) {
    const data = await this.client.getWalletBalance(signal);
    return {
      supplierId: this.id,
      // Wallet denomination confirmed as VND by the project owner.
      // Purchase approval remains an independent database gate.
      money: { amount: String(data.balance), currency: 'VND' },
      updatedAt: null,
    };
  }
  async getSupplierOrders(
    _code?: string,
    signal?: AbortSignal,
  ): Promise<readonly SupplierOrderMetadata[]> {
    const data = await this.client.listOrders({}, signal);
    return data.content.map((order) => ({
      supplierId: this.id,
      supplierOrderId: String(order.id),
      productName: order.productName ?? null,
      status:
        order.status === 'DELIVERED'
          ? 'completed'
          : order.status === 'PENDING_DELIVERY'
            ? 'processing'
            : 'unknown',
      quantity: order.quantity,
      amountVnd: null,
      amountUsd: null,
      createdAt: order.createdAt,
      paidAt: null,
      deliveredAt: null,
    }));
  }
}
export function createVuaviaSupplierAdapter(
  options: VuaviaClientOptions & {
    purchaseEnabled?: boolean;
    authorizePurchase?: () => Promise<boolean>;
  } = {},
) {
  return new VuaviaSupplierAdapter(new VuaviaClient(options), {
    enabled: options.purchaseEnabled === true,
    ...(options.authorizePurchase ? { authorize: options.authorizePurchase } : {}),
    ...(options.apiKey ? { secret: options.apiKey } : {}),
  });
}
