import type { RegisteredSupplierAdapter } from '../core/supplier.types.js';
import { SUPPLIER_CONTRACT_VERSION } from '../core/supplier.types.js';
import type {
  CatalogProduct,
  ProductQuery,
  SupplierOfferSnapshot,
  SupplierOrderMetadata,
  SupplierWallet,
} from '../core/supplier.contracts.js';
import { SupplierError } from '../core/supplier.errors.js';
import { LehaiClient, LehaiError } from './lehai.client.js';
import { stripTgEmojiMarkup, type LehaiBuyerProduct } from './lehai.schema.js';
import { classifyLehaiCategory } from './lehai.category.js';
import { LehaiPurchaseProvider } from './lehai.purchase.js';

function mapProductTypeAndRequirements(product: LehaiBuyerProduct) {
  const unsupportedReason =
    product.requiresSlotMonths || product.slotDurations.length > 0
      ? 'SLOT_MONTHS_UNVERIFIED'
      : undefined;

  if (product.purchaseType === 'chatgpt_business') {
    return {
      productType: 'upgrade_account' as const,
      purchaseRequirements: {
        customerAccounts: true,
        customerAccountEmailFormat: true,
        ...(product.quantityFixed ? { quantityFixed: product.quantityFixed } : {}),
      },
      unsupportedReason,
    };
  }

  if (product.requiresCustomerEmail) {
    return {
      productType: 'slot' as const,
      purchaseRequirements: {
        customerEmail: true,
        quantityFixed: product.quantityFixed ?? 1,
      },
      unsupportedReason,
    };
  }

  return {
    productType: 'account' as const,
    purchaseRequirements: {
      ...(product.quantityFixed ? { quantityFixed: product.quantityFixed } : {}),
    },
    unsupportedReason,
  };
}

