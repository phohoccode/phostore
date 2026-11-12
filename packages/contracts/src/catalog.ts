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
};
export type CatalogWalletDto = {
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
