'use client';

import React from 'react';

/**
 * Shared PageHeader skeleton matching PageHeader spacing and control heights (`pb-2 sm:pb-3`, `h-7` heading + subtitle, `h-9` action buttons).
 */
export function PageHeaderSkeleton({
  hasBadge = false,
  actionWidths = ['w-24'],
}: {
  hasBadge?: boolean;
  actionWidths?: string[];
}) {
  return (
    <div
      className="space-y-1.5 pb-2 sm:pb-3 animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải tiêu đề trang"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="h-7 w-48 max-w-full sm:w-56 bg-slate-200 dark:bg-slate-700 rounded-lg" />
            {hasBadge && <div className="h-5 w-28 bg-slate-100 dark:bg-slate-800 rounded-full shrink-0" />}
            <div className="hidden sm:block h-4 w-64 bg-slate-100 dark:bg-slate-800 rounded sm:border-l sm:border-slate-200 dark:border-slate-800 sm:pl-2.5" />
          </div>
          <div className="sm:hidden h-3.5 w-52 max-w-full bg-slate-100 dark:bg-slate-800 rounded mt-1" />
        </div>

        {actionWidths.length > 0 && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {actionWidths.map((widthClass, idx) => (
              <div
                key={idx}
                className={`h-9 ${widthClass} rounded-xl ${
                  idx === actionWidths.length - 1 && actionWidths.length > 1
                    ? 'bg-slate-200 dark:bg-slate-700'
                    : 'bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Shared KPI Card skeleton matching KpiCard.tsx (`p-4 sm:p-5`, uppercase label, `h-7 sm:h-8` value, `w-9 h-9` icon, bordered footer).
 */
export function KpiCardSkeleton() {
  return (
    <div className="rounded-2xl p-4 sm:p-5 border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-7 sm:h-8 w-28 bg-slate-200 dark:bg-slate-700 rounded-lg" />
        </div>
        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0" />
      </div>
      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
        <div className="h-3 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
      </div>
    </div>
  );
}

/**
 * Shared TablePagination skeleton matching TablePagination.tsx (`attached` or `standalone`).
 */
export function TablePaginationSkeleton({
  variant = 'attached',
}: {
  variant?: 'attached' | 'standalone';
}) {
  const containerClass =
    variant === 'attached'
      ? 'p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2 text-xs'
      : 'px-4 py-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-2 text-xs shadow-none';

  return (
    <div className={containerClass}>
      <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
      <div className="flex items-center gap-2 ml-auto">
        <div className="h-8 w-20 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl" />
        <div className="h-8 w-20 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Shared chart body skeleton matching RevenueChart (`h-72 w-full pt-4`).
 */
export function RevenueChartBodySkeleton() {
  const barHeights = ['h-24', 'h-36', 'h-28', 'h-44', 'h-32', 'h-48', 'h-40'];

  return (
    <div
      className="h-72 w-full pt-4 animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải biểu đồ doanh thu"
    >
      <div className="h-full w-full rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-4 flex flex-col justify-between">
        <div className="flex-1 flex items-end justify-between gap-3 pt-4 pb-2 px-2 border-b border-slate-200/70 dark:border-slate-800">
          {barHeights.map((hClass, idx) => (
            <div key={idx} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
              <div className={`w-full max-w-[36px] ${hClass} bg-slate-200/80 dark:bg-slate-700/80 rounded-t-lg`} />
            </div>
          ))}
        </div>
        <div className="pt-2.5 flex items-center justify-between gap-2 px-2">
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className="h-2.5 w-8 bg-slate-200/80 dark:bg-slate-700/80 rounded" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Shared RevenueTimeline skeleton matching RevenueTimeline.tsx (`pb-2 border-b` header + `h-72 w-full pt-4` chart).
 */
export function RevenueTimelineSkeleton({ includeWrapper = true }: { includeWrapper?: boolean }) {
  const body = (
    <div className="animate-pulse">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
        <div className="space-y-1.5">
          <div className="h-4 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-3 w-56 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="h-8 w-28 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl shrink-0" />
      </div>

      <RevenueChartBodySkeleton />
    </div>
  );

  if (!includeWrapper) {
    return body;
  }

  return (
    <section className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none p-5">
      {body}
    </section>
  );
}

/**
 * Basic KPI card skeleton
 */
export function LoadingSkeletonCard() {
  return (
    <div className="animate-pulse">
      <KpiCardSkeleton />
    </div>
  );
}

/**
 * Basic Table skeleton
 */
export function LoadingSkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none overflow-hidden p-4 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="h-5 w-40 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" />
        <div className="h-8 w-32 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between py-3 border-b border-slate-50 dark:border-slate-800/60 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0" />
            <div className="space-y-1.5">
              <div className="h-4 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          </div>
          <div className="h-6 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
          <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-8 w-16 bg-slate-100 dark:bg-slate-800 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

/**
 * 1. DASHBOARD OVERVIEW SKELETON
 * Exact 1:1 match with `/` (`app/page.tsx`):
 * - 4 Top KPI cards
 * - Operational Alerts Card (`Cần xử lý vận hành`, 3 columns)
 * - 2-Column Middle Section (`Doanh thu & Giá vốn hôm nay` + `Trạng thái Vận hành`)
 * - RevenueTimeline chart section
 * - Recent Orders section (5 rows without pagination)
 */
export function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải tổng quan">
      {/* 4 Core KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>

      {/* 1. Cần xử lý vận hành (Flat Section, không lồng card) */}
      <section aria-label="Cần xử lý vận hành" className="space-y-3">
        <div className="flex items-center justify-between pb-1 border-b border-slate-200/60 dark:border-slate-800/80 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 shrink-0" />
            <div className="h-4 w-32 sm:w-36 bg-slate-200 dark:bg-slate-700 rounded" />
          </div>
          <div className="h-3 w-28 sm:w-40 bg-slate-100 dark:bg-slate-800 rounded shrink-0 hidden sm:inline" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="p-4 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none flex flex-col justify-between min-h-[96px] gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 shrink-0" />
              </div>
              <div className="my-1.5 flex items-baseline justify-between gap-2">
                <div className="h-6 w-20 bg-slate-200 dark:bg-slate-700 rounded-md" />
                <div className="h-4 w-14 bg-slate-100 dark:bg-slate-800 rounded-full shrink-0" />
              </div>
              <div className="h-3 w-40 max-w-full bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      </section>

      {/* 2. Doanh thu & Giá vốn hôm nay (Flat Section, không lồng card) */}
      <section aria-label="Doanh thu & Giá vốn hôm nay" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-200/60 dark:border-slate-800/80">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 shrink-0" />
            <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
          </div>
          <div className="h-3 w-72 max-w-full bg-slate-100 dark:bg-slate-800 rounded hidden sm:inline" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className={`p-4 rounded-xl bg-white/70 dark:bg-slate-900/70 border space-y-1 shadow-none ${
                i === 2
                  ? 'border-emerald-200/70 dark:border-emerald-900/40'
                  : 'border-slate-200/70 dark:border-slate-800'
              }`}
            >
              <div
                className={`h-3 w-28 rounded ${i === 2 ? 'bg-emerald-200/70 dark:bg-emerald-800/60' : 'bg-slate-200 dark:bg-slate-700'}`}
              />
              <div
                className={`h-6 sm:h-7 w-24 rounded ${i === 2 ? 'bg-emerald-300/60 dark:bg-emerald-700/60' : 'bg-slate-200 dark:bg-slate-700'}`}
              />
              <div
                className={`h-2.5 w-36 max-w-full rounded ${
                  i === 2 ? 'bg-emerald-200/50 dark:bg-emerald-900/40' : 'bg-slate-100 dark:bg-slate-800'
                }`}
              />
            </div>
          ))}
        </div>
      </section>

      {/* 3. Compact Operational Status Bar Skeleton (Full Width) */}
      <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 shrink-0" />
          <div className="h-4 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="h-7 w-36 bg-slate-100 dark:bg-slate-800 rounded-full" />
          <div className="h-7 w-44 bg-slate-100 dark:bg-slate-800 rounded-full" />
          <div className="h-6 w-28 bg-slate-100 dark:bg-slate-800 rounded-lg" />
        </div>
      </div>

      {/* 4. Supplier Wallets Table Skeleton (Full Width) */}
      <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
        <div className="p-4 sm:px-5 sm:py-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 gap-3">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 shrink-0" />
            <div className="h-4 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
          </div>
          <div className="h-4 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                <th className="py-2.5 px-4"><div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded" /></th>
                <th className="py-2.5 px-4 text-right"><div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded ml-auto" /></th>
                <th className="py-2.5 px-4"><div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded" /></th>
                <th className="py-2.5 px-4 text-right"><div className="h-3 w-16 bg-slate-200 dark:bg-slate-700 rounded ml-auto" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {Array.from({ length: 3 }).map((_, i) => (
                <tr key={i}>
                  <td className="py-3 px-4"><div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded" /></td>
                  <td className="py-3 px-4 text-right"><div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded ml-auto" /></td>
                  <td className="py-3 px-4"><div className="h-3 w-32 bg-slate-100 dark:bg-slate-800 rounded" /></td>
                  <td className="py-3 px-4 text-right"><div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full ml-auto" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile 2-tier rows */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div className="flex items-center justify-between">
                <div className="h-3 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Revenue Timeline Chart */}
      <RevenueTimelineSkeleton />

      {/* Recent Orders Section (Flat Section, không lồng card) */}
      <section aria-label="Đơn hàng mới nhất" className="space-y-3">
        <div className="flex items-center justify-between pb-1">
          <div className="space-y-1">
            <div className="h-4 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
          <div className="h-4 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <OrdersTableSkeleton rows={5} showPagination={false} />
      </section>
    </div>
  );
}

/**
 * 2. ORDERS PAGE & TABLE SKELETON
 * Matches OrdersTable desktop table (`py-2.5 px-3.5`, `min-w-[700px]`, 8 columns) + mobile cards + pagination.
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
      {/* Desktop Table View */}
      <div className="hidden md:block bg-white/70 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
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
                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-2.5 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5">
                    <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5 text-center">
                    <div className="h-4 w-6 bg-slate-200 dark:bg-slate-700 rounded mx-auto" />
                  </td>
                  <td className="py-2.5 px-3.5 text-right">
                    <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded ml-auto" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <div className="h-4 w-12 bg-slate-100 dark:bg-slate-800 rounded ml-auto" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {showPagination && <TablePaginationSkeleton variant="attached" />}
      </div>

      {/* Mobile Card Skeleton */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 5) }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 shadow-none space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
            </div>
            <div className="space-y-1">
              <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-4 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          </div>
        ))}
        {showPagination && <TablePaginationSkeleton variant="standalone" />}
      </div>
    </div>
  );
}

/**
 * Matches OrderResolutionsTable desktop table (`py-2.5 px-3.5`, `min-w-[700px]`, 6 columns) + mobile divide-y card.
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
      className="bg-white/70 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải đơn cần xử lý"
    >
      {/* Desktop Table View */}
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
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-2.5 px-3.5">
                  <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-5 w-28 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-7 w-16 bg-slate-100 dark:bg-slate-800 rounded-xl ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Card View */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div key={i} className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
            </div>
            <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="flex items-center justify-between pt-2 border-t border-slate-50 dark:border-slate-800/60">
              <div className="space-y-1">
                <div className="h-2.5 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="space-y-1 text-right">
                <div className="h-2.5 w-14 bg-slate-100 dark:bg-slate-800 rounded ml-auto" />
                <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="h-7 w-16 bg-slate-100 dark:bg-slate-800 rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      {showPagination && <TablePaginationSkeleton variant="attached" />}
    </div>
  );
}

export function OrdersLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-5 animate-pulse">
      {/* Navigation Tabs matching orders/page.tsx */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        <div className="h-9 w-36 bg-slate-200 dark:bg-slate-700 rounded-xl shrink-0" />
        <div className="h-9 w-48 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl shrink-0" />
      </div>

      {/* Filters + Table matching OrdersTable */}
      <div className="space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            <div className="h-9 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl" />
            <div className="h-9 w-full sm:w-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl" />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className={`h-8 rounded-xl shrink-0 ${
                  i === 0 ? 'w-16 bg-slate-200 dark:bg-slate-700' : 'w-24 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800'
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

/**
 * 3. PRODUCTS PAGE & TABLE SKELETON
 * Matches Products 4 KPI cards (`grid-cols-2 lg:grid-cols-4`) + Search/Category/Sort + 7 Status Tabs + Results counter + 8-col Table + Mobile Cards + Pagination
 */
export function ProductsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải danh sách sản phẩm">
      {/* Desktop Table View */}
      <div className="hidden md:block bg-white/70 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Tên sản phẩm</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Danh mục</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Giá vốn</th>
                <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Giá bán Bot</th>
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
                    <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-md" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
                  </td>
                  <td className="py-2.5 px-3.5 whitespace-nowrap">
                    <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-800" />
                      <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-800" />
                      <div className="h-7 w-20 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-800" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TablePaginationSkeleton variant="attached" />
      </div>

      {/* Mobile Card Skeleton */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 shadow-none space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1">
                <div className="h-4 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="h-5 w-16 bg-slate-100 dark:bg-slate-800 rounded-full shrink-0" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <div className="h-3 w-14 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="space-y-1">
                <div className="h-3 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="space-y-1">
                <div className="h-3 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div className="space-y-1">
                <div className="h-3 w-14 bg-slate-100 dark:bg-slate-800 rounded" />
                <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="h-8 flex-1 bg-slate-200 dark:bg-slate-700 rounded-xl" />
              <div className="h-8 w-8 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0" />
              <div className="h-8 w-20 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0" />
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
      {/* 4 Product KPI Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>

      {/* Filter, Search Bar & 7 Status Tabs (Inline Toolbar) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="h-9 flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-16 bg-slate-100 dark:bg-slate-800 rounded shrink-0" />
            <div className="h-9 w-full sm:w-44 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-14 bg-slate-100 dark:bg-slate-800 rounded shrink-0" />
            <div className="h-9 w-full sm:w-40 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {tabWidths.map((wClass, i) => (
            <div
              key={i}
              className={`h-9 ${wClass} rounded-xl ${
                i === 0 ? 'bg-slate-200 dark:bg-slate-700' : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Results count indicator */}
      <div className="h-4 w-56 bg-slate-200/80 dark:bg-slate-700/80 rounded" />

      {/* Product Table Skeleton */}
      <ProductsTableSkeleton rows={8} />
    </div>
  );
}

/**
 * 4. PAYMENTS PAGE & TABLE SKELETON
 * Matches `/admin/payments` (`app/payments/page.tsx`):
 * - 4 KPI cards (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`)
 * - Filter/Tabs/Search container (`p-3.5 rounded-2xl`)
 * - Single `overflow-x-auto` 7-column Table (`min-w-[700px]`, `py-2.5 px-3.5`) + attached TablePagination
 */
export function PaymentsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách thanh toán"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200/70 dark:border-slate-800 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">payOS Order</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Số tiền</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Trạng thái</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-2.5 px-3.5">
                  <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded ml-auto" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-14 bg-slate-100 dark:bg-slate-800 rounded ml-auto" />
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

export function PaymentsLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>

      {/* Filters, Tabs & Search Container (Inline Toolbar) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <div className="h-8 w-24 bg-white dark:bg-slate-900 rounded-lg shadow-xs" />
            <div className="h-8 w-36 bg-slate-200/60 dark:bg-slate-700/60 rounded-lg" />
          </div>
          <div className="h-4 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="h-9 min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
          <div className="h-9 w-full sm:w-44 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
        </div>
      </div>

      {/* Table Skeleton */}
      <PaymentsTableSkeleton rows={8} />
    </div>
  );
}

/**
 * 5. FULFILLMENT PAGE & TABLE SKELETON
 * Matches `/admin/fulfillment` (`app/fulfillment/page.tsx`):
 * - 4 KPI cards (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`)
 * - Filter/Tabs/Search container (`p-3.5 rounded-2xl`)
 * - Single `overflow-x-auto` 7-column Table (`min-w-[680px]`, `py-2.5 px-3.5`) + attached TablePagination
 */
export function FulfillmentTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách vận hành đơn"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200/70 dark:border-slate-800 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
              <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">SL</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mua từ nguồn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Giao hàng</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-2.5 px-3.5">
                  <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-2.5 px-3.5 text-center">
                  <div className="h-4 w-6 bg-slate-200 dark:bg-slate-700 rounded mx-auto" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-5 w-28 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-14 bg-slate-100 dark:bg-slate-800 rounded ml-auto" />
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

export function FulfillmentLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>

      {/* Filters, Tabs & Search Container (Inline Toolbar) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <div className="h-8 w-36 bg-white dark:bg-slate-900 rounded-lg shadow-xs" />
            <div className="h-8 w-40 bg-slate-200/60 dark:bg-slate-700/60 rounded-lg" />
          </div>
          <div className="h-4 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="h-9 min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
          <div className="h-9 w-full sm:w-44 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
        </div>
      </div>

      {/* Table Skeleton */}
      <FulfillmentTableSkeleton rows={8} />
    </div>
  );
}

/**
 * 6. CUSTOMERS PAGE & TABLE SKELETON
 * Matches `/admin/customers` (`app/customers/page.tsx`):
 * - 2 Quick Metric Cards (`grid-cols-1 sm:grid-cols-2 gap-3.5`)
 * - Single `overflow-x-auto` 5-column Table (`min-w-[560px]`, `py-2.5 px-3.5`) + attached TablePagination
 */
export function CustomersSearchBarSkeleton() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 animate-pulse">
      <div className="h-9 min-w-[240px] max-w-md flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl" />
      <div className="h-4 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
    </div>
  );
}

export function CustomersTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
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
                  <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="h-2.5 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                  <div className="h-4 w-8 bg-slate-200 dark:bg-slate-700 rounded mx-auto" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded ml-auto" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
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
      {/* Quick Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="p-4 rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none flex items-center justify-between"
          >
            <div className="space-y-2">
              <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-7 w-24 bg-slate-200 dark:bg-slate-700 rounded-lg" />
            </div>
            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0" />
          </div>
        ))}
      </div>

      {/* Customers Table */}
      <CustomersTableSkeleton rows={rows} />
    </div>
  );
}