export class LehaiSupplierAdapter implements RegisteredSupplierAdapter {
  readonly contractVersion = SUPPLIER_CONTRACT_VERSION;
  readonly id = 'lehai' as const;
  readonly capabilities = {
    pagination: false,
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
  readonly purchaseProvider: LehaiPurchaseProvider;

  get status() {
    return this.client.configured ? ('enabled' as const) : ('disabled' as const);
  }

  constructor(
    readonly client: LehaiClient,
    purchaseOptions?: ConstructorParameters<typeof LehaiPurchaseProvider>[1],
  ) {
    this.purchaseProvider = new LehaiPurchaseProvider(client, purchaseOptions);
  }

  private mapOffer(product: LehaiBuyerProduct): SupplierOfferSnapshot {
    const { productType, purchaseRequirements, unsupportedReason } =
      mapProductTypeAndRequirements(product);
    const title = stripTgEmojiMarkup(product.product_name) || product._id;
    const description = stripTgEmojiMarkup(product.description) || null;
    const available = product.stats.available;
    const category = classifyLehaiCategory(product);

    return {
      supplierId: this.id,
      externalId: product._id,
      title,
      description,
      productType,
      price: {
        amount: String(product.walletPricing),
        currency: product.walletCurrency,
      },
      stockCount: available,
      stockStatus: available > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      metadata: {
        categoryId: category.id,
        categoryName: category.name,
        lehaiPurchaseType: product.purchaseType,
        purchaseEndpoint: product.purchaseEndpoint,
        asynchronousDelivery: product.asynchronousDelivery,
        isSlotProduct: product.isSlotProduct,
        requiresSlotMonths: product.requiresSlotMonths,
        purchaseRequirements,
        ...(unsupportedReason ? { unsupportedReason } : {}),
        ...(product.usdPricing != null ? { usdPricing: product.usdPricing } : {}),
        ...(product.promotions.length ? { promotions: product.promotions } : {}),
      },
    };
  }

  private mapCatalogProduct(offer: SupplierOfferSnapshot): CatalogProduct {
    const numericCost =
      offer.price.currency === 'VND' && /^\d+$/.test(offer.price.amount)
        ? Number(offer.price.amount)
        : null;
    const categoryId =
      typeof offer.metadata.categoryId === 'string' ? offer.metadata.categoryId : null;
    const categoryName =
      typeof offer.metadata.categoryName === 'string' ? offer.metadata.categoryName : null;
    return {
      externalId: offer.externalId,
      title: offer.title,
      description: offer.description,
      categoryId,
      categoryName,
      costVnd: numericCost !== null && Number.isSafeInteger(numericCost) ? numericCost : null,
      stockCount: offer.stockCount,
      stockStatus: offer.stockStatus,
      active:
        offer.price.currency === 'VND' &&
        numericCost !== null &&
        numericCost > 0 &&
        !offer.metadata.unsupportedReason,
    };
  }

  async getProducts(query: ProductQuery = {}, signal?: AbortSignal) {
    if (query.page !== undefined && query.page !== 1)
      throw new LehaiError('INVALID_INPUT');
    const offers = await this.getOffers(signal);
    const search = query.search?.trim().toLowerCase();
    const filtered = offers.filter(
      (offer) =>
        (!search || `${offer.externalId} ${offer.title}`.toLowerCase().includes(search)) &&
        (!query.inStockOnly || offer.stockStatus === 'IN_STOCK'),
    );
    const limit = Math.min(query.limit ?? Math.max(1, filtered.length), 200);
    return {
      products: filtered.slice(0, limit).map((offer) => this.mapCatalogProduct(offer)),
      page: 1,
      limit,
      total: filtered.length,
    };
  }

  async getProduct(productId: string, signal?: AbortSignal): Promise<CatalogProduct> {
    const offer = (await this.getOffers(signal)).find((item) => item.externalId === productId);
    if (!offer) throw new SupplierError(this.id, 'invalid_input', 'lehai_product_not_found');
    return this.mapCatalogProduct(offer);
  }

  async getOffers(signal?: AbortSignal): Promise<readonly SupplierOfferSnapshot[]> {
    const res = await this.client.listProducts(signal);
    const seen = new Set<string>();
    const offers: SupplierOfferSnapshot[] = [];
    for (const product of res.products) {
      if (seen.has(product._id)) throw new LehaiError('INVALID_SCHEMA');
      seen.add(product._id);
      offers.push(this.mapOffer(product));
    }
    return offers;
  }

  async getBalance(signal?: AbortSignal): Promise<number> {
    const res = await this.client.getBalance(signal);
    if (
      res.walletCurrency !== 'VND' ||
      !Number.isSafeInteger(res.balance) ||
      res.walletStatus.toLowerCase() === 'frozen'
    )
      throw new LehaiError('INVALID_SCHEMA');
    return res.balance;
  }

  async getWallet(signal?: AbortSignal): Promise<SupplierWallet> {
    const res = await this.client.getBalance(signal);
    return {
      supplierId: this.id,
      money: { amount: String(res.balance), currency: res.walletCurrency },
      balanceVnd: res.walletCurrency === 'VND' ? String(res.balance) : null,
      updatedAt: res.updatedAt,
    };
  }

  async getSupplierOrders(): Promise<readonly SupplierOrderMetadata[]> {
    return [];
  }
}

export function createLehaiSupplierAdapter(options: {
  apiKey?: string | undefined;
  purchaseEnabled?: boolean;
  authorizePurchase?: () => Promise<boolean>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
}) {
  const client = new LehaiClient({
    apiKey: options.apiKey,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.maxRetries === undefined ? {} : { maxRetries: options.maxRetries }),
  });
  return new LehaiSupplierAdapter(client, {
    enabled: options.purchaseEnabled === true && client.configured,
    ...(options.authorizePurchase ? { authorize: options.authorizePurchase } : {}),
    ...(options.apiKey ? { secret: options.apiKey } : {}),
  });
}
