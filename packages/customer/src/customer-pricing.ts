import { createHmac, timingSafeEqual } from 'node:crypto';
import type { CustomerPreview, CustomerProduct, CustomerStockLabel } from '@sumistore/contracts';
import type { CustomerRepositoryOptions, Row } from './customer-types.js';

export function signedToken(prefix: string, id: string, secret: string): string {
  return prefix + createHmac('sha256', secret).update(id).digest('base64url').slice(0, 18);
}

export function equal(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export function money(value: unknown, allowZero = false): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && (allowZero ? n >= 0 : n > 0) ? n : null;
}

export function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

export class CustomerPricingPolicy {
  constructor(private readonly options: CustomerRepositoryOptions) {}

  can(row: Row, ignoreObservation = false): boolean {
    const price = money(row.sale_price_vnd);
    const cost = money(row.cost_price_vnd, true);
    if (
      !row.sellable ||
      !row.title_approved ||
      !row.overrides_updated_at ||
      !row.supplier_active ||
      row.stock_status !== 'IN_STOCK' ||
      !Number.isInteger(row.stock_qty) ||
      row.stock_qty < 1 ||
      price === null ||
      cost === null
    )
      return false;
    if (
      !ignoreObservation &&
      row.availability_checked_at &&
      new Date(row.availability_checked_at).getTime() >= new Date(row.synced_at).getTime() &&
      row.availability_status !== 'AVAILABLE'
    )
      return false;
    if (!(Date.now() - new Date(row.synced_at).getTime() <= this.options.maxAgeSeconds * 1000))
      return false;
    const margin = ((BigInt(price) - BigInt(cost)) * 10000n) / BigInt(price);
    if (margin < BigInt(Math.max(Number(row.margin_floor_bps), this.options.minMarginBps ?? 1000)))
      return false;
    const reviewed = money(row.reviewed_cost_price_vnd, true);
    const rise =
      reviewed !== null &&
      cost > reviewed &&
      (reviewed === 0 ||
        BigInt(cost - reviewed) * 10000n >
          BigInt(reviewed) * BigInt(this.options.costIncreaseHaltBps ?? 1000));
    return !rise;
  }

  publicProduct(row: Row): CustomerProduct {
    const price = money(row.sale_price_vnd);
    const stock = row.stock_qty == null ? null : Number(row.stock_qty);
    const fresh =
      Date.now() - new Date(row.synced_at).getTime() <= this.options.maxAgeSeconds * 1000;
    let stockLabel: CustomerStockLabel = 'UNKNOWN';
    if (!fresh || stock === null || row.stock_status === 'UNKNOWN') stockLabel = 'UNKNOWN';
    else if (row.stock_status === 'OUT_OF_STOCK' || stock === 0) stockLabel = 'OUT_OF_STOCK';
    else if (stock <= (this.options.lowStockThreshold ?? 5)) stockLabel = 'LOW_STOCK';
    else stockLabel = 'AVAILABLE';
    const canPreview = this.can(row);
    return {
      id: signedToken('p', String(row.id), this.options.callbackSecret),
      title: String(row.display_name),
      description: row.display_description == null ? null : String(row.display_description),
      categoryId: row.category_id
        ? signedToken('c', String(row.category_id), this.options.callbackSecret)
        : null,
      priceVnd: price,
      stockLabel,
      canPreview,
      availableStock: fresh ? stock : null,
      version: Number(row.version),
      quantityMax: canPreview ? Math.min(this.options.quantityMax ?? 100, stock ?? 1) : 1,
    };
  }

  categoryToken(id: string): string {
    return signedToken('c', id, this.options.callbackSecret);
  }
}

export function createPreview(product: CustomerProduct, quantity: number): CustomerPreview | null {
  if (
    !product.canPreview ||
    product.priceVnd === null ||
    !Number.isSafeInteger(product.priceVnd) ||
    product.priceVnd < 1 ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > product.quantityMax
  )
    return null;
  const total = BigInt(product.priceVnd) * BigInt(quantity);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return {
    productId: product.id,
    title: product.title,
    quantity,
    unitPriceVnd: product.priceVnd,
    totalVnd: Number(total),
    paymentEnabled: false,
  };
}

