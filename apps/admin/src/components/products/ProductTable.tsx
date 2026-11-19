'use client';

import React from 'react';
import { Edit3, Lock, Power, RefreshCw, Tag } from 'lucide-react';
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

import type { ProductListProps } from './types';

export function ProductTable({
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
    <div className="hidden md:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-subtle dark:shadow-slate-950/40 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px] whitespace-nowrap">
            <tr>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Tên sản phẩm
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Danh mục
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                <span className="flex items-center gap-1" title="Chỉ admin xem">
                  <span>Giá vốn</span>
                  <Lock className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                </span>
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Giá bán Bot
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Lãi gộp (VND / %)
              </th>
              <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">
                Nguồn hàng
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Kinh doanh
              </th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">
                Tác vụ
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {sortedProducts.map((product) => {
              const pricing = getCatalogPricingState(product);
              const cost = pricing.cost;
              const isUnpriced = product.isPriceConfigured === false || pricing.isUnpriced;
              const profit = pricing.profit;
              const marginPercent = pricing.marginPercent
                ? Number(pricing.marginPercent).toFixed(0)
                : null;

              return (
                <tr
                  key={product.id}
                  onClick={(e) => handleRowClick(e, product)}
                  className={`cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors ${
                    isUnpriced ? 'bg-amber-50/20 dark:bg-amber-950/20' : ''
                  }`}
                >
                  {/* Product Title */}
                  <td className="py-2.5 px-3.5 font-semibold text-slate-900 dark:text-slate-100 max-w-xs">
                    <div className="space-y-1">
                      <div className="leading-snug">{product.title}</div>
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        <SupplierBadge
                          supplierId={product.supplierId || product.supplier?.id || 'sumistore'}
                          supplierTitle={product.supplier?.title}
                        />
                        {product.productType && (
                          <ProductTypeBadge productType={product.productType} />
                        )}
                        {product.deliveryType && (
                          <DeliveryTypeBadge deliveryType={product.deliveryType} />
                        )}
                      </div>
                      {product.customTitle && product.customTitle !== product.title && (
                        <div className="text-[11px] text-brand-700 dark:text-brand-400 font-medium flex items-center gap-1">
                          <Tag className="w-3 h-3 text-brand-500" />
                          Tên bot: {product.customTitle}
                        </div>
                      )}
                      {product.supplierPriceChangeNote && (
                        <ActionBadge
                          tone="warning"
                          title={product.supplierPriceChangeNote}
                          maxWidthClass="max-w-[260px]"
                        >
                          {product.supplierPriceChangeNote}
                        </ActionBadge>
                      )}
                    </div>
                  </td>

                  {/* Category */}
                  <td className="py-2.5 px-3.5 align-middle whitespace-nowrap">
                    <CategoryBadge label={product.categoryName} />
                  </td>

                  {/* Supplier Cost (Admin Only) */}
                  <td className="py-2.5 px-3.5 align-middle text-slate-600 dark:text-slate-400 whitespace-nowrap font-medium tabular-nums">
                    {formatCurrencyVnd(cost, 'Chưa xác định')}
                  </td>

                  {/* Sale Price */}
                  <td className="py-2.5 px-3.5 align-middle whitespace-nowrap tabular-nums">
                    {isUnpriced ? (
                      <ActionBadge
                        tone="warning"
                        title="Sản phẩm mới đồng bộ, chưa thiết lập giá bán"
                      >
                        Chưa đặt giá
                      </ActionBadge>
                    ) : (
                      <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                        {formatCurrencyVnd(product.salePriceVnd)}
                      </span>
                    )}
                  </td>

                  {/* Margin */}
                  <td className="py-2.5 px-3.5 align-middle whitespace-nowrap tabular-nums">
                    {isUnpriced ? (
                      <span className="text-slate-400 dark:text-slate-500">—</span>
                    ) : (
                      <span
                        className={`font-semibold text-xs ${
                          profit !== null && profit > 0
                            ? marginPercent !== null && Number(marginPercent) < 15
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-brand-700 dark:text-brand-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {profit === null
                          ? 'Chưa xác định'
                          : `${profit > 0 ? '+' : ''}${formatCurrencyVnd(profit)} (${marginPercent}%)`}
                      </span>
                    )}
                  </td>

                  {/* Supplier Stock */}
                  <td className="py-2.5 px-3.5 align-middle text-center whitespace-nowrap">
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
                  </td>

                  {/* Owner Status */}
                  <td className="py-2.5 px-3.5 align-middle whitespace-nowrap">
                    {isUnpriced ? (
                      <ActionBadge tone="warning" title="Sản phẩm chờ đặt giá trước khi mở bán">
                        Chờ đặt giá
                      </ActionBadge>
                    ) : product.isPublished ? (
                      product.effectiveSellable === false ? (
                        <StatusBadge
                          tone="warning"
                          dot
                          maxWidthClass="max-w-[210px]"
                          title={
                            product.warnings?.includes('TITLE_APPROVAL_REQUIRED')
                              ? 'Cần duyệt tên hiển thị trước khi hiện trên bot'
                              : 'Chủ shop đang bật bán nhưng nguồn hàng tạm dừng hoặc hết'
                          }
                        >
                          {product.warnings?.includes('TITLE_APPROVAL_REQUIRED')
                            ? 'Đang bán (Chưa duyệt tên)'
                            : 'Đang bán (Tạm ngừng do nguồn)'}
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="success" dot title="Đang mở bán trên bot">
                          Đang bán
                        </StatusBadge>
                      )
                    ) : (
                      <StatusBadge tone="neutral" dot title="Chủ shop đã tắt bán">
                        Tắt bán
                      </StatusBadge>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCheckStock(product.id);
                        }}
                        disabled={
                          checkingStockId !== null || isSyncing || mutatingId === product.id
                        }
                        aria-label="Kiểm tra lại tồn kho nguồn"
                        title="Kiểm tra lại tồn kho nguồn"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 transition-colors disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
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
                        aria-label={product.isPublished ? 'Tạm ẩn sản phẩm' : 'Bật bán sản phẩm'}
                        title={product.isPublished ? 'Tạm ẩn gói khỏi bot' : 'Bật bán trên bot'}
                        className={`p-1.5 rounded-lg border transition-colors ${
                          product.isPublished
                            ? 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditDrawer(product);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs transition-colors shadow-xs"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        <span>{isUnpriced ? 'Đặt giá' : 'Sửa giá'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Desktop Pagination Bar */}
      <TablePagination
        page={page}
        totalPages={totalPages}
        totalCount={totalCount}
        itemLabel="sản phẩm"
        onPageChange={setPage}
      />
    </div>
  );
}
