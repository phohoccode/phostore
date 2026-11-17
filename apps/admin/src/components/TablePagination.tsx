'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface TablePaginationProps {
  page: number;
  totalPages: number;
  totalCount?: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  disabled?: boolean;
  variant?: 'attached' | 'standalone';
}

/**
 * Shared table pagination bar matching the canonical /products table footer style.
 * Renders Prev ("Trước") and Next ("Sau") buttons with item-count summary.
 */
export function TablePagination({
  page,
  totalPages,
  totalCount,
  itemLabel,
  onPageChange,
  disabled = false,
  variant = 'attached',
}: TablePaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);

  const containerClass =
    variant === 'attached'
      ? 'p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-xs'
      : 'px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs shadow-subtle dark:shadow-slate-950/40';

  return (
    <div className={containerClass}>
      <span className="text-slate-500 dark:text-slate-400">
        Trang <strong className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{safePage}</strong> trên tổng số{' '}
        <strong className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">{safeTotalPages}</strong>
        {totalCount !== undefined && itemLabel ? (
          <span className="tabular-nums"> ({totalCount} {itemLabel})</span>
        ) : null}
      </span>

      <div className="flex items-center gap-2 ml-auto">
        <button
          type="button"
          disabled={disabled || safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1 shadow-xs"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Trước</span>
        </button>
        <button
          type="button"
          disabled={disabled || safePage >= safeTotalPages}
          onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-1 shadow-xs"
        >
          <span>Sau</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

