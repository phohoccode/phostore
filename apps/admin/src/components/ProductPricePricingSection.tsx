'use client';

import React from 'react';
import { TrendingUp, AlertTriangle } from 'lucide-react';
import { formatCurrencyVnd } from '@/lib/formatters';

interface ProductPricePricingSectionProps {
  priceInput: string;
  currentNumericPrice: number;
  error: string | null;
  cost: number | null;
  profitMargin: number | null;
  profitMarginPercent: number | string | null;
  isLossMaking: boolean;
  isSaving: boolean;
  onPriceChange: (value: string) => void;
}

export function ProductPricePricingSection({
  priceInput,
  currentNumericPrice,
  error,
  cost,
  profitMargin,
  profitMarginPercent,
  isLossMaking,
  isSaving,
  onPriceChange,
}: ProductPricePricingSectionProps) {
  return (
    <>
      <div className="space-y-1.5">
        <label
          htmlFor="sale-price-input"
          className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider"
        >
          Giá bán cho khách (VND) <span className="text-rose-500">*</span>
        </label>
        <div className="relative">
          <input
            id="sale-price-input"
            aria-invalid={!!error}
            aria-describedby={error ? 'sale-price-error' : undefined}
            type="text"
            inputMode="numeric"
            value={priceInput}
            onChange={(e) => onPriceChange(e.target.value)}
            placeholder="Ví dụ: 290.000"
            className={`form-field w-full px-4 border text-base font-bold text-slate-900 dark:text-slate-100 transition-colors ${
              error
                ? 'border-rose-300 dark:border-rose-700 bg-rose-50/30 dark:bg-rose-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800'
            }`}
          />
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 dark:text-slate-500">
            ₫
          </span>
        </div>
        {error ? (
          <p
            id="sale-price-error"
            role="alert"
            className="text-[11px] text-rose-600 dark:text-rose-400 font-medium"
          >
            {error}
          </p>
        ) : (
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            Số tiền thực thu: {formatCurrencyVnd(currentNumericPrice)}
          </p>
        )}
      </div>

      <div className="space-y-3 pb-5 border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
          <TrendingUp className="w-4 h-4 text-brand-600 dark:text-brand-400" />
          Dự kiến lợi nhuận
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-none bg-slate-50/80 dark:bg-slate-800/50">
            <span className="text-slate-400 dark:text-slate-500 text-[11px]">
              Lợi nhuận gộp/đơn:
            </span>
            <div
              className={`text-sm font-bold mt-0.5 ${
                profitMargin !== null && profitMargin > 0
                  ? 'text-brand-700 dark:text-brand-400'
                  : profitMargin === 0
                    ? 'text-slate-700 dark:text-slate-300'
                    : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrencyVnd(profitMargin, 'Chưa xác định')}
            </div>
          </div>

          <div className="p-3 rounded-none bg-slate-50/80 dark:bg-slate-800/50">
            <span className="text-slate-400 dark:text-slate-500 text-[11px]">
              Tỷ suất lợi nhuận:
            </span>
            <div
              className={`text-sm font-bold mt-0.5 ${
                Number(profitMarginPercent) > 0
                  ? 'text-brand-700 dark:text-brand-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {profitMarginPercent === null ? 'Chưa xác định' : `${profitMarginPercent}%`}
            </div>
          </div>
        </div>

        {isLossMaking && (
          <div className="px-3 py-2.5 rounded-none bg-rose-50/80 dark:bg-rose-950/40 border-l-2 border-rose-500 text-[11px] text-rose-800 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>
              Cảnh báo bán lỗ: Giá bán mới thấp hơn hoặc bằng giá vốn ({formatCurrencyVnd(cost)}).
            </span>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
          Gợi ý tỷ suất:
        </span>
        <div className="flex flex-wrap gap-2">
          {[15, 20, 25, 30].map((margin) => {
            const targetPrice =
              cost === null ? null : Math.ceil(cost / (1 - margin / 100) / 1000) * 1000;
            return (
              <button
                key={margin}
                type="button"
                disabled={targetPrice === null || isSaving}
                onClick={() => {
                  if (targetPrice !== null) onPriceChange(targetPrice.toString());
                }}
                className="control-compact px-2.5 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 transition-colors justify-center"
              >
                +{margin}% ({formatCurrencyVnd(targetPrice, 'Chưa xác định')})
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
