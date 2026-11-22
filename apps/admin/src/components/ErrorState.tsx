'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorStateProps {
  title?: string;
  message?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Đã xảy ra lỗi tải dữ liệu',
  message,
  description,
  onRetry,
  className = '',
}: ErrorStateProps) {
  const displayMessage = message || description || 'Không tải được dữ liệu.';
  return (
    <div className="min-h-dvh flex items-center justify-center w-full">
      <div
        className={`rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/30 p-8 text-center flex flex-col items-center justify-center ${className}`}
      >
        <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-3 border border-rose-200 dark:border-rose-800/60">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <h3 className="text-base font-semibold text-rose-900 dark:text-rose-200 mb-1">{title}</h3>
        <p className="text-sm text-rose-700/80 dark:text-rose-300/80 max-w-md mb-4">
          {displayMessage}
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={() => onRetry()}
            className="control inline-flex items-center gap-2 px-4 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm font-medium hover:bg-rose-100/50 dark:hover:bg-rose-950/50 transition-colors shadow-sm"
          >
            <RotateCcw className="w-4 h-4" />
            Thử lại
          </button>
        )}
      </div>
    </div>
  );
}
