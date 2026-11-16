import type { CatalogProductDto } from '@sumistore/contracts';
import type { AdminProduct } from '@/types/dashboard-view';

export function productView(item: CatalogProductDto): AdminProduct {
  const observation = item.supplierAvailability;
  const newer = observation?.checkedAt && (!item.lastSyncedAt || Date.parse(observation.checkedAt) >= Date.parse(item.lastSyncedAt));
  const stockStatus: AdminProduct['stockStatus'] = newer
    ? observation.status === 'AVAILABLE' ? 'IN_STOCK'
      : observation.status === 'OUT_OF_STOCK' ? 'OUT_OF_STOCK'
      : observation.status === 'INSUFFICIENT_QTY' ? 'INSUFFICIENT_QTY' : 'UNKNOWN'
    : item.stockStatus;
  return {
    id: item.id,
    title: item.title,
    categoryName: item.categoryName,
    salePriceVnd: item.salePriceVnd,
    supplierCostVnd: item.supplierCostVnd,
    availableStock: newer ? observation.stockQty : item.availableStock,
    stockStatus,
    effectiveSellable: item.effectiveSellable,
    supplierAvailability: item.supplierAvailability,
    warnings: item.warnings,
    status: item.status,
    isPublished: item.isPublished,
    lastSyncedAt: item.lastSyncedAt,
    customTitle: item.title,
    description: item.description ?? undefined,
    isPriceConfigured: item.salePriceVnd !== null && item.salePriceVnd > 0,
    supplierPriceChangeNote: item.warnings.includes('COST_INCREASE_REVIEW_REQUIRED')
      ? 'Giá vốn đã tăng, cần kiểm tra lại giá bán.'
      : null,
    marginWarning: item.warnings.includes('MARGIN_BELOW_MINIMUM')
      ? `Tỷ suất thấp hơn ${item.minimumMarginBps / 100}%`
      : null,
    version: item.version,
    websiteImageUrl: item.websiteImageUrl ?? null,
    supplier: item.supplier,
    supplierId: (item as any).supplierId || (item.supplier?.externalId?.startsWith('cb-') || item.supplier?.title?.toLowerCase().includes('canboso') ? 'canboso' : 'sumistore'),
    productType: (item as any).productType || 'normal',
    purchaseRequirements: (item as any).purchaseRequirements || null,
    usageInstructions: item.usageInstructions ?? null,
    warrantyPolicy: item.warrantyPolicy ?? null,
  };
}
