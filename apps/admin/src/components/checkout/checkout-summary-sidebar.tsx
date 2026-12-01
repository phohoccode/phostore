'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  RefreshCw,
  QrCode,
  Wallet,
} from 'lucide-react';
import { formatVnd, type CartQuoteData } from '@/lib/checkout-client';
import type { CartItem } from '@/lib/cart-context';
import type { CheckoutSubmitState } from '@/lib/use-checkout-submit';
import { CheckoutCouponSection } from './checkout-coupon-section';
import { SupplierBalanceNotice, isSupplierBalanceCode } from './supplier-balance-notice';

interface CheckoutSummarySidebarProps {
  singleItem: CartItem;
  quote: CartQuoteData | null;
  isQuoting: boolean;
  couponError: string | null;
  submitState: CheckoutSubmitState;
  submitError: string | null;
  submitErrorCode: string | null;
  submitErrorSupportUrl: string | null;
  quoteError: string | null;
  quoteErrorCode: string | null;
  quoteErrorSupportUrl: string | null;
  finalUnitPrice: number;
  finalTotalVnd: number;
  isOutOfStock: boolean;
  isCheckoutBlocked: boolean;
  isWalletInsufficient: boolean;
  isWalletUnauthenticated: boolean;
  paymentMethod: 'PAYOS_QR' | 'WALLET';
  onApplyCoupon: (code: string) => void;
  onRemoveCoupon: () => void;
  onRetryQuote: () => void;
}

