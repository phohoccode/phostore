import type { CatalogProductDto } from '@sumistore/contracts';
import type { AdminProduct } from '@/types/dashboard-view';

export function productView(item: CatalogProductDto): AdminProduct {
  const observation = item.supplierAvailability;
  const newer =
    observation?.checkedAt &&
    (!item.lastSyncedAt || Date.parse(observation.checkedAt) >= Date.parse(item.lastSyncedAt));
  const stockStatus: AdminProduct['stockStatus'] = newer
    ? observation.status === 'AVAILABLE'
      ? 'IN_STOCK'
      : observation.status === 'OUT_OF_STOCK'
        ? 'OUT_OF_STOCK'
        : observation.status === 'INSUFFICIENT_QTY'
          ? 'INSUFFICIENT_QTY'
          : 'UNKNOWN'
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
    supplierId: item.supplierId ?? 'sumistore',
    productType: item.productType ?? 'normal',
    deliveryType: item.deliveryType ?? undefined,
    purchaseRequirements: item.purchaseRequirements ?? null,
    usageInstructions: item.usageInstructions ?? null,
    warrantyPolicy: item.warrantyPolicy ?? null,
  };
}

export type AdminPublishBadgeMeta =
  | {
      isAction: true;
      tone: 'warning';
      label: string;
      title: string;
    }
  | {
      isAction?: false;
      tone: 'success' | 'warning' | 'neutral';
      label: string;
      title: string;
    };

/** Shared owner-facing publish badge metadata for desktop table and mobile cards. */
export function getAdminProductPublishBadge(
  product: Pick<
    AdminProduct,
    'isPublished' | 'isPriceConfigured' | 'salePriceVnd' | 'effectiveSellable' | 'warnings' | 'stockStatus' | 'supplier'
  >,
): AdminPublishBadgeMeta {
  const isUnpriced =
    product.isPriceConfigured === false ||
    product.salePriceVnd === null ||
    product.salePriceVnd === undefined;
  if (isUnpriced) {
    return {
      isAction: true,
      tone: 'warning',
      label: 'Chờ đặt giá',
      title: 'Sản phẩm chờ đặt giá trước khi mở bán',
    };
  }
  if (!product.isPublished) {
    return {
      tone: 'neutral',
      label: 'Tắt bán',
      title: 'Chủ shop đã tắt bán',
    };
  }
  if (product.supplier && !product.supplier.active) {
    return {
      tone: 'warning',
      label: 'Đang bán (Nguồn tạm tắt)',
      title: 'Chủ shop đang bật bán nhưng nguồn hàng đang tạm dừng',
    };
  }
  if (product.warnings?.includes('TITLE_APPROVAL_REQUIRED')) {
    return {
      tone: 'warning',
      label: 'Đang bán (Chưa duyệt tên)',
      title: 'Cần duyệt tên hiển thị trước khi mở bán',
    };
  }
  if (product.stockStatus === 'OUT_OF_STOCK' || product.warnings?.includes('OUT_OF_STOCK')) {
    return {
      tone: 'warning',
      label: 'Đang bán (Hết hàng)',
      title: 'Đang hiển thị trên cửa hàng với trạng thái tạm hết hàng',
    };
  }
  if (product.effectiveSellable === false || (product.warnings?.length ?? 0) > 0) {
    return {
      tone: 'warning',
      label: 'Đang bán (Có cảnh báo)',
      title: 'Đang hiển thị trên cửa hàng nhưng có cảnh báo cần kiểm tra',
    };
  }
  return {
    tone: 'success',
    label: 'Đang bán',
    title: 'Đang mở bán',
  };
}
