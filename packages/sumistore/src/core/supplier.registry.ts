import {
  SUPPLIER_CONTRACT_VERSION,
  type RegisteredSupplierAdapter,
  type SupplierId,
} from './supplier.types.js';
import type { CatalogSource, PartnerPurchaseProvider } from './supplier.contracts.js';
import { SupplierError } from './supplier.errors.js';

/** Explicit registry: unknown/disabled suppliers fail closed and never fallback. */
export class SupplierRegistry {
  private readonly adapters = new Map<SupplierId, RegisteredSupplierAdapter>();

  register(adapter: RegisteredSupplierAdapter): this {
    if (
      !/^[a-z][a-z0-9_-]{1,63}$/.test(adapter.id) ||
      adapter.contractVersion !== SUPPLIER_CONTRACT_VERSION
    )
      throw new Error('SUPPLIER_CONTRACT_INVALID');
    if (this.adapters.has(adapter.id)) throw new Error(`SUPPLIER_ALREADY_REGISTERED:${adapter.id}`);
    this.adapters.set(adapter.id, adapter);
    return this;
  }

  require(id: SupplierId): RegisteredSupplierAdapter {
    const adapter = this.adapters.get(id);
    if (!adapter) throw new SupplierError(id, 'unsupported', `supplier_${id}_not_registered`);
    if (adapter.status !== 'enabled')
      throw new SupplierError(id, 'unavailable', `supplier_${id}_disabled`);
    return adapter;
  }

  ids(): SupplierId[] {
    return [...this.adapters.keys()];
  }

  enabledIds(): SupplierId[] {
    return [...this.adapters.values()]
      .filter((adapter) => adapter.status === 'enabled')
      .map((adapter) => adapter.id);
  }

  /** Resolve the declared operational contract without exposing an adapter implementation. */
  capabilities(id: SupplierId) {
    return this.require(id).capabilities;
  }

  catalog(id: SupplierId): CatalogSource {
    this.require(id);
    return {
      products: (query, signal) => this.require(id).getProducts(query, signal),
      product: (productId, signal) => {
        const adapter = this.require(id);
        if (!adapter.getProduct)
          throw new SupplierError(id, 'unsupported', `${id}_getProduct_not_supported`);
        return adapter.getProduct(productId, signal);
      },
      categories: (signal) => {
        const adapter = this.require(id);
        if (!adapter.getCategories)
          throw new SupplierError(id, 'unsupported', `${id}_getCategories_not_supported`);
        return adapter.getCategories(signal);
      },
      balance: (signal) => this.require(id).getBalance(signal),
    };
  }

  purchaseProvider(id: SupplierId): PartnerPurchaseProvider {
    const provider = this.require(id).purchaseProvider;
    if (!provider) throw new SupplierError(id, 'unsupported', `${id}_purchase_not_supported`);
    return provider;
  }

  async orderHistory(id: SupplierId): Promise<readonly unknown[]> {
    const adapter = this.require(id);
    if (!adapter.getOrderHistory)
      throw new SupplierError(id, 'unsupported', `${id}_order_history_not_supported`);
    return adapter.getOrderHistory();
  }
  offers(id: SupplierId, signal?: AbortSignal) {
    const adapter = this.require(id);
    if (!adapter.getOffers) throw new SupplierError(id, 'unsupported');
    return adapter.getOffers(signal);
  }
  wallet(id: SupplierId, signal?: AbortSignal) {
    const adapter = this.require(id);
    if (!adapter.getWallet) throw new SupplierError(id, 'unsupported');
    return adapter.getWallet(signal);
  }
  supplierOrders(id: SupplierId, orderCode?: string, signal?: AbortSignal) {
    const adapter = this.require(id);
    if (!adapter.getSupplierOrders) throw new SupplierError(id, 'unsupported');
    return adapter.getSupplierOrders(orderCode, signal);
  }
}