export function CheckoutSummarySidebar({
  singleItem,
  quote,
  isQuoting,
  couponError,
  submitState,
  submitError,
  submitErrorCode,
  submitErrorSupportUrl,
  quoteError,
  quoteErrorCode,
  quoteErrorSupportUrl,
  finalUnitPrice,
  finalTotalVnd,
  isOutOfStock,
  isCheckoutBlocked,
  isWalletInsufficient,
  isWalletUnauthenticated,
  paymentMethod,
  onApplyCoupon,
  onRemoveCoupon,
  onRetryQuote,
}: CheckoutSummarySidebarProps) {
  return (
    <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24 lg:border-l lg:border-slate-200/80 lg:pl-8">
      <div className="space-y-5">
        <div className="border-b border-slate-200/80 pb-3">
          <h2 className="text-base font-bold text-slate-900 tracking-tight">Tóm tắt thanh toán</h2>
        </div>

        <CheckoutCouponSection
          appliedCode={quote?.appliedCode || null}
          isQuoting={isQuoting}
          quoteError={couponError}
          onApplyCode={onApplyCoupon}
          onRemoveCode={onRemoveCoupon}
          disabled={submitState !== 'idle'}
          productId={singleItem.productId}
        />

        <div className="space-y-3 text-xs sm:text-sm pt-2">
          <div className="flex items-center justify-between text-slate-500">
            <span>Đơn giá niêm yết:</span>
            <span className="font-semibold text-slate-800 tabular-nums">
              {formatVnd(finalUnitPrice)}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500">
            <span>Số lượng đặt mua:</span>
            <span className="font-semibold text-slate-800 tabular-nums">
              × {singleItem.quantity}
            </span>
          </div>
          {quote?.appliedCode && (
            <>
              <div className="flex items-center justify-between text-slate-500">
                <span>Tạm tính (chưa giảm):</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {formatVnd(quote.subtotalVnd)}
                </span>
              </div>
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
                <span>Mã giảm giá ({quote.appliedCode.code}):</span>
                <span className="font-semibold tabular-nums">
                  - {formatVnd(quote.discountVnd)}
                </span>
              </div>
            </>
          )}
          <div className="flex items-center justify-between text-slate-500">
            <span>Phí xử lý giao dịch:</span>
            <span className="font-semibold text-emerald-600">0 ₫ (Miễn phí)</span>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <span className="block text-sm font-bold text-slate-900">Tổng tiền thanh toán:</span>
              <span className="text-[11px] text-slate-400">
                Giá đã xác nhận, không phát sinh thêm phí
              </span>
            </div>
            <span className="text-xl sm:text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
              {formatVnd(quote ? quote.totalVnd : finalTotalVnd)}
            </span>
          </div>
        </div>

        {submitErrorCode && isSupplierBalanceCode(submitErrorCode) ? (
          <SupplierBalanceNotice
            code={submitErrorCode}
            message={submitError}
            supportUrl={submitErrorSupportUrl}
            mode="inline"
            backHref="/cart"
            backLabel="Quay lại giỏ hàng"
          />
        ) : submitError ? (
          <div className="rounded-none border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>
                {submitErrorCode === 'SALES_MAINTENANCE'
                  ? 'Cửa hàng tạm dừng nhận đơn'
                  : 'Không thể tạo mã thanh toán'}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-rose-700">{submitError}</p>
          </div>
        ) : null}

        {quoteErrorCode &&
        isSupplierBalanceCode(quoteErrorCode) &&
        !isSupplierBalanceCode(submitErrorCode) ? (
          <SupplierBalanceNotice
            code={quoteErrorCode}
            message={quoteError}
            supportUrl={quoteErrorSupportUrl}
            mode="inline"
            onRetry={onRetryQuote}
            isRetrying={isQuoting}
            backHref="/cart"
            backLabel="Quay lại giỏ hàng"
          />
        ) : quoteError && !submitError ? (
          <div className="rounded-none border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 space-y-1">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>Lưu ý về giá sản phẩm</span>
            </div>
            <p className="text-[11px] leading-relaxed">{quoteError}</p>
          </div>
        ) : null}

        <div className="pt-1 space-y-3">
          <button
            type="submit"
            disabled={submitState !== 'idle' || isQuoting || isCheckoutBlocked}
            aria-busy={submitState !== 'idle'}
            className="control-large inline-flex w-full items-center justify-center gap-2 bg-slate-900 px-6 text-sm font-bold text-white hover:bg-slate-800 transition disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            {submitState === 'creating' ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Đang tạo mã thanh toán...</span>
              </>
            ) : submitState === 'navigating' ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Đang mở cổng thanh toán...</span>
              </>
            ) : isSupplierBalanceCode(submitErrorCode) || isSupplierBalanceCode(quoteErrorCode) ? (
              <span>Sản phẩm tạm thời chưa thể thanh toán</span>
            ) : isOutOfStock ? (
              <span>Tồn kho không đủ để thanh toán</span>
            ) : quote && quote.checkoutAllowed === false ? (
              <span>Không thể thanh toán sản phẩm này</span>
            ) : paymentMethod === 'WALLET' ? (
              isWalletUnauthenticated ? (
                <span>Đăng nhập để thanh toán bằng ví</span>
              ) : isWalletInsufficient ? (
                <span>Số dư ví không đủ để thanh toán</span>
              ) : (
                <>
                  <Wallet className="h-4 w-4" />
                  <span>Thanh toán bằng số dư PhoStore</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )
            ) : (
              <>
                <QrCode className="h-4 w-4" />
                <span>Tạo mã thanh toán VietQR</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <p className="text-[11px] text-center text-slate-500 leading-relaxed px-1">
            Bằng việc tạo mã thanh toán, bạn xác nhận đồng ý với{' '}
            <Link
              href="/policies/terms"
              target="_blank"
              className="font-medium text-slate-700 hover:text-brand-700 underline underline-offset-2"
            >
              Điều khoản dịch vụ
            </Link>
            ,{' '}
            <Link
              href="/policies/payment"
              target="_blank"
              className="font-medium text-slate-700 hover:text-brand-700 underline underline-offset-2"
            >
              Chính sách thanh toán
            </Link>{' '}
            và{' '}
            <Link
              href="/policies/refund"
              target="_blank"
              className="font-medium text-slate-700 hover:text-brand-700 underline underline-offset-2"
            >
              Chính sách hoàn tiền
            </Link>{' '}
            của PhoStore.
          </p>

          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Thanh toán tự động 24/7 qua VietQR</span>
          </div>
        </div>
      </div>
    </div>
  );
}
