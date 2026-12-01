'use client';

import React from 'react';
import { Lock, Layers, FileText, Mail, Timer, Users } from 'lucide-react';
import type { AdminProduct } from '@/types/dashboard-view';
import { formatCurrencyVnd, formatDateTimeVi } from '@/lib/formatters';
import {
  SupplierStockBadge,
  SupplierBadge,
  ProductTypeBadge,
  DeliveryTypeBadge,
  StatusBadge,
} from './StatusBadge';

export function ProductSupplierSections({ product }: { product: AdminProduct }) {
  const supplierLabel =
    product.supplierId === 'vuavia'
      ? 'Vuavia'
      : product.supplierId === 'canboso'
        ? 'CanBoSo'
        : 'SumiStore';

  const isStale =
    product.warnings?.includes('SUPPLIER_DATA_STALE') ||
    Boolean(
      product.supplierAvailability?.checkedAt &&
        product.lastSyncedAt &&
        Date.parse(product.supplierAvailability.checkedAt) >= Date.parse(product.lastSyncedAt) &&
        product.supplierAvailability.freshness === 'STALE',
    );

  const stockStatus =
    product.stockStatus ??
    (product.availableStock === 0
      ? 'OUT_OF_STOCK'
      : product.availableStock !== null
        ? 'IN_STOCK'
        : 'UNKNOWN');

  return (
    <>
      {/* Supplier Cost Reference Box (Admin Only) */}
      <div className="p-3.5 rounded-none bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
            <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
            <span>Giá vốn nhập từ {supplierLabel}:</span>
          </span>
          <span className="font-bold text-slate-900 dark:text-slate-100 shrink-0">
            {formatCurrencyVnd(product.supplierCostVnd, 'Chưa xác định')}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800 gap-2">
          <span className="text-slate-500 dark:text-slate-400">Tồn kho khả dụng từ nguồn:</span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {product.availableStock !== null ? `${product.availableStock} sản phẩm` : 'Chưa xác minh'}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800 gap-2">
          <span className="text-slate-500 dark:text-slate-400">Trạng thái nguồn hàng:</span>
          <SupplierStockBadge
            stale={isStale}
            status={stockStatus}
            availableStock={product.availableStock}
            checkedAt={product.supplierAvailability?.checkedAt || product.lastSyncedAt}
            reason={product.supplierAvailability?.reason}
          />
        </div>
        {product.lastSyncedAt && (
          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500">
            <span>Cập nhật nguồn lúc:</span>
            <span>{formatDateTimeVi(product.lastSyncedAt)}</span>
          </div>
        )}
      </div>

      {/* Multi-Supplier Info & Purchase Requirements Section */}
      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
            Nguồn hàng & Định dạng gói
          </span>
          <SupplierBadge
            supplierId={product.supplierId || product.supplier?.id || 'sumistore'}
            supplierTitle={product.supplier?.title}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <span className="text-slate-400 dark:text-slate-500 text-[11px] block">
              Loại sản phẩm:
            </span>
            <div className="mt-0.5">
              <ProductTypeBadge productType={product.productType} />
            </div>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 text-[11px] block">
              Mã bên nhà cung cấp:
            </span>
            <span className="font-mono text-slate-700 dark:text-slate-300 text-xs font-medium truncate block mt-0.5">
              {product.supplier?.externalId || '—'}
            </span>
          </div>
          {product.deliveryType && (
            <div className="col-span-2 pt-1 border-t border-slate-100 dark:border-slate-800/60">
              <span className="text-slate-400 dark:text-slate-500 text-[11px] block">
                Hình thức giao nguồn:
              </span>
              <div className="mt-0.5">
                <DeliveryTypeBadge deliveryType={product.deliveryType} />
              </div>
            </div>
          )}
        </div>
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <span className="text-slate-400 dark:text-slate-500 text-[11px] block mb-1">
            Yêu cầu thu thập từ khách:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {product.purchaseRequirements?.customerEmail && (
              <StatusBadge tone="info" icon={<Mail aria-hidden="true" className="w-3 h-3" />}>
                Email nhận hàng
              </StatusBadge>
            )}
            {product.purchaseRequirements?.slotMonths && (
              <StatusBadge tone="warning" icon={<Timer aria-hidden="true" className="w-3 h-3" />}>
                Số tháng ({product.purchaseRequirements.allowedMonths?.join(', ') || '1'}m)
              </StatusBadge>
            )}
            {product.purchaseRequirements?.customerAccounts && (
              <StatusBadge tone="purple" icon={<Users aria-hidden="true" className="w-3 h-3" />}>
                Danh sách tài khoản
              </StatusBadge>
            )}
            {!product.purchaseRequirements?.customerEmail &&
              !product.purchaseRequirements?.slotMonths &&
              !product.purchaseRequirements?.customerAccounts && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                  {product.supplierId === 'vuavia'
                    ? 'Sản phẩm tiêu chuẩn, không yêu cầu thông tin phụ trợ'
                    : 'Không yêu cầu thông tin phụ (Giao hàng tự động)'}
                </span>
              )}
          </div>
        </div>
        <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-normal pt-1 border-t border-slate-50 dark:border-slate-800">
          Thông tin từ nhà cung cấp (chỉ xem) và được đồng bộ tự động.
        </p>
      </div>

      {(product.usageInstructions || product.warrantyPolicy) && (
        <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5 text-xs">
          <span className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 text-[11px]">
            <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            Chính sách & Hướng dẫn từ nguồn
          </span>
          {product.usageInstructions && (
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                Hướng dẫn sử dụng:
              </span>
              <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-slate-50/80 dark:bg-slate-800/50 border-l-2 border-slate-300 dark:border-slate-600 p-2.5 rounded-none leading-relaxed font-sans">
                {product.usageInstructions}
              </p>
            </div>
          )}
          {product.warrantyPolicy && (
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block">
                Chính sách bảo hành:
              </span>
              <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-slate-50/80 dark:bg-slate-800/50 border-l-2 border-slate-300 dark:border-slate-600 p-2.5 rounded-none leading-relaxed font-sans">
                {product.warrantyPolicy}
              </p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
