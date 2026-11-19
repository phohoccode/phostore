export type CatalogStockStatus = 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
export const CATALOG_PUBLISH_REASON_CODES = [
  'PRICE_REQUIRED',
  'COST_UNKNOWN',
  'MARGIN_BELOW_MINIMUM',
  'COST_INCREASE_REVIEW_REQUIRED',
  'SUPPLIER_DATA_STALE',
  'SUPPLIER_UNAVAILABLE',
  'STOCK_UNKNOWN',
  'OUT_OF_STOCK',
  'TITLE_APPROVAL_REQUIRED',
] as const;
export type CatalogPublishReasonCode = (typeof CATALOG_PUBLISH_REASON_CODES)[number];
/** Only these operational codes may cross the admin error boundary. */
export function catalogPublishReasonCodes(value: unknown): CatalogPublishReasonCode[] {
  if (!Array.isArray(value)) return [];
  return CATALOG_PUBLISH_REASON_CODES.filter((code) => value.includes(code));
}
export type CatalogProductStatus = 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNKNOWN';
export type CatalogProductDto = {
  /** Website-only image; omitted by older API versions. */
  websiteImageUrl?: string | null;
  supplierAvailability?: {
    status: string;
    reason: string | null;
    source: string | null;
    checkedAt: string | null;
    freshness: 'FRESH' | 'STALE' | 'UNKNOWN';
    stockQty: number | null;
  };
  usageInstructions?: string | null;
  warrantyPolicy?: string | null;
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string;
  salePriceVnd: number | null;
  supplierCostVnd: number | null;
  availableStock: number | null;
  stockStatus: CatalogStockStatus;
  status: CatalogProductStatus;
  isPublished: boolean;
  effectiveSellable: boolean;
  lastSyncedAt: string;
  updatedAt: string;
  version: number;
  sortOrder: number;
  marginVnd: number | null;
  marginBps: number | null;
  minimumMarginBps: number;
  warnings: string[];
  supplier: { externalId: string; title: string; description: string | null; active: boolean };
  supplierId?: string;
  productType?: string | null;
  deliveryType?: string | null;
  purchaseRequirements?: PurchaseRequirements | null;
};
/** Registry-backed supplier identity; do not narrow this to today's vendors. */
export type CatalogSupplierId = import('./supplier-policy.js').SupplierId;
export type CatalogSourceOfferDto = {
  offerId: string;
  supplierId: CatalogSupplierId;
  externalProductId: string;
  title: string;
  description: string | null;
  productType: string | null;
  price: { amount: string; currency: string } | null;
  stockCount: number | null;
  stockStatus: CatalogStockStatus;
  purchaseRequirements: PurchaseRequirements | null;
  storeProductId: string | null;
  imported: boolean;
  fetchedAt: string | null;
  updatedAt: string;
  isStale: boolean;
};
export type CatalogSourceOfferPage = {
  items: CatalogSourceOfferDto[];
  page: number;
  limit: number;
  total: number;
};
export type CatalogScopeQuery = {
  supplierId?: CatalogSupplierId;
  search?: string;
  categoryId?: string;
};
export type CatalogOfferQuery = {
  supplierId?: CatalogSupplierId;
  search?: string;
  imported?: 'true' | 'false';
  page?: number;
  limit?: number;
};
export type CatalogSupplierHealth = {
  supplierId: CatalogSupplierId;
  configured: boolean;
  freshness: 'FRESH' | 'STALE' | 'UNKNOWN';
  fetchedAt: string | null;
  lastAttemptAt: string | null;
  refreshAvailableAt: string | null;
  errorCode: string | null;
  sales?: SupplierSalesControlDto;
};
export type SupplierSalesControlDto = {
  supplierId: CatalogSupplierId;
  enabled: boolean;
  runtimePurchaseEnabled: boolean;
  supplierStatus: 'ENABLED' | 'DISABLED' | 'MISSING';
  purchaseControlEnabled: boolean;
  eligibleOfferCount: number;
  enabledOfferCount: number;
  publishedEligibleCount: number;
  checkedAt: string;
  blockers: string[];
  /** Present for Vuavia; initial activation requires the owner's attestation. */
  approvalRequired?: boolean;
};
/** @deprecated Use SupplierSalesControlDto. */
export type CanbosoSalesControlDto = SupplierSalesControlDto & { supplierId: 'canboso' };
/** Minimum durable snapshot shape required by a registry-backed supplier. */
export type CatalogReadSnapshot = {
  supplier_id: CatalogSupplierId;
  fetched_at: string | null;
  last_attempt_at: string | null;
  is_stale: boolean;
  error_code: string | null;
  data: unknown;
};
export type CatalogSupplierSyncResult =
  | { supplierId: 'sumistore'; mode: 'RUN'; id: string; status: 'RUNNING' }
  | {
      supplierId: 'canboso';
      mode: 'SNAPSHOT';
      snapshot: import('./supplier-wallet.js').CanbosoReadSnapshot<unknown>;
    }
  | { supplierId: 'vuavia'; mode: 'SNAPSHOT'; snapshot: import('./vuavia.js').VuaviaReadSnapshot }
  | { supplierId: CatalogSupplierId; mode: 'SNAPSHOT'; snapshot: CatalogReadSnapshot };
