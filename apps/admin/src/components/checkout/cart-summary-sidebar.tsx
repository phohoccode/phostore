'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, AlertCircle, RefreshCw, LogIn } from 'lucide-react';
import { formatVnd, type CartQuoteData } from '@/lib/checkout-client';
import { SupplierBalanceNotice, isSupplierBalanceCode } from './supplier-balance-notice';

interface CartSummarySidebarProps {
  distinctItemCount: number;
  totalQuantity: number;
  displayTotalVnd: number;
  isAuth: boolean;
  isMultiItem: boolean;
  isQuoting: boolean;
  quote: CartQuoteData | null;
  quoteError: string | null;
  quoteErrorCode: string | null;
  quoteErrorSupportUrl: string | null;
  checkoutAllowed: boolean;
  checkingItemId: string | null;
  onRetryQuote: () => void;
  onProceedToCheckout: () => void;
}

export function CartSummarySidebar({
  distinctItemCount,
  totalQuantity,
  displayTotalVnd,
  isAuth,
  isMultiItem,
  isQuoting,
  quote,
  quoteError,
  quoteErrorCode,
  quoteErrorSupportUrl,
  checkoutAllowed,
  checkingItemId,
  onRetryQuote,
  onProceedToCheckout,
}: CartSummarySidebarProps) {
  return (
    <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24 lg:border-l lg:border-slate-200/80 lg:pl-8">
      <div className="space-y-5">
        <div className="border-b border-slate-200/80 pb-3">
          <h2 className="text-base font-bold text-slate-900 tracking-tight">Tóm tắt giỏ hàng</h2>
        </div>

        <div className="space-y-3 text-xs sm:text-sm" aria-live="polite">
          <div className="flex items-center justify-between text-slate-600">
            <span>Số loại sản phẩm:</span>
            <span className="font-semibold text-slate-900 tabular-nums">{distinctItemCount}</span>
          </div>
          <div className="flex items-center justify-between text-slate-600">
            <span>Tổng số lượng:</span>
            <span className="font-semibold text-slate-900 tabular-nums">{totalQuantity}</span>
          </div>
          <div className="flex items-center justify-between text-slate-600">
            <span>Phí thanh toán:</span>
            <span className="font-semibold text-emerald-600">Miễn phí 100%</span>
          </div>

          {isAuth && (
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Trạng thái giá:</span>
                {isQuoting ? (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <RefreshCw className="h-3 w-3 animate-spin text-brand-600" />
                    Đang kiểm tra giá...
                  </span>
                ) : quote ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    Đã xác nhận
                  </span>
                ) : quoteError ? (
                  <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
                    <AlertCircle className="h-3 w-3" />
                    Cần kiểm tra
                  </span>
                ) : (
                  <span className="text-slate-400">Ước tính tạm thời</span>
                )}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <span className="block text-sm font-bold text-slate-900">Tổng giá trị giỏ hàng:</span>
              <span className="text-[11px] text-slate-400">Giá trị tham khảo toàn bộ giỏ</span>
            </div>
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
              {formatVnd(displayTotalVnd)}
            </span>
          </div>
        </div>

        {quoteErrorCode && isSupplierBalanceCode(quoteErrorCode) ? (
          <SupplierBalanceNotice
            code={quoteErrorCode}
            message={quoteError}
            supportUrl={quoteErrorSupportUrl}
            mode="inline"
            onRetry={onRetryQuote}
            isRetrying={isQuoting}
          />
        ) : quoteError ? (
          <div className="rounded-none border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
              <span>Không thể kiểm tra giá đơn hàng</span>
            </div>
            <p className="text-[11px] leading-relaxed text-rose-700">{quoteError}</p>
            <button
              type="button"
              onClick={onRetryQuote}
              className="control-text mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-900 underline hover:no-underline"
            >
              <RefreshCw className="h-3 w-3" />
              Thử lại
            </button>
          </div>
        ) : null}

        <div className="space-y-3 pt-1">
          {!isAuth ? (
            <div className="space-y-2">
              <Link
                href={`/login?returnUrl=${encodeURIComponent('/cart')}`}
                className="control-large inline-flex w-full items-center justify-center gap-2 bg-slate-900 px-6 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition"
              >
                <LogIn className="h-4 w-4" />
                <span>Đăng nhập để thanh toán</span>
              </Link>
              <p className="text-[11px] text-center text-slate-400">
                Chưa có tài khoản?{' '}
                <Link
                  href={`/register?returnUrl=${encodeURIComponent('/cart')}`}
                  className="text-brand-600 font-semibold hover:underline"
                >
                  Đăng ký ngay
                </Link>
              </p>
            </div>
          ) : isMultiItem ? (
            <div className="rounded-none border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-800">Thanh toán theo từng sản phẩm</p>
              <p className="leading-relaxed text-[11px] text-slate-500">
                Vui lòng bấm{' '}
                <strong className="text-brand-700">&quot;Thanh toán riêng sản phẩm này&quot;</strong>{' '}
                tại sản phẩm bạn muốn mua.
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={onProceedToCheckout}
              disabled={
                !checkoutAllowed ||
                isQuoting ||
                isSupplierBalanceCode(quoteErrorCode) ||
                checkingItemId !== null
              }
              aria-busy={isQuoting || checkingItemId !== null}
              className="control-large inline-flex w-full items-center justify-center gap-2 bg-brand-500 px-6 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              {isQuoting || checkingItemId !== null ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Đang kiểm tra sản phẩm...</span>
                </>
              ) : isSupplierBalanceCode(quoteErrorCode) ? (
                <span>Sản phẩm tạm thời chưa thể thanh toán</span>
              ) : (
                <>
                  <span>Thanh toán sản phẩm này</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          )}

          <Link
            href="/products"
            className="control-large inline-flex w-full items-center justify-center gap-1.5 border border-slate-200/80 bg-white px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
          >
            <span>Tiếp tục mua sắm</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
