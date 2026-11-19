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
/** Normalized purchase safety policy consumed by fulfillment, independent of a vendor API. */
export type SupplierPurchasePolicy = Readonly<{
  /** Explicit opt-in required before this adapter may dispatch a purchase. */
  purchaseEnabled: boolean;
  /** Whether a purchase POST may ever be sent again after an uncertain result. */
  purchaseRetry: 'NEVER' | 'SAFE' | 'CONDITIONAL';
  /** An uncertain POST must be resolved through an exact reference/history lookup. */
  requiresReconciliation: boolean;
  /** The supplier requires an explicit operator approval before purchase. */
  requiresApproval: boolean;
  /** We persist an internal key before dispatching, even when the vendor does not dedupe it. */
  supportsDurableIdempotencyKey: boolean;
  /** Vendor contract level; internal keys never upgrade this value. */
  vendorIdempotency: 'VERIFIED' | 'UNVERIFIED' | 'UNSUPPORTED';
  /** Stable operational code used when a supplier approval gate is closed. */
  purchaseDisabledReason?: string;
}>;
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
  /** Optional for backwards-compatible third-party adapters; missing means fail closed. */
  purchasePolicy?: SupplierPurchasePolicy;
}>;

/** Conservative default for an adapter that has not declared purchase semantics. */
export const UNSAFE_SUPPLIER_PURCHASE_POLICY: SupplierPurchasePolicy = {
  purchaseEnabled: false,
  purchaseRetry: 'NEVER',
  requiresReconciliation: true,
  requiresApproval: true,
  supportsDurableIdempotencyKey: false,
  vendorIdempotency: 'UNSUPPORTED',
};

export function supplierPurchasePolicy(capabilities: SupplierCapabilities): SupplierPurchasePolicy {
  return capabilities.purchasePolicy ?? UNSAFE_SUPPLIER_PURCHASE_POLICY;
}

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
