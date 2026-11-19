import type {
  CatalogPage,
  CatalogProduct,
  CatalogCategory,
  ProductQuery,
  PartnerPurchaseProvider,
  SupplierOfferSnapshot,
  SupplierWallet,
  SupplierOrderMetadata,
} from './supplier.contracts.js';

export type SupplierId = 'sumistore' | 'canboso' | (string & {});
export type SupplierStatus = 'enabled' | 'disabled';
export type SupplierCapabilities = Readonly<{
  pagination: boolean;
  stockSemantics: 'quantity' | 'boolean' | 'unknown';
  productTypes: readonly string[];
  fulfillment: 'immediate' | 'async' | 'mixed' | 'unknown';
  orderLookup: 'supported' | 'unsupported' | 'unknown';
  idempotency: 'verified' | 'unverified' | 'unsupported';
  currency: string;
  /** Currency accepted by the store's sellable catalog and wallet gate. */
  operationalCurrency?: 'VND';
  /** Explicit provider POST contract; internal keys do not imply provider support. */
  idempotencyGuarantee?: 'VERIFIED' | 'UNVERIFIED' | 'UNSUPPORTED';
  retryAfter: boolean;
}>;

export const LEGACY_SUPPLIER_ID = 'sumistore';
export const SUPPLIER_CONTRACT_VERSION = 1;
export type RegisteredSupplierAdapter = Readonly<{
  contractVersion: typeof SUPPLIER_CONTRACT_VERSION;
  id: SupplierId;
  status: SupplierStatus;
  capabilities: SupplierCapabilities;
  getProducts(query?: ProductQuery, signal?: AbortSignal): Promise<CatalogPage>;
  getProduct?(id: string, signal?: AbortSignal): Promise<CatalogProduct>;
  getCategories?(signal?: AbortSignal): Promise<CatalogCategory[]>;
  getBalance(signal?: AbortSignal): Promise<number>;
  getOrderHistory?(): Promise<readonly unknown[]>;
  purchaseProvider?: PartnerPurchaseProvider;
  getOffers?(signal?: AbortSignal): Promise<readonly SupplierOfferSnapshot[]>;
  getWallet?(signal?: AbortSignal): Promise<SupplierWallet>;
  getSupplierOrders?(
    orderCode?: string,
    signal?: AbortSignal,
  ): Promise<readonly SupplierOrderMetadata[]>;
}>;
