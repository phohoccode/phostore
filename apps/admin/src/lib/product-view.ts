import type { CatalogProductDto } from '@sumistore/contracts';
import type { AdminProduct } from '@/types/dashboard-view';

export function productView(item: CatalogProductDto): AdminProduct {
  return {
    id: item.id, title: item.title, categoryName: item.categoryName,
    salePriceVnd: item.salePriceVnd, supplierCostVnd: item.supplierCostVnd,
    availableStock: item.availableStock, status: item.status,
    isPublished: item.isPublished, lastSyncedAt: item.lastSyncedAt,
    customTitle: item.title, description: item.description ?? undefined,
    isPriceConfigured: item.salePriceVnd !== null && item.salePriceVnd > 0,
    supplierPriceChangeNote: item.warnings.includes('COST_INCREASE_REVIEW_REQUIRED') ? 'Giá vốn đã tăng, cần kiểm tra lại giá bán.' : null,
    marginWarning: item.warnings.includes('MARGIN_BELOW_MINIMUM') ? `Tỷ suất thấp hơn ${item.minimumMarginBps / 100}%` : null,
    version: item.version,
  };
}
