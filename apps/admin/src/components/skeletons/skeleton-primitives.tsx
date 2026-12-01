'use client';

import React from 'react';

/**
 * Shared PageHeader skeleton with responsive action heights.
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="h-7 w-48 max-w-full sm:w-56 bg-slate-200 dark:bg-slate-700 rounded-none" />
            {hasBadge && <div className="skeleton-badge w-28 bg-slate-100 dark:bg-slate-800 shrink-0" />}
            <div className="hidden sm:block h-4 w-64 bg-slate-100 dark:bg-slate-800 rounded-none sm:border-l sm:border-slate-200 dark:border-slate-800 sm:pl-2.5" />
          </div>
          <div className="sm:hidden h-3.5 w-52 max-w-full bg-slate-100 dark:bg-slate-800 rounded-none mt-1" />
        </div>

        {actionWidths.length > 0 && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {actionWidths.map((widthClass, idx) => (
              <div
                key={idx}
                className={`control ${widthClass} ${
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
 * Shared KPI Card skeleton matching KpiCard.tsx.
 */
export function KpiCardSkeleton() {
  return (
    <div className="rounded-none p-4 sm:p-5 border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-7 sm:h-8 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="w-9 h-9 rounded-none bg-slate-100 dark:bg-slate-800 shrink-0" />
      </div>
      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
        <div className="h-3 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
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
      : 'px-4 py-3 rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-2 text-xs shadow-none';

  return (
    <div className={containerClass}>
      <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
      <div className="flex items-center gap-2 ml-auto">
        <div className="control-compact w-20 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800" />
        <div className="control-compact w-20 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-800" />
      </div>
    </div>
  );
}

/**
 * Shared chart body skeleton matching RevenueChart.
 */
export function RevenueChartBodySkeleton() {
  const barHeights = ['h-16', 'h-24', 'h-20', 'h-28', 'h-24', 'h-32', 'h-24'];

  return (
    <div
      className="min-h-[200px] h-[200px] w-full pt-3 animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải biểu đồ doanh thu"
    >
      <div className="h-full w-full rounded-none bg-slate-50/70 dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 p-4 flex flex-col justify-between">
        <div className="flex-1 flex items-end justify-between gap-3 pt-2 pb-2 px-2 border-b border-[#E2E8F0] dark:border-slate-800">
          {barHeights.map((hClass, idx) => (
            <div key={idx} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
              <div className={`w-full max-w-[36px] ${hClass} bg-slate-200/80 dark:bg-slate-700/80 rounded-none`} />
            </div>
          ))}
        </div>
        <div className="pt-2 flex items-center justify-between gap-2 px-2">
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className="h-2.5 w-8 bg-slate-200/80 dark:bg-slate-700/80 rounded-none" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Shared RevenueTimeline skeleton matching RevenueTimeline.tsx.
 */
export function RevenueTimelineSkeleton({ includeWrapper = true }: { includeWrapper?: boolean }) {
  const body = (
    <div className="animate-pulse space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#E2E8F0] dark:border-slate-800">
        <div className="space-y-1.5">
          <div className="h-4 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-3 w-56 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="h-8 w-36 rounded-none bg-slate-100 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-800" />
          <div className="h-8 w-28 rounded-none bg-slate-100 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-800" />
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-[#E2E8F0] dark:divide-slate-800 py-2.5 border-b border-[#E2E8F0] dark:border-slate-800">
        {[0, 1, 2].map((index) => (
          <div key={index} className="grid min-w-0 h-8 content-center gap-1 px-3 first:pl-0 last:pr-0">
            <div className="h-2.5 w-16 max-w-full bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-20 max-w-full bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
        ))}
      </div>

      <RevenueChartBodySkeleton />
    </div>
  );

  if (!includeWrapper) {
    return body;
  }

  return (
    <section className="rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none p-4 sm:p-5">
      {body}
      <div className="grid h-6 content-end justify-items-end sm:justify-items-start gap-1 animate-pulse pt-2" aria-hidden="true">
        <div className="h-2 w-4/5 rounded-none bg-slate-100 dark:bg-slate-800" />
      </div>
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
    <div className="rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none overflow-hidden p-4 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="h-5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none animate-pulse" />
        <div className="control w-32 bg-slate-100 dark:bg-slate-800 animate-pulse" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between py-3 border-b border-slate-50 dark:border-slate-800/60 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-none bg-slate-100 dark:bg-slate-800 shrink-0" />
            <div className="space-y-1.5">
              <div className="h-4 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
          </div>
          <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
          <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="control-compact w-16 bg-slate-100 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}
