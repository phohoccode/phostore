'use client';

import React, { useState, useEffect } from 'react';
import {
  Tag,
  Check,
  X,
  Sparkles,
  AlertCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { DiscountQuote, PublicDiscount } from '@sumistore/contracts';
import { fetchPublicPromotions, formatVnd } from '@/lib/checkout-client';

interface CheckoutCouponSectionProps {
  appliedCode: DiscountQuote | null;
  isQuoting: boolean;
  quoteError: string | null;
  onApplyCode: (code: string) => void;
  onRemoveCode: () => void;
  disabled?: boolean;
  productId?: string;
}

export function CheckoutCouponSection({
  appliedCode,
  isQuoting,
  quoteError,
  onApplyCode,
  onRemoveCode,
  disabled = false,
  productId,
}: CheckoutCouponSectionProps) {
  const [inputCode, setInputCode] = useState('');
  const [publicPromotions, setPublicPromotions] = useState<PublicDiscount[]>([]);
  const [showPromotions, setShowPromotions] = useState(false);
  const [isLoadingPromos, setIsLoadingPromos] = useState(false);
  const [promosLoaded, setPromosLoaded] = useState(false);

  // Sync input with applied code
  useEffect(() => {
    if (appliedCode) {
      setInputCode(appliedCode.code);
    }
  }, [appliedCode]);

  // Load public promotions only on user demand
  const handleTogglePromos = async () => {
    const nextState = !showPromotions;
    setShowPromotions(nextState);

    if (nextState && !promosLoaded) {
      setIsLoadingPromos(true);
      try {
        const promos = await fetchPublicPromotions();
        setPublicPromotions(promos);
        setPromosLoaded(true);
      } catch {
        setPublicPromotions([]);
      } finally {
        setIsLoadingPromos(false);
      }
    }
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputCode.trim().toUpperCase();
    if (!trimmed || isQuoting || disabled) return;
    onApplyCode(trimmed);
  };

  const handleSelectPromo = (promoCode: string) => {
    setInputCode(promoCode);
    onApplyCode(promoCode);
  };

  return (
    <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
      <div className="flex items-center justify-between">
        <label
          htmlFor="checkout-coupon-input"
          className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider"
        >
          <Tag className="w-3.5 h-3.5 text-brand-600" />
          <span>Mã giảm giá</span>
        </label>

        {/* Public promotions toggle button */}
        <button
          type="button"
          onClick={handleTogglePromos}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 hover:underline transition"
        >
          <Sparkles className="w-3 h-3" />
          <span>Ưu đãi hiện có</span>
          {showPromotions ? (
            <ChevronUp className="w-3 h-3" />
          ) : (
            <ChevronDown className="w-3 h-3" />
          )}
        </button>
      </div>

      {/* Applied Code Banner */}
      {appliedCode ? (
        <div className="flex items-center justify-between p-3 rounded-xl border border-emerald-200 bg-emerald-50/80 dark:bg-emerald-950/40 dark:border-emerald-800 text-xs">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <div className="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono font-bold text-emerald-800 dark:text-emerald-200">
                  {appliedCode.code}
                </span>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  (Tiết kiệm {formatVnd(appliedCode.discountVnd)})
                </span>
              </div>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block">
                Đã áp dụng thành công từ hệ thống
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRemoveCode}
            disabled={isQuoting || disabled}
            className="p-1.5 rounded-lg text-emerald-700 hover:text-rose-600 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 transition shrink-0"
            title="Gỡ mã giảm giá"
            aria-label="Gỡ mã giảm giá"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        /* Coupon Input Form */
        <form onSubmit={handleApply} className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                id="checkout-coupon-input"
                type="text"
                disabled={isQuoting || disabled}
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                placeholder="Nhập mã ưu đãi..."
                aria-label="Nhập mã giảm giá"
                aria-describedby={quoteError ? 'coupon-error-msg' : undefined}
                className="w-full px-3 py-2 text-xs font-mono uppercase tracking-wider rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 disabled:opacity-50"
              />
            </div>

            <button
              type="submit"
              disabled={!inputCode.trim() || isQuoting || disabled}
              className="inline-flex min-h-[38px] items-center justify-center px-4 py-2 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 dark:bg-brand-500 dark:hover:bg-brand-600 shadow-2xs transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              {isQuoting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span>Áp dụng</span>
              )}
            </button>
          </div>

          {/* Error Message with ARIA live */}
          {quoteError && (
            <div
              id="coupon-error-msg"
              role="alert"
              aria-live="polite"
              className="flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400 pt-0.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{quoteError}</span>
            </div>
          )}
        </form>
      )}

      {/* Public Promotions Drawer / Dropdown */}
      {showPromotions && (
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2 text-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Danh sách ưu đãi công khai</span>
            {publicPromotions.length > 0 && (
              <span>{publicPromotions.length} mã khả dụng</span>
            )}
          </div>

          {isLoadingPromos ? (
            <div className="py-3 text-center text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" />
              <span>Đang kiểm tra ưu đãi...</span>
            </div>
          ) : publicPromotions.length === 0 ? (
            <p className="py-2 text-center text-slate-400 text-[11px]">
              Hiện chưa có mã ưu đãi công khai nào.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {publicPromotions.map((promo) => {
                const isSelected = appliedCode?.code === promo.code;
                return (
                  <div
                    key={promo.code}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-2xs"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-brand-600 dark:text-brand-400">
                          {promo.code}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold">
                          {promo.discountType === 'PERCENT'
                            ? `Giảm ${promo.discountValue}%`
                            : `Giảm ${formatVnd(promo.discountValue)}`}
                        </span>
                      </div>
                      {promo.minOrderVnd > 0 && (
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          Đơn tối thiểu {formatVnd(promo.minOrderVnd)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isSelected || isQuoting || disabled}
                      onClick={() => handleSelectPromo(promo.code)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition ${
                        isSelected
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-default'
                          : 'bg-brand-500 hover:bg-brand-600 text-white shadow-2xs active:scale-95'
                      }`}
                    >
                      {isSelected ? 'Đang dùng' : 'Dùng mã'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
