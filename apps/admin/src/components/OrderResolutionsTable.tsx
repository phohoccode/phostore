'use client';

import React from 'react';
import { ChevronRight, Clock, AlertCircle } from 'lucide-react';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import { ResolutionStatusBadge, OverdueBadge } from './StatusBadge';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { TablePagination, TablePaginationProps } from './TablePagination';

interface OrderResolutionsTableProps {
  items: AdminOrderResolutionDto[];
  isLoading: boolean;
  onSelectResolution: (item: AdminOrderResolutionDto) => void;
  pagination?: Omit<TablePaginationProps, 'variant'>;
}

export function OrderResolutionsTable({
  items,
  isLoading,
  onSelectResolution,
  pagination,
}: OrderResolutionsTableProps) {
  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-subtle overflow-hidden">
        <div className="divide-y divide-slate-100">
          {[...Array(5)].map((_, idx) => (
            <div key={idx} className="p-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-4 w-28 bg-slate-200 rounded" />
                <div className="h-3 w-44 bg-slate-100 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-200 rounded-full" />
              <div className="h-4 w-20 bg-slate-200 rounded" />
              <div className="h-8 w-16 bg-slate-100 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-subtle p-8 text-center">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
          <Clock className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-semibold text-slate-800">Không có đơn cần xử lý</h3>
        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
          Hiện tại không có đơn hàng nào ở trạng thái cần giải quyết hoặc chờ đối soát theo bộ lọc đã chọn.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-subtle overflow-hidden">
      {/* Desktop Table View */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[700px] text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Số tiền đã trả</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời điểm</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Trạng thái xử lý</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {items.map((item) => {
              const productTitle = item.productTitle ?? 'Sản phẩm chưa xác định';
              const paidAmount = item.capturedAmountVnd;

              return (
                <tr
                  key={item.orderId}
                  onClick={() => onSelectResolution(item)}
                  className="hover:bg-slate-50/80 cursor-pointer transition-colors group"
                >
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <span className="font-mono font-bold text-slate-900 group-hover:text-brand-600 transition-colors">
                      {item.publicCode}
                    </span>
                    {item.revision != null && (
                      <span className="ml-1.5 text-[10px] text-slate-400 font-mono">
                        v{item.revision}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3.5 font-medium text-slate-800 max-w-[200px] truncate" title={productTitle}>
                    {productTitle}
                  </td>
                  <td className="py-2.5 px-3.5 font-bold text-slate-900 whitespace-nowrap tabular-nums">
                    {formatCurrencyVnd(paidAmount, 'Chưa xác minh')}
                  </td>
                  <td className="py-2.5 px-3.5 text-slate-500 whitespace-nowrap tabular-nums">
                    {formatShortDateTimeVi(item.lastUpdatedAt)}
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <ResolutionStatusBadge status={item.resolutionState} />
                      {item.slaOverdue && <OverdueBadge />}
                    </div>
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectResolution(item);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-xs text-xs"
                    >
                      <span>Xử lý</span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Card View */}
      <div className="md:hidden divide-y divide-slate-100">
        {items.map((item) => {
          const productTitle = item.productTitle ?? '\u0053\u1ea3n ph\u1ea9m ch\u01b0a x\u00e1c đ\u1ecbnh';
          const paidAmount = item.capturedAmountVnd;

          return (
            <div
              key={item.orderId}
              onClick={() => onSelectResolution(item)}
              className="p-4 space-y-3 cursor-pointer hover:bg-slate-50/60 active:bg-slate-100/60 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {item.publicCode}
                  </span>
                  {item.revision != null && (
                    <span className="text-[10px] text-slate-400 font-mono">
                      v{item.revision}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
                  <ResolutionStatusBadge status={item.resolutionState} />
                  {item.slaOverdue && <OverdueBadge />}
                </div>
              </div>

              <div className="text-xs text-slate-700 font-medium truncate" title={productTitle}>
                {productTitle}
              </div>

              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-50">
                <div>
                  <span className="text-slate-400 text-[11px] block">Đã thanh toán:</span>
                  <span className="font-bold text-slate-900">{formatCurrencyVnd(paidAmount, 'Chưa xác minh')}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 text-[11px] block">Cập nhật:</span>
                  <span className="text-slate-600">{formatShortDateTimeVi(item.lastUpdatedAt)}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectResolution(item);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs inline-flex items-center gap-1"
                >
                  <span>Xử lý</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {pagination && <TablePagination {...pagination} variant="attached" />}
    </div>
  );
}

