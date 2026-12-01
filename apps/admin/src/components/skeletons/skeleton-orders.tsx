'use client';

import React from 'react';
import { RevenueTimelineSkeleton, TablePaginationSkeleton } from './skeleton-primitives';

/**
 * Matches OrdersTable desktop table + mobile cards + pagination.
 */
export function OrdersTableSkeleton({
  rows = 8,
  showPagination = true,
}: {
  rows?: number;
  showPagination?: boolean;
}) {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải danh sách đơn hàng">
      <div className="hidden md:block bg-white/70 dark:bg-slate-900/70 rounded-none border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Kênh</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Khách hàng</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
                <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">SL</th>
                <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Số tiền</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Trạng thái</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
                <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {Array.from({ length: rows }).map((_, i) => (
                <tr key={i}>
                  <td className="py-2.5 px-3.5 whitespace-nowrap space-y-1">
                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                    <div className="h-2.5 w-16 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5">
                    <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 text-center">
                    <div className="h-4 w-6 bg-slate-200 dark:bg-slate-700 rounded-none mx-auto" />
                  </td>
                  <td className="py-2.5 px-3.5 text-right">
                    <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none ml-auto" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <div className="h-4 w-12 bg-slate-100 dark:bg-slate-800 rounded-none ml-auto" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {showPagination && <TablePaginationSkeleton variant="attached" />}
      </div>

      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 5) }).map((_, i) => (
          <div key={i} className="rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 shadow-none space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                <div className="skeleton-badge w-16 bg-slate-100 dark:bg-slate-800" />
              </div>
              <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="space-y-1">
              <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="h-4 w-16 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
          </div>
        ))}
        {showPagination && <TablePaginationSkeleton variant="standalone" />}
      </div>
    </div>
  );
}

/**
 * 1. DASHBOARD OVERVIEW SKELETON
 */
export function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải tổng quan">
      <div className="rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0] dark:divide-slate-800">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
            </div>
            <div className="h-7 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="h-8 w-52 rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800" />
        <div className="h-8 w-40 rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-5">
          <RevenueTimelineSkeleton />

          <section
            aria-label="Đơn hàng mới nhất"
            className="rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="h-4 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
                <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
              </div>
              <div className="h-4 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
            <div className="p-4">
              <OrdersTableSkeleton rows={5} showPagination={false} />
            </div>
          </section>
        </div>

        <section
          aria-label="Ví nhà cung cấp"
          className="lg:col-span-4 rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden"
        >
          <div className="px-5 py-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-800 gap-3">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
            </div>
            <div className="h-4 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>

          <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="px-4 py-3.5 sm:px-5 flex items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </div>
                <div className="space-y-1 text-right shrink-0">
                  <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none ml-auto" />
                  <div className="h-5 w-16 bg-slate-100 dark:bg-slate-800 rounded-none ml-auto" />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Matches OrderResolutionsTable desktop + mobile divide-y card.
 */
export function OrderResolutionsTableSkeleton({
  rows = 5,
  showPagination = true,
}: {
  rows?: number;
  showPagination?: boolean;
}) {
  return (
    <div
      className="bg-white/70 dark:bg-slate-900/70 rounded-none border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải đơn cần xử lý"
    >
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[700px] text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Số tiền đã trả</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời điểm</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Trạng thái xử lý</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5">
                  <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="skeleton-badge w-28 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="control-compact w-16 bg-slate-100 dark:bg-slate-800 ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div key={i} className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="flex items-center justify-between pt-2 border-t border-slate-50 dark:border-slate-800/60">
              <div className="space-y-1">
                <div className="h-2.5 w-16 bg-slate-100 dark:bg-slate-800 rounded-none" />
                <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
              </div>
              <div className="space-y-1 text-right">
                <div className="h-2.5 w-14 bg-slate-100 dark:bg-slate-800 rounded-none ml-auto" />
                <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
              </div>
              <div className="control-compact w-16 bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
        ))}
      </div>

      {showPagination && <TablePaginationSkeleton variant="attached" />}
    </div>
  );
}

export function OrdersLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  const pillWidths = ['w-16', 'w-24', 'w-28', 'w-24', 'w-20', 'w-24', 'w-20', 'w-20', 'w-24'];
  return (
    <div className="space-y-5 animate-pulse">
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        <div className="control-compact w-36 bg-slate-200 dark:bg-slate-700 shrink-0" />
        <div className="control-compact w-48 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800 shrink-0" />
      </div>

      <div className="space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
            <div className="form-field w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
            <div className="flex items-center gap-2 justify-between flex-wrap">
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-none shrink-0">
                <div className="control-compact w-20 bg-white dark:bg-slate-700" />
                <div className="control-compact w-28 bg-slate-200/60 dark:bg-slate-700/50" />
              </div>
              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                <div className="form-field w-40 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
                <div className="form-field w-36 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <div className="hidden sm:block h-3.5 w-16 bg-slate-100 dark:bg-slate-800 rounded-none shrink-0 mr-1" />
            {pillWidths.map((wClass, i) => (
              <div
                key={i}
                className={`control-compact shrink-0 ${wClass} ${
                  i === 0 ? 'bg-slate-200 dark:bg-slate-700' : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800'
                }`}
              />
            ))}
          </div>
        </div>

        <OrdersTableSkeleton rows={rows} />
      </div>
    </div>
  );
}