/**
 * 7. DISCOUNTS PAGE & TABLE SKELETON
 * Matches `/admin/discounts` (Search & Filter toolbar + 9-column table + pagination)
 */
export function DiscountsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="bg-white/70 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách mã giảm giá"
    >
      {/* Desktop Table View */}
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
                  <div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-5 w-16 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="h-3.5 w-8 bg-slate-100 dark:bg-slate-800 rounded" />
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5 ml-auto">
                    <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800" />
                    <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile/Tablet Stacked List */}
      <div className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div key={i} className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
            </div>
            <div className="flex items-center gap-2">
              <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
              <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-7 w-20 bg-slate-100 dark:bg-slate-800 rounded-lg" />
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
      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-9 min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg" />
        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-9 w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg" />
          <div className="h-9 w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg" />
          <div className="h-4 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
      </div>

      {/* Content Table */}
      <DiscountsTableSkeleton rows={rows} />
    </div>
  );
}

/**
 * 8. ANNOUNCEMENTS ADMIN PAGE & TABLE SKELETON
 * Matches `/admin/announcements` (Search & Filter toolbar + 8-column table + pagination)
 */
export function AnnouncementsAdminTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="space-y-4 animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách thông báo quản trị"
    >
      {/* Desktop Table View */}
      <div className="hidden md:block bg-white/70 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <th scope="col" className="px-4 py-3">Tiêu đề & Nội dung</th>
                <th scope="col" className="px-4 py-3">Phân loại</th>
                <th scope="col" className="px-4 py-3">Vị trí</th>
                <th scope="col" className="px-4 py-3">Trạng thái</th>
                <th scope="col" className="px-4 py-3">Thứ tự</th>
                <th scope="col" className="px-4 py-3">Thời gian</th>
                <th scope="col" className="px-4 py-3">Bản sửa</th>
                <th scope="col" className="px-4 py-3 text-right">Tác vụ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700">
              {Array.from({ length: rows }).map((_, i) => (
                <tr key={i}>
                  <td className="px-4 py-3.5 max-w-[280px] space-y-1">
                    <div className="h-4 w-48 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-3 w-56 bg-slate-100 dark:bg-slate-800 rounded" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="h-5 w-16 bg-slate-100 dark:bg-slate-800 rounded-full" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-6 bg-slate-200 dark:bg-slate-700 rounded" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap space-y-1">
                    <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
                    <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-8 bg-slate-100 dark:bg-slate-800 rounded" />
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 ml-auto">
                      <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800" />
                      <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <TablePaginationSkeleton variant="attached" />
      </div>

      {/* Mobile Stacked Card View */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div
            key={i}
            className="p-4 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
            </div>
            <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded" />
            <div className="h-2.5 w-3/4 bg-slate-100 dark:bg-slate-800 rounded" />
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="h-5 w-16 bg-slate-100 dark:bg-slate-800 rounded-full" />
              <div className="h-7 w-20 bg-slate-100 dark:bg-slate-800 rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      <div className="md:hidden">
        <TablePaginationSkeleton variant="standalone" />
      </div>
    </div>
  );
}

export function AnnouncementsAdminLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-5 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải thông báo quản trị">
      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-9 min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg" />
        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-9 w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg" />
          <div className="h-9 w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg" />
          <div className="h-4 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
      </div>

      {/* Content Table */}
      <AnnouncementsAdminTableSkeleton rows={rows} />
    </div>
  );
}

