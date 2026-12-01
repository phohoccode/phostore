'use client';

import React from 'react';
import { Edit3, Lock, RefreshCw } from 'lucide-react';
import {
  ActionBadge,
  CategoryBadge,
  StatusBadge,
  SupplierStockBadge,
  SupplierBadge,
  ProductTypeBadge,
  DeliveryTypeBadge,
} from '@/components/StatusBadge';
import { TablePagination } from '@/components/TablePagination';
import { formatCurrencyVnd } from '@/lib/formatters';
import { getCatalogPricingState } from '@/lib/catalog-pricing';
import { getAdminProductPublishBadge } from '@/lib/product-view';

import type { ProductListProps } from './types';

export function ProductMobileCards({
  sortedProducts,
  page,
  totalPages,
  totalCount,
  setPage,
  handleRowClick,
  handleCheckStock,
  handleToggleStatus,
  openEditDrawer,
  checkingStockId,
  isSyncing,
  mutatingId,
}: ProductListProps) {
  return (
    <div className="grid grid-cols-1 gap-3 md:hidden">
      {sortedProducts.map((product) => {
        const pricing = getCatalogPricingState(product);
        const cost = pricing.cost;
        const isUnpriced = product.isPriceConfigured === false || pricing.isUnpriced;
        const profit = pricing.profit;

        return (
          <div
            key={product.id}
            onClick={(e) => handleRowClick(e, product)}
            className={`p-4 rounded-none border bg-white/70 dark:bg-slate-900/70 shadow-none space-y-3 cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 transition-colors ${
              isUnpriced ? 'border-amber-200 dark:border-amber-800 bg-amber-50/10 dark:bg-amber-950/20' : 'border-slate-200/70 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                  <CategoryBadge label={product.categoryName} />
                  <SupplierBadge
                    supplierId={product.supplierId || product.supplier?.id || 'sumistore'}
                    supplierTitle={product.supplier?.title}
                  />
                  {product.productType && <ProductTypeBadge productType={product.productType} />}
                  {product.deliveryType && <DeliveryTypeBadge deliveryType={product.deliveryType} />}
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug break-all">
                  {product.title}
                </h4>
                {product.customTitle && (
                  <p className="text-[11px] text-brand-700 dark:text-brand-400 font-medium mt-0.5 break-all">
                    Tên hiển thị: {product.customTitle}
                  </p>
                )}
              </div>
              {(() => {
                const publishBadge = getAdminProductPublishBadge({
                  ...product,
                  isPriceConfigured: !isUnpriced,
                });
                return publishBadge.isAction ? (
                  <ActionBadge tone={publishBadge.tone} title={publishBadge.title}>
                    {publishBadge.label}
                  </ActionBadge>
                ) : (
                  <StatusBadge
                    tone={publishBadge.tone}
                    maxWidthClass="max-w-[180px]"
                    title={publishBadge.title}
                  >
                    {publishBadge.label}
                  </StatusBadge>
                );
              })()}
            </div>

            {product.supplierPriceChangeNote && (
              <div className="px-2.5 py-1.5 rounded-none bg-amber-50/80 dark:bg-amber-950/50 text-[11px] text-amber-800 dark:text-amber-300 font-medium border-l-2 border-amber-400">
                {product.supplierPriceChangeNote}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <span className="text-slate-400 dark:text-slate-500 text-[11px] flex items-center gap-1">
                  <Lock className="w-3 h-3 shrink-0" /> Giá vốn:
                </span>
                <div className="font-semibold text-slate-700 dark:text-slate-300 truncate">
                  {formatCurrencyVnd(cost, 'Chưa xác định')}
                </div>
              </div>
              <div className="min-w-0">
                <span className="text-slate-400 dark:text-slate-500 text-[11px]">Giá bán:</span>
                <div className="font-bold text-brand-700 dark:text-brand-400 text-sm truncate">
                  {isUnpriced ? 'Chưa đặt giá' : formatCurrencyVnd(product.salePriceVnd)}
                </div>
              </div>
              <div className="min-w-0">
                <span className="text-slate-400 dark:text-slate-500 text-[11px]">Nguồn hàng:</span>
                <div className="mt-0.5 min-w-0">
                  <SupplierStockBadge
                    stale={
                      product.warnings?.includes('SUPPLIER_DATA_STALE') ||
                      Boolean(
                        product.supplierAvailability?.checkedAt &&
                        product.lastSyncedAt &&
                        Date.parse(product.supplierAvailability.checkedAt) >=
                          Date.parse(product.lastSyncedAt) &&
                        product.supplierAvailability.freshness === 'STALE',
                      )
                    }
                    status={
                      checkingStockId === product.id
                        ? 'UPDATING'
                        : (product.stockStatus ??
                          (product.availableStock === 0
                            ? 'OUT_OF_STOCK'
                            : product.availableStock !== null
                              ? 'IN_STOCK'
                              : 'UNKNOWN'))
                    }
                    availableStock={product.availableStock}
                    checkedAt={product.supplierAvailability?.checkedAt || product.lastSyncedAt}
                    reason={product.supplierAvailability?.reason}
                  />
                </div>
              </div>
              <div className="min-w-0">
                <span className="text-slate-400 dark:text-slate-500 text-[11px]">Lãi gộp:</span>
                <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {isUnpriced || profit === null
                    ? 'Chưa xác định'
                    : `${profit > 0 ? '+' : ''}${formatCurrencyVnd(profit)}`}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditDrawer(product);
                }}
                className="control flex-1 px-3 bg-slate-900 dark:bg-brand-600 text-white font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-slate-800 dark:hover:bg-brand-500 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isUnpriced ? 'Thiết lập giá' : 'Chỉnh sửa giá'}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCheckStock(product.id);
                }}
                disabled={checkingStockId !== null || isSyncing || mutatingId === product.id}
                aria-label="Kiểm tra lại tồn kho nguồn"
                title="Kiểm tra lại tồn kho nguồn"
                className="control-icon border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors justify-center"
              >
                <RefreshCw
                  className={`w-4 h-4 ${
                    checkingStockId === product.id ? 'animate-spin text-brand-600' : ''
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleStatus(product.id);
                }}
                disabled={mutatingId === product.id || checkingStockId === product.id}
                className={`control px-3 border text-xs font-semibold transition-colors justify-center ${
                  product.isPublished
                    ? 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    : 'border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900'
                }`}
              >
                {product.isPublished ? 'Tạm ẩn' : 'Bật bán'}
              </button>
            </div>
          </div>
        );
      })}

      {/* Mobile Pagination */}
      <TablePagination
        variant="standalone"
        page={page}
        totalPages={totalPages}
        totalCount={totalCount}
        itemLabel="sản phẩm"
        onPageChange={setPage}
      />
    </div>
  );
}
