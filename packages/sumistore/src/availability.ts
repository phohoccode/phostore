import { SupplierHttpError } from './index.js';
import { SupplierError } from './core/supplier.errors.js';
import type { CatalogSource } from './schema.js';

export type AvailabilityStatus =
  | 'AVAILABLE'
  | 'OUT_OF_STOCK'
  | 'INSUFFICIENT_QTY'
  | 'UNKNOWN'
  | 'SUPPLIER_UNREACHABLE'
  | 'PRODUCT_UNAVAILABLE'
  | 'SUPPLIER_PRICE_CHANGED';
export type AvailabilityResult = {
  status: AvailabilityStatus;
  stockQty: number | null;
  unitCostVnd: number | null;
  checkedAt: string;
  reason: string;
};
export type AvailabilitySource = Pick<CatalogSource, 'product'>;

/** Short-lived, single-flight detail checks. Unknown never becomes available. */
export class SupplierAvailabilityService {
  private readonly cache = new Map<string, { expires: number; value: AvailabilityResult }>();
  private readonly flights = new Map<string, Promise<AvailabilityResult>>();
  constructor(
    private readonly source: AvailabilitySource,
    private readonly ttlMs = 45_000,
  ) {
    if (!Number.isInteger(ttlMs) || ttlMs < 1 || ttlMs > 60_000)
      throw new Error('INVALID_AVAILABILITY_TTL');
  }
  async check(
    productId: string,
    quantity: number,
    expectedCostVnd?: number,
  ): Promise<AvailabilityResult> {
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(productId) || !Number.isInteger(quantity) || quantity < 1)
      return this.result('UNKNOWN', null, null, 'INVALID_REQUEST');
    let flight = this.flights.get(productId);
    const cached = this.cache.get(productId);
    if (cached && cached.expires > Date.now()) flight = Promise.resolve(cached.value);
    if (!flight) {
      flight = this.fetch(productId);
      this.flights.set(productId, flight);
      void flight.finally(() => this.flights.delete(productId));
    }
    const value = await flight;
    if (value.status === 'AVAILABLE' && (value.stockQty ?? 0) < quantity)
      return { ...value, status: 'INSUFFICIENT_QTY', reason: 'STOCK_BELOW_QUANTITY' };
    return value.status === 'AVAILABLE' &&
      expectedCostVnd != null &&
      value.unitCostVnd !== expectedCostVnd
      ? { ...value, status: 'SUPPLIER_PRICE_CHANGED', reason: 'COST_CHANGED' }
      : value;
  }
  private async fetch(productId: string): Promise<AvailabilityResult> {
    try {
      const value = await this.source.product(productId, AbortSignal.timeout(10_000));
      if (value.externalId !== productId)
        return this.store(productId, this.result('UNKNOWN', null, null, 'PRODUCT_ID_MISMATCH'));
      if (value.active !== true)
        return this.store(
          productId,
          this.result('PRODUCT_UNAVAILABLE', null, null, 'SUPPLIER_INACTIVE'),
        );
      if (
        !Number.isSafeInteger(value.stockCount) ||
        (value.stockCount as number) < 0 ||
        !Number.isSafeInteger(value.costVnd) ||
        (value.costVnd as number) < 0
      )
        return this.store(productId, this.result('UNKNOWN', null, null, 'INVALID_STOCK_SCHEMA'));
      const stock = value.stockCount as number;
      return this.store(
        productId,
        this.result(
          stock === 0 ? 'OUT_OF_STOCK' : 'AVAILABLE',
          stock,
          value.costVnd as number,
          stock === 0 ? 'STOCK_ZERO' : 'STOCK_CONFIRMED',
        ),
      );
    } catch (error) {
      const reason =
        error instanceof SupplierHttpError
          ? `SUPPLIER_${error.code.toUpperCase()}`
          : error instanceof SupplierError
            ? `SUPPLIER_${(error.legacyCode ?? error.code).toUpperCase()}`
          : 'SUPPLIER_UNREACHABLE';
      return this.store(
        productId,
        this.result(
          reason === 'SUPPLIER_HTTP_404' ? 'PRODUCT_UNAVAILABLE' : 'SUPPLIER_UNREACHABLE',
          null,
          null,
          reason,
        ),
      );
    }
  }
  private store(id: string, value: AvailabilityResult) {
    if (this.cache.size >= 1000) this.cache.clear();
    this.cache.set(id, { expires: Date.now() + this.ttlMs, value });
    return value;
  }
  private result(
    status: AvailabilityStatus,
    stockQty: number | null,
    unitCostVnd: number | null,
    reason: string,
  ): AvailabilityResult {
    return { status, stockQty, unitCostVnd, checkedAt: new Date().toISOString(), reason };
  }
}