export type CatalogWalletDto = {
  configured?: boolean;
  lastAttemptAt?: string | null;
  refreshAvailableAt?: string | null;
  supplierBalanceVnd: number | null;
  supplierBalanceCheckedAt: string | null;
  lowBalanceThresholdVnd: number;
  isLowBalance: boolean | null;
  freshness: 'FRESH' | 'STALE' | 'UNKNOWN';
  lastErrorCode: string | null;
  recentTransactions: [];
};
export type CatalogCategoryDto = {
  id: string;
  name: string;
  active: boolean;
  productCount: number;
  lastSyncedAt: string | null;
};
export type CatalogProductPage = {
  items: CatalogProductDto[];
  page: number;
  limit: number;
  total: number;
};
export type CatalogProductStatsDto = {
  total: number;
  active: number;
  disabled: number;
  inStock: number;
  outOfStock: number;
  unpriced: number;
  attention: number;
};
export type CatalogHealthDto = {
  botHealth: 'UNKNOWN' | 'ONLINE' | 'OFFLINE' | 'DEGRADED';
  supplierHealth: 'UNKNOWN' | 'ONLINE' | 'DEGRADED';
  lastSuccessfulSyncAt: string | null;
  latestRun: CatalogSyncRunDto | null;
};
export type CatalogSyncRunDto = {
  id: string;
  kind: 'FULL' | 'PARTIAL' | 'PRODUCT' | 'BALANCE';
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  startedAt: string;
  completedAt: string | null;
  pages: number;
  productsSeen: number;
  productsWritten: number;
  categoriesSeen: number;
  unavailableCount: number;
  errorCode: string | null;
  durationMs: number | null;
  trigger?: 'manual' | 'scheduled' | 'startup';
  insertedCount?: number;
  updatedCount?: number;
  unchangedCount?: number;
  failedCount?: number;
};
export type AdminEnvelope<T> = { data: T; requestId: string };

/** Public, customer-safe projection. Supplier, cost, margin and admin state are deliberately absent. */
export type PublicCatalogAvailability = 'AVAILABLE' | 'OUT_OF_STOCK' | 'UNKNOWN';
export type PublicCatalogCategory = {
  id: string;
  slug: string;
  name: string;
  /** Present on `/catalog/categories`; omitted on an embedded product category. */
  productCount?: number;
};
export type PurchaseRequirements = {
  customerEmail?: boolean;
  customerAccounts?: boolean;
  slotMonths?: boolean;
  allowedMonths?: readonly number[];
  quantityFixed?: number;
};
export type PurchaseInputs = {
  customerEmail?: string;
  slotMonths?: number;
  customerAccounts?: string[];
};
export type PublicCatalogProduct = {
  id: string;
  slug: string;
  title: string;
  shortDescription: string | null;
  description: string | null;
  category: PublicCatalogCategory | null;
  priceVnd: number;
  currency: 'VND';
  availability: PublicCatalogAvailability;
  stockFreshness: 'FRESH' | 'STALE' | 'UNKNOWN';
  /** Current sellable quantity when the inventory observation is fresh; hidden while stale/unknown. */
  stockQuantity?: number | null;
  lastSyncedAt: string;
  imageUrl?: string | null;
  usageInstructions?: string | null;
  warrantyPolicy?: string | null;
  productType?: string | null;
  purchaseRequirements?: PurchaseRequirements | null;
};
export type PublicCatalogProductPage = {
  items: PublicCatalogProduct[];
  page: number;
  limit: number;
  total: number;
  hasNext: boolean;
};
export type PublicCatalogHome = {
  categories: PublicCatalogCategory[];
  products: PublicCatalogProductPage;
};

export type CatalogProductImageDto = {
  productId: string;
  websiteImageUrl: string | null;
  version: number;
};
