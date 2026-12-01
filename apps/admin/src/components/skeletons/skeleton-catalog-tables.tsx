'use client';

import React from 'react';
import { KpiCardSkeleton, TablePaginationSkeleton } from './skeleton-primitives';

/**
 * 3. PRODUCTS PAGE & TABLE SKELETON
 */
export function ProductsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải danh sách sản phẩm">
      <div className="hidden md:block bg-white/70 dark:bg-slate-900/70 rounded-none border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Tên sản phẩm</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Danh mục</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Giá vốn</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Giá bán</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Lãi gộp (VND / %)</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Nguồn hàng</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Kinh doanh</th>
                <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Tác vụ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {Array.from({ length: rows }).map((_, i) => (
                <tr key={i}>
                  <td className="py-2.5 px-3.5 max-w-[260px] space-y-1.5">
                    <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded-none" />
                    <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <div className="control-icon-compact bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-800" />
                      <div className="control-icon-compact bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-800" />
                      <div className="control-compact w-20 bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-800" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TablePaginationSkeleton variant="attached" />
      </div>

      <div className="grid grid-cols-1 gap-3 md:hidden">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div key={i} className="rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 shadow-none space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1">
                <div className="h-4 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
                <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded-none" />
              </div>
              <div className="skeleton-badge w-16 bg-slate-100 dark:bg-slate-800 shrink-0" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <div className="h-3 w-14 bg-slate-100 dark:bg-slate-800 rounded-none" />
                <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
              </div>
              <div className="space-y-1">
                <div className="h-3 w-16 bg-slate-100 dark:bg-slate-800 rounded-none" />
                <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
              </div>
              <div className="space-y-1">
                <div className="h-3 w-16 bg-slate-100 dark:bg-slate-800 rounded-none" />
                <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
              </div>
              <div className="space-y-1">
                <div className="h-3 w-14 bg-slate-100 dark:bg-slate-800 rounded-none" />
                <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
              </div>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="control flex-1 bg-slate-200 dark:bg-slate-700" />
              <div className="control-icon bg-slate-100 dark:bg-slate-800 shrink-0" />
              <div className="control w-20 bg-slate-100 dark:bg-slate-800 shrink-0" />
            </div>
          </div>
        ))}
        <TablePaginationSkeleton variant="standalone" />
      </div>
    </div>
  );
}

export function ProductsLoadingSkeleton() {
  const tabWidths = ['w-20', 'w-24', 'w-20', 'w-24', 'w-24', 'w-28', 'w-24'];
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>

      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="form-field flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-16 bg-slate-100 dark:bg-slate-800 rounded-none shrink-0" />
            <div className="form-field flex-1 sm:flex-none sm:w-40 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded-none shrink-0" />
            <div className="form-field flex-1 sm:flex-none sm:w-36 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-14 bg-slate-100 dark:bg-slate-800 rounded-none shrink-0" />
            <div className="form-field flex-1 sm:flex-none sm:w-40 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          </div>
        </div>

        <div className="flex overflow-x-auto items-center gap-1.5 pt-2 border-t border-slate-200/60 dark:border-slate-800/80">
          {tabWidths.map((wClass, i) => (
            <div
              key={i}
              className={`control-compact shrink-0 ${wClass} ${
                i === 0 ? 'bg-slate-200 dark:bg-slate-700' : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800'
              }`}
            />
          ))}
        </div>
      </div>

      <div className="h-4 w-56 bg-slate-200/80 dark:bg-slate-700/80 rounded-none" />
      <ProductsTableSkeleton rows={8} />
    </div>
  );
}

/**
 * 6. CUSTOMERS PAGE & TABLE SKELETON
 */
export function CustomersSearchBarSkeleton() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 animate-pulse">
      <div className="form-field min-w-[240px] max-w-sm flex-1 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800" />
      <div className="flex items-center gap-2 justify-between w-full sm:w-auto">
        <div className="form-field w-32 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800" />
        <div className="h-4 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>
    </div>
  );
}

export function CustomersTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="rounded-none bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách khách hàng"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-semibold uppercase text-[10px] tracking-wider whitespace-nowrap">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Khách hàng</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Bảo mật</th>
              <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">Số đơn</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Tổng chi tiêu</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Ngày tạo hồ sơ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-2.5 px-3.5 space-y-1">
                  <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  <div className="h-2.5 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                  <div className="h-4 w-8 bg-slate-200 dark:bg-slate-700 rounded-none mx-auto" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none ml-auto" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TablePaginationSkeleton variant="attached" />
    </div>
  );
}

export function CustomersLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="p-4 rounded-none bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none flex items-center justify-between"
          >
            <div className="space-y-2">
              <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="h-7 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            </div>
            <div className="w-10 h-10 rounded-none bg-slate-100 dark:bg-slate-800 shrink-0" />
          </div>
        ))}
      </div>

      <CustomersTableSkeleton rows={rows} />
    </div>
  );
}

/**
 * 7. DISCOUNTS PAGE & TABLE SKELETON
 */
export function DiscountsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="bg-white/70 dark:bg-slate-900/70 rounded-none border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách mã giảm giá"
    >
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <th scope="col" className="py-3 px-4">Mã giảm giá</th>
              <th scope="col" className="py-3 px-4">Mức giảm</th>
              <th scope="col" className="py-3 px-4">Phạm vi áp dụng</th>
              <th scope="col" className="py-3 px-4">Trạng thái</th>
              <th scope="col" className="py-3 px-4">Chế độ</th>
              <th scope="col" className="py-3 px-4">Thời hạn</th>
              <th scope="col" className="py-3 px-4">Đã dùng / Giới hạn</th>
              <th scope="col" className="py-3 px-4">Phiên bản</th>
              <th scope="col" className="py-3 px-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="skeleton-badge w-16 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-3.5 w-8 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5 ml-auto">
                    <div className="control-icon-compact bg-slate-100 dark:bg-slate-800" />
                    <div className="control-icon-compact bg-slate-100 dark:bg-slate-800" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div key={i} className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="flex items-center gap-2">
              <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
              <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
              <div className="h-7 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
          </div>
        ))}
      </div>

      <TablePaginationSkeleton variant="attached" />
    </div>
  );
}

export function DiscountsLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-5 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải mã giảm giá">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="form-field min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
        <div className="flex items-center gap-2 flex-wrap">
          <div className="form-field w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
          <div className="form-field w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
          <div className="h-4 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
      </div>

      <DiscountsTableSkeleton rows={rows} />
    </div>
  );
}
