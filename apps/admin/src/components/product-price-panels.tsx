'use client';

import { AlertTriangle, Sparkles } from 'lucide-react';
import type { AdminProduct } from '@/types/dashboard-view';

export function ProductPriceConflictPanel({
  error,
  onRefetchLatest,
}: {
  error: string;
  onRefetchLatest?: () => void;
}) {
  return (
    <div className="p-3.5 rounded-none bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 ring-1 ring-rose-200 dark:ring-rose-900/40 space-y-2 text-xs text-rose-950 dark:text-rose-200 animate-fade-in">
      <div className="flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-300">
        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
        <span>Xung đột phiên bản dữ liệu</span>
      </div>
      <p className="text-rose-800 dark:text-rose-300 text-[11px] leading-relaxed">{error}</p>
      {onRefetchLatest && (
        <button
          type="button"
          onClick={onRefetchLatest}
          className="control mt-1 px-3 bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 font-semibold text-[11px] transition-colors justify-center"
        >
          Tải bản mới nhất
        </button>
      )}
    </div>
  );
}

export function ProductPriceOnboardingPanel() {
  return (
    <div className="p-3.5 rounded-none bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 ring-1 ring-amber-200/60 dark:ring-amber-900/40 space-y-1.5 text-xs text-amber-950 dark:text-amber-200">
      <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-300">
        <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
        <span>Sản phẩm mới đồng bộ — Chưa thiết lập giá</span>
      </div>
      <p className="text-amber-800 dark:text-amber-300 text-[11px] leading-relaxed">
        Sản phẩm đang <strong>Tạm ẩn</strong>. Đặt giá hợp lệ rồi bật bán.
      </p>
    </div>
  );
}

export function SupplierPriceWarningPanel({ product }: { product: AdminProduct }) {
  if (!product.supplierPriceChangeNote) return null;
  return (
    <div className="p-3 rounded-none bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
      <div>
        <span className="font-semibold">{product.supplierPriceChangeNote}</span>
        {product.marginWarning && (
          <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
            {product.marginWarning}
          </p>
        )}
      </div>
    </div>
  );
}
