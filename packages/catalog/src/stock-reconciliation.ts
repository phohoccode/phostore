import type { PublicCatalogProduct } from '@sumistore/contracts';

export type StockObservation = {
  evaluatedAt: Date | string;
  syncedAt: Date | string;
  stockStatus: string | null | undefined;
  stockQty: unknown;
  availabilityCheckedAt: Date | string | null | undefined;
  availabilityStatus: string | null | undefined;
  availabilityStockQty: unknown;
  maxAgeSeconds: number;
};

export function safeStockQuantity(value: unknown): number | null {
  if (value == null) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : null;
}

/** Applies the conservative stock precedence shared by admin and storefront views. */
export function reconcileStock(observation: StockObservation): Pick<PublicCatalogProduct, 'availability' | 'stockFreshness' | 'stockQuantity'> {
  const now = new Date(observation.evaluatedAt).getTime();
  const syncedAt = new Date(observation.syncedAt).getTime();
  const supplierFresh = now >= syncedAt && now - syncedAt <= observation.maxAgeSeconds * 1000;
  const checkedAt = observation.availabilityCheckedAt
    ? new Date(observation.availabilityCheckedAt).getTime()
    : null;
  const preflightCurrent = checkedAt !== null && checkedAt >= syncedAt;
  const preflightFresh = preflightCurrent && checkedAt <= now && now - checkedAt <= 45_000;
  const preflightStatus = ['AVAILABLE', 'OUT_OF_STOCK', 'UNKNOWN'].includes(observation.availabilityStatus ?? '')
    ? (observation.availabilityStatus as 'AVAILABLE' | 'OUT_OF_STOCK' | 'UNKNOWN')
    : 'UNKNOWN';
  const catalogOutOfStock = observation.stockStatus === 'OUT_OF_STOCK' || (observation.stockQty != null && Number(observation.stockQty) <= 0);
  const catalogStockQuantity = safeStockQuantity(observation.stockQty);
  const preflightStockQuantity = safeStockQuantity(observation.availabilityStockQty);
  let availability: PublicCatalogProduct['availability'];
  let freshness: PublicCatalogProduct['stockFreshness'];
  if (catalogOutOfStock) {
    availability = 'OUT_OF_STOCK';
    freshness = !supplierFresh ? 'STALE' : 'FRESH';
  } else if (preflightCurrent) {
    availability = preflightFresh && (preflightStatus === 'AVAILABLE' || preflightStatus === 'OUT_OF_STOCK') ? preflightStatus : 'UNKNOWN';
    freshness = preflightFresh ? (preflightStatus === 'UNKNOWN' ? 'UNKNOWN' : 'FRESH') : 'STALE';
  } else {
    availability = !supplierFresh ? 'UNKNOWN' : observation.stockStatus === 'IN_STOCK' ? 'AVAILABLE' : observation.stockStatus === 'OUT_OF_STOCK' ? 'OUT_OF_STOCK' : 'UNKNOWN';
    freshness = !supplierFresh ? 'STALE' : observation.stockStatus === 'UNKNOWN' ? 'UNKNOWN' : 'FRESH';
  }
  const stockQuantity = freshness !== 'FRESH' || availability === 'UNKNOWN' ? null : availability === 'OUT_OF_STOCK' ? 0 : preflightCurrent ? preflightStockQuantity : catalogStockQuantity;
  return { availability, stockFreshness: freshness, stockQuantity };
}

