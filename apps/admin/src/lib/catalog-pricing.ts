import type { AdminProduct } from '@/types/dashboard-view';

export interface CatalogPricingState {
  currentPrice: number | null;
  cost: number | null;
  profit: number | null;
  marginPercent: string | null;
  isUnpriced: boolean;
  isValid: boolean;
  isLossMaking: boolean;
}

/** Derives all price-related UI state in one place so tables and drawers agree. */
export function getCatalogPricingState(
  product: Pick<AdminProduct, 'salePriceVnd' | 'supplierCostVnd'>,
  proposedPrice: number | null = product.salePriceVnd,
): CatalogPricingState {
  const cost = product.supplierCostVnd;
  const isValid = Number.isSafeInteger(proposedPrice) && (proposedPrice ?? 0) > 0;
  const profit = isValid && cost !== null ? (proposedPrice as number) - cost : null;
  return {
    currentPrice: proposedPrice,
    cost,
    profit,
    marginPercent:
      profit !== null && (proposedPrice as number) > 0
        ? ((profit / (proposedPrice as number)) * 100).toFixed(1)
        : null,
    isUnpriced: product.salePriceVnd === null || product.salePriceVnd === 0,
    isValid,
    isLossMaking: isValid && cost !== null && (proposedPrice as number) <= cost,
  };
}

export function validateCatalogPriceInput(input: {
  price: number | null;
  title: string;
  status: string;
}): string | null {
  if (!input.title.trim()) return 'Vui lòng nhập tên sản phẩm.';
  if (input.price !== null && (!Number.isSafeInteger(input.price) || input.price <= 0)) {
    return 'Giá bán không hợp lệ. Vui lòng nhập số nguyên dương lớn hơn 0 hoặc để trống để chuyển về Chưa đặt giá.';
  }
  if (input.status === 'ACTIVE' && (input.price === null || input.price <= 0)) {
    return 'Sản phẩm đang bật bán bắt buộc phải có giá bán hợp lệ (> 0).';
  }
  return null;
}
