import { SupplierHttpError, type ProductQuery, type SumistoreClient } from './index.js';
import { SupplierError, supplierErrorCode } from './core/supplier.errors.js';
import { LiveCatalogSource } from './schema.js';
import { LivePartnerPurchaseProvider } from './purchase.js';
import {
  SUPPLIER_CONTRACT_VERSION,
  type RegisteredSupplierAdapter,
  type SupplierCapabilities,
} from './core/supplier.types.js';

export const SUMISTORE_CAPABILITIES: SupplierCapabilities = {
  pagination: true,
  stockSemantics: 'quantity',
  productTypes: ['account', 'key', 'text', 'url', 'file', 'zip'],
  fulfillment: 'immediate',
  orderLookup: 'unknown',
  idempotency: 'unverified',
  currency: 'VND',
  operationalCurrency: 'VND',
  idempotencyGuarantee: 'UNVERIFIED',
  retryAfter: true,
  purchasePolicy: {
    purchaseEnabled: true,
    purchaseRetry: 'NEVER',
    requiresReconciliation: true,
    requiresApproval: false,
    supportsDurableIdempotencyKey: false,
    vendorIdempotency: 'UNVERIFIED',
  },
};

/** Canonical adapter that wraps the existing SumiStore client and parser. */
export class SumistoreSupplierAdapter implements RegisteredSupplierAdapter {
  readonly contractVersion = SUPPLIER_CONTRACT_VERSION;
  readonly id = 'sumistore' as const;
  readonly status = 'enabled' as const;
  readonly capabilities = SUMISTORE_CAPABILITIES;
  private readonly catalog: LiveCatalogSource;
  private readonly client: SumistoreClient;
  readonly purchaseProvider: LivePartnerPurchaseProvider;

  constructor(client: SumistoreClient) {
    this.client = client;
    this.catalog = new LiveCatalogSource(client);
    this.purchaseProvider = new LivePartnerPurchaseProvider({ apiKey: '', client });
  }

  getProducts(query: ProductQuery = {}, signal?: AbortSignal) {
    return this.read(() => this.catalog.products(query, signal));
  }
  getProduct(id: string, signal?: AbortSignal) {
    return this.read(() => this.catalog.product(id, signal));
  }
  getCategories(signal?: AbortSignal) {
    return this.read(() => this.catalog.categories(signal));
  }
  getBalance(signal?: AbortSignal) {
    return this.read(() => this.catalog.balance(signal));
  }
  async getOrderHistory() {
    const value = await this.read(() => this.client.orders());
    if (Array.isArray(value)) return value;
    if (
      typeof value === 'object' &&
      value !== null &&
      Array.isArray((value as { data?: unknown }).data)
    )
      return (value as { data: unknown[] }).data;
    throw new SupplierError(this.id, 'unsupported', 'sumistore_order_history_schema_unverified');
  }
  private async read<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const legacy = error instanceof SupplierHttpError ? error.code : 'unavailable';
      const status = error instanceof SupplierHttpError ? error.status : 0;
      // Only bounded codes produced by our transport are retained; never body/message/header.
      throw new SupplierError(
        this.id,
        supplierErrorCode(status, legacy.toUpperCase()),
        undefined,
        error instanceof SupplierHttpError ? error.retryAfterMs : 0,
        legacy,
      );
    }
  }
}