/**
 * 7. WALLET PAGE SKELETON
 * Matches 3-Column Compact Overview Grid (SumiStore, CanBoSo, Vuavia)
 */
export function WalletLoadingSkeleton() {
  return (
    <div
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6 items-stretch animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách ví nhà cung cấp"
    >
      {Array.from({ length: 3 }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-5 shadow-none space-y-4 h-full flex flex-col justify-between"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="h-5 w-20 bg-slate-200 dark:bg-slate-700 rounded-full" />
          </div>

          <div className="space-y-1.5 py-1">
            <div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-8 w-44 bg-slate-200 dark:bg-slate-700 rounded-lg" />
          </div>

          <div className="h-4 w-48 bg-slate-100 dark:bg-slate-800/60 rounded" />

          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center justify-between">
            <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800/60 rounded" />
            <div className="h-8 w-24 bg-slate-200 dark:bg-slate-700 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * 8. SETTINGS PAGE SKELETON
 * Matches `/admin/settings`:
 * - Tabs bar (`Tham số Hệ thống` | `Nội dung Bot Telegram`)
 * - Security notice banner (`p-3.5 rounded-xl`)
 * - Feature flags card (`rounded-xl divide-y`: 5 status rows + 1 select row + scheduler status strip + freshness row)
 * - Save footer bar (`Cập nhật lần cuối` + `Lưu cấu hình`)
 * - PWA install section card (`rounded-xl p-4 sm:p-5`)
 */
export function SettingsTabsSkeleton({
  activeTab = 'system',
}: {
  activeTab?: 'system' | 'bot-content';
}) {
  return (
    <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 animate-pulse">
      <div
        className={`inline-flex items-center gap-2 px-4 py-2.5 border-b-2 -mb-px ${
          activeTab === 'system' ? 'border-brand-500' : 'border-transparent'
        }`}
      >
        <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
      </div>
      <div
        className={`inline-flex items-center gap-2 px-4 py-2.5 border-b-2 -mb-px ${
          activeTab === 'bot-content' ? 'border-brand-500' : 'border-transparent'
        }`}
      >
        <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-3.5 w-36 bg-slate-100 dark:bg-slate-800 rounded" />
      </div>
    </div>
  );
}

export function SettingsLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải cài đặt hệ thống">
      {/* Security notice skeleton */}
      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
        <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 shrink-0 mt-0.5" />
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="h-3.5 w-40 max-w-full bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-3 w-full max-w-xl bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
      </div>

      {/* Feature Flags Card */}
      <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {/* 5 toggle/status rows */}
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-3.5 w-44 max-w-full bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3 w-full max-w-[16rem] bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
            <div className="h-6 w-24 bg-slate-100 dark:bg-slate-800 rounded-full shrink-0" />
          </div>
        ))}

        {/* Sync interval select row */}
        <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="h-3.5 w-48 max-w-full bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-3 w-full max-w-[16rem] bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
          <div className="h-9 w-28 sm:w-32 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-lg shrink-0" />
        </div>

        {/* Scheduler status strip */}
        <div className="p-3 sm:px-4.5 sm:pb-4 bg-slate-50/50 dark:bg-slate-800/40 flex flex-wrap gap-x-4 gap-y-1">
          <div className="h-3 w-44 max-w-full bg-slate-200/80 dark:bg-slate-700/80 rounded" />
          <div className="h-3 w-40 max-w-full bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="h-3 w-32 max-w-full bg-slate-100 dark:bg-slate-800 rounded" />
        </div>

        {/* Freshness max age row */}
        <div className="p-4 sm:p-4.5 flex items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="h-3.5 w-52 max-w-full bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-3 w-full max-w-[18rem] bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
          <div className="h-7 w-20 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0" />
        </div>
      </div>

      {/* Save footer */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="h-3 w-44 max-w-full bg-slate-100 dark:bg-slate-800 rounded" />
        <div className="h-9 w-28 bg-slate-200 dark:bg-slate-700 rounded-lg shrink-0" />
      </div>

      {/* Theme Settings Card Skeleton */}
      <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-4 sm:p-5 shadow-none space-y-3.5">
        <div className="space-y-1">
          <div className="h-3 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-3 w-48 bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-center gap-3"
            >
              <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="space-y-1 flex-1">
                <div className="h-3.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-2.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* PWA Install card placeholder */}
      <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none p-4 sm:p-5 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0" />
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="h-3.5 w-48 max-w-full bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-3 w-full max-w-[20rem] bg-slate-100 dark:bg-slate-800 rounded" />
        </div>
      </div>
    </div>
  );
}

