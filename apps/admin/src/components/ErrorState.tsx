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
  const displayMessage = message || description || 'Không thể kết nối đến máy chủ hoặc dữ liệu đang không khả dụng. Vui lòng thử lại.';
  return (
    <div
      className={`rounded-2xl border border-rose-200 bg-rose-50/40 p-8 text-center flex flex-col items-center justify-center ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-3 border border-rose-200">
        <AlertTriangle className="w-6 h-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-rose-900 mb-1">{title}</h3>
      <p className="text-sm text-rose-700/80 max-w-md mb-4">{displayMessage}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-rose-300 text-rose-700 text-sm font-medium hover:bg-rose-100/50 transition-colors shadow-sm"
        >
          <RotateCcw className="w-4 h-4" />
          Thử lại kết nối
        </button>
      )}
    </div>
  );
}

