/**
 * Memory Query Cache for PhoStore Client Rendering
 *
 * Provides an in-memory cache with TTL for tab switching, pagination, and filter changes.
 * Eliminates empty-state flashes, duplicate fetches, and unnecessary skeleton remounts.
 */
import type { CatalogSupplierId } from '@sumistore/contracts';

export interface CacheEntry<T> {
  data: T;
  total?: number;
  timestamp: number;
}

export class MemoryQueryCache<T = unknown> {
  private cache = new Map<string, CacheEntry<T>>();
  private maxAgeMs: number;
  private maxEntries: number;

  constructor(maxAgeMs = 120_000, maxEntries = 50) {
    this.maxAgeMs = maxAgeMs;
    this.maxEntries = maxEntries;
  }

  get(key: string): { data: T; total?: number } | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;

    if (Date.now() - entry.timestamp > this.maxAgeMs) {
      this.cache.delete(key);
      return undefined;
    }

    return { data: entry.data, total: entry.total };
  }

  set(key: string, data: T, total?: number): void {
    // Evict oldest entry if at capacity
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }

    this.cache.set(key, {
      data,
      total,
      timestamp: Date.now(),
    });
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  delete(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }
}

/**
 * Creates a deterministic, normalized query key from a prefix and parameter object.
 */
export function createQueryKey(prefix: string, params: Record<string, unknown>): string {
  const sortedKeys = Object.keys(params).sort();
  const normalizedParts = sortedKeys
    .filter((k) => {
      const val = params[k];
      return val !== undefined && val !== null && val !== '' && val !== 'ALL';
    })
    .map((k) => `${k}=${String(params[k])}`);

  return normalizedParts.length > 0 ? `${prefix}:${normalizedParts.join('&')}` : prefix;
}

// Scoped in-memory caches across admin and customer storefront
export const ordersQueryCache = new MemoryQueryCache<any>(120_000, 30);
export const resolutionsQueryCache = new MemoryQueryCache<any>(120_000, 30);
export const fulfillmentQueryCache = new MemoryQueryCache<any>(120_000, 30);
export const paymentsQueryCache = new MemoryQueryCache<any>(120_000, 30);
export const customersQueryCache = new MemoryQueryCache<any>(120_000, 30);
export const customerOrdersQueryCache = new MemoryQueryCache<any>(120_000, 30);
export const customerPurchasesQueryCache = new MemoryQueryCache<any>(120_000, 30);
export const catalogProductsQueryCache = new MemoryQueryCache<any>(30_000, 30);
export const checkoutPaymentCache = new MemoryQueryCache<any>(120_000, 20);

/** Cross-tab signal for mutable supplier sales switches. */
export const SUPPLIER_SALES_CHANGED_EVENT = 'phostore:supplier-sales-changed';

export function broadcastSupplierSalesChanged(
  supplierId: CatalogSupplierId,
  enabled: boolean,
): void {
  if (typeof window === 'undefined') return;
  const payload = JSON.stringify({ supplierId, enabled, changedAt: Date.now() });
  try {
    window.localStorage.setItem(SUPPLIER_SALES_CHANGED_EVENT, payload);
  } catch {
    // Private browsing or a storage policy must not turn a successful server
    // mutation into a client-side error; the current tab event still refreshes.
  }
  window.dispatchEvent(new CustomEvent(SUPPLIER_SALES_CHANGED_EVENT, { detail: payload }));
}