/**
 * 9. DRAWER DETAIL LOADING SKELETONS
 * Reusable, pixel-perfect skeleton states for Admin slide-over drawers:
 * - 'order': Order detail drawer
 * - 'resolution': Order resolution & refund drawer
 * - 'customer': Customer profile & order history drawer
 * - 'fulfillment': Fulfillment operations drawer
 * - 'payment': payOS VietQR payment detail drawer
 * - 'form': Product pricing & metadata form drawer
 */

export type DrawerSkeletonType =
  | 'order'
  | 'resolution'
  | 'customer'
  | 'fulfillment'
  | 'payment'
  | 'form';

export function DrawerHeaderSkeleton({ title }: { title?: string }) {
  return (
    <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/60 dark:bg-slate-800/50 shrink-0 animate-pulse">
      {/* Mobile Drag Handle Indicator */}
      <div className="w-10 h-1 bg-slate-300 dark:bg-slate-600 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
      <div className="flex items-center justify-between w-full">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            {title ? (
              <h3 className="text-base font-bold text-slate-800">{title}</h3>
            ) : (
              <div className="h-5 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
            )}
            <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
        </div>
        <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0" />
      </div>
    </div>
  );
}

export function DrawerCardSkeleton({
  hasHeader = true,
  rows = 2,
  columns = 2,
}: {
  hasHeader?: boolean;
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none animate-pulse">
      {hasHeader && (
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
            <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
          </div>
          <div className="h-6 w-20 bg-slate-100 dark:bg-slate-800 rounded-lg" />
        </div>
      )}
      <div
        className={`grid grid-cols-1 ${
          columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
        } gap-3 text-xs`}
      >
        {Array.from({ length: rows * columns }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DrawerTimelineSkeleton({ steps = 4 }: { steps?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
        <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
      </div>
      <div>
        {Array.from({ length: steps }).map((_, i) => {
          const hasPrev = i > 0;
          const hasNext = i < steps - 1;
          return (
            <div key={i} className="relative flex items-stretch gap-2.5">
              <div className="relative w-4 shrink-0 flex justify-center">
                {hasPrev && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-[8px] w-0.5 bg-slate-200 dark:bg-slate-700"
                  />
                )}
                {hasNext && (
                  <span
                    aria-hidden="true"
                    className="absolute top-[8px] bottom-0 w-0.5 bg-slate-200 dark:bg-slate-700"
                  />
                )}
                <span className="relative z-10 mt-[1px] flex items-center justify-center w-3.5 h-3.5 rounded-full bg-white dark:bg-slate-900 shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                </span>
              </div>
              <div className={`space-y-1.5 flex-1 ${hasNext ? 'pb-4' : ''}`}>
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="h-2.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                </div>
                <div className="h-3 w-48 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DrawerDetailLoadingSkeleton({
  type = 'order',
  className = '',
}: {
  type?: DrawerSkeletonType;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label="Đang tải dữ liệu chi tiết"
      className={`space-y-5 animate-pulse ${className}`}
    >
      <span className="sr-only">Đang tải dữ liệu chi tiết...</span>

      {/* 1. ORDER DETAIL SKELETON */}
      {type === 'order' && (
        <>
          {/* Card 1: Product & Payment Summary */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-18 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: Fulfillment & Delivery Status */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Card 3: Customer Info */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Section 4: Lifecycle Timeline */}
          <DrawerTimelineSkeleton steps={4} />
        </>
      )}

      {/* 2. RESOLUTION DETAIL SKELETON */}
      {type === 'resolution' && (
        <>
          {/* Card 1: Order Summary */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: Three-State Triple Grid */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded pb-1" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {['Thanh toán', 'Mua nguồn', 'Giao hàng'].map((label, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-2"
                >
                  <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="h-5 w-20 bg-slate-200 dark:bg-slate-700 rounded-full" />
                  <div className="h-2.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                </div>
              ))}
            </div>
          </div>

          {/* Card 3: Refund Request Card */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          </div>

          {/* Section 4: Audit Timeline */}
          <DrawerTimelineSkeleton steps={3} />
        </>
      )}

      {/* 3. CUSTOMER DETAIL SKELETON */}
      {type === 'customer' && (
        <>
          {/* Card 1: Identity & Security Card */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3.5 w-48 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-18 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: 3-Column Financial & Order Metrics */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {['Tổng chi tiêu', 'Tổng đơn hàng', 'Đơn thành công'].map((_, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-2"
                >
                  <div className="h-2.5 w-18 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="h-5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                  <div className="h-2 w-12 bg-slate-100 dark:bg-slate-800 rounded" />
                </div>
              ))}
            </div>
          </div>

          {/* Card 3: Recent Orders List */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="h-3 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
            <div className="space-y-2 pt-1">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
                >
                  <div className="space-y-1">
                    <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
                    <div className="h-2.5 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
                  </div>
                  <div className="space-y-1 text-right">
                    <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-700 rounded ml-auto" />
                    <div className="h-4 w-16 bg-slate-100 dark:bg-slate-800 rounded-full ml-auto" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* 4. FULFILLMENT DETAIL SKELETON */}
      {type === 'fulfillment' && (
        <>
          {/* Box 1: Decision Guidance / Warning Placeholder */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="h-3.5 w-52 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="h-3 w-4/5 bg-slate-100 dark:bg-slate-800 rounded" />
          </div>

          {/* Card 2: Primary Order & Fulfillment Card */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Card 3: Delivery Package & Source Status */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Section 4: Operational Timeline */}
          <DrawerTimelineSkeleton steps={4} />
        </>
      )}

      {/* 5. PAYMENT DETAIL SKELETON */}
      {type === 'payment' && (
        <>
          {/* Card 1: Transaction Overview Card */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: Security & Verification Card */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3.5 w-48 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
            </div>
          </div>

          {/* Section 3: Payment Timeline */}
          <DrawerTimelineSkeleton steps={4} />
        </>
      )}

      {/* 6. FORM SKELETON (ProductPriceDrawer) */}
      {type === 'form' && (
        <>
          {/* Card 1: Supplier Cost Reference Box */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="h-3 w-36 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="h-3 w-32 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800 rounded-full" />
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-2.5 w-28 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          </div>

          {/* Card 2: Price Input & Margin Projection */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-11 w-full bg-slate-100 dark:bg-slate-800 rounded-xl" />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1">
                <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded" />
              </div>
            </div>
          </div>

          {/* Card 3: Custom Title & Description Inputs */}
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
            <div className="space-y-1.5">
              <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-10 w-full bg-slate-100 dark:bg-slate-800 rounded-xl" />
            </div>
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-20 w-full bg-slate-100 dark:bg-slate-800 rounded-xl" />
            </div>
          </div>

          {/* Card 4: Publication Status Toggle Box */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="space-y-1">
              <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded" />
              <div className="h-2.5 w-40 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
            <div className="w-12 h-6 bg-slate-200 dark:bg-slate-700 rounded-full" />
          </div>
        </>
      )}
    </div>
  );
}

