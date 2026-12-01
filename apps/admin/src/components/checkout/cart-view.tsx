'use client';

import { CartSkeleton } from './checkout-skeletons';

import React, { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShoppingCart, Trash2, ShieldCheck, Zap, AlertCircle, Package, Sparkles } from 'lucide-react';
import { useCart } from '@/lib/cart-context';
import { fetchCartQuote, formatCheckoutError, buildCartQuoteItems } from '@/lib/checkout-client';
import { useCheckoutQuote } from '@/lib/use-checkout-quote';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { SupplierBalanceNotice, isSupplierBalanceCode } from './supplier-balance-notice';
import { CartItemRow } from './cart-item-row';
import { CartSummarySidebar } from './cart-summary-sidebar';

export function CartView() {
  const router = useRouter();
  const {
    items,
    distinctItemCount,
    totalQuantity,
    estimatedTotalVnd,
    updateQuantity,
    removeItem,
    clearCart,
    selectItemForCheckout,
    checkoutDraft,
    isLoaded,
  } = useCart();

  const { session, isLoading: isSessionLoading } = useCustomerAuth();
  const { quote, isQuoting, quoteError, quoteErrorCode, quoteErrorSupportUrl, loadQuote } =
    useCheckoutQuote();
  const [checkingItemId, setCheckingItemId] = useState<string | null>(null);
  const [modalErrorCode, setModalErrorCode] = useState<string | null>(null);
  const [modalErrorMessage, setModalErrorMessage] = useState<string | null>(null);
  const [modalSupportUrl, setModalSupportUrl] = useState<string | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!isLoaded || isSessionLoading) return;

    if (session?.authenticated && items.length > 0) {
      const timer = setTimeout(() => {
        void loadQuote(items, { csrfToken: session?.csrfToken });
      }, 350);
      return () => clearTimeout(timer);
    }
    void loadQuote([]);
  }, [items, isLoaded, session?.authenticated, session?.csrfToken, isSessionLoading, loadQuote]);

  const handleCheckoutSingle = async (productId: string) => {
    if (checkingItemId !== null) return;
    const targetItem = items.find((item) => item.productId === productId);
    if (!targetItem) return;

    if (session?.authenticated) {
      setCheckingItemId(productId);
      setModalErrorCode(null);
      try {
        const payload = buildCartQuoteItems([targetItem]);
        await fetchCartQuote(payload, undefined, session.csrfToken);
      } catch (err: unknown) {
        const formatted = formatCheckoutError(err);
        if (isSupplierBalanceCode(formatted.code)) {
          setCheckingItemId(null);
          setModalErrorCode(formatted.code!);
          setModalErrorMessage(formatted.message);
          setModalSupportUrl(formatted.supportUrl || null);
          return;
        }
      } finally {
        setCheckingItemId(null);
      }
    }

    selectItemForCheckout(productId);
    startTransition(() => {
      router.push('/checkout');
    });
  };

  const handleProceedToCheckout = async () => {
    if (items.length === 1 && items[0]) {
      await handleCheckoutSingle(items[0].productId);
    }
  };

  if (!isLoaded || isSessionLoading) {
    return <CartSkeleton />;
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 font-sans">
        <div className="mx-auto max-w-md text-center py-12 space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-none bg-slate-100 text-slate-400">
            <ShoppingCart className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Giỏ hàng của bạn đang trống
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
              Bạn chưa có sản phẩm nào trong giỏ hàng. Hãy khám phá các sản phẩm nổi bật và thêm vào giỏ nhé!
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/products"
              className="control inline-flex w-full items-center justify-center gap-2 bg-brand-500 px-6 text-xs sm:text-sm font-semibold text-white hover:bg-brand-600 transition"
            >
              <Package className="h-4 w-4" />
              <span>Khám phá sản phẩm ngay</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isMultiItem = distinctItemCount > 1;
  const isAuth = session?.authenticated === true;
  const checkoutAllowed = isAuth && quote?.checkoutAllowed === true && !isMultiItem;
  const displayTotalVnd = quote ? quote.totalVnd : estimatedTotalVnd;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-slate-800 transition">
            Trang chủ
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-brand-600 font-semibold">Giỏ hàng</span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Giỏ hàng của bạn
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Có <strong className="text-slate-800 font-semibold">{distinctItemCount}</strong> sản phẩm trong giỏ hàng.
            </p>
          </div>

          {showClearConfirm ? (
            <div className="flex items-center gap-2 self-start sm:self-auto rounded-none border border-rose-200 bg-rose-50/60 h-[var(--control-height)] px-3">
              <span className="text-xs text-rose-700 font-medium">Xác nhận xóa hết?</span>
              <button
                type="button"
                onClick={() => {
                  clearCart();
                  setShowClearConfirm(false);
                }}
                className="control-compact bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-700 transition justify-center"
              >
                Xóa
              </button>
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="control-compact border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition justify-center"
              >
                Hủy
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="control inline-flex items-center gap-1.5 self-start sm:self-auto border border-slate-200/80 px-3 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa toàn bộ giỏ hàng</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-6">
          {isMultiItem && (
            <div className="flex items-start gap-2.5 rounded-none border border-slate-200/80 bg-slate-50/80 p-3.5 text-xs text-slate-700">
              <AlertCircle className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
              <p className="leading-relaxed">
                Hiện tại, mỗi lần thanh toán chỉ áp dụng cho một sản phẩm. Các sản phẩm khác vẫn được giữ trong giỏ hàng.
              </p>
            </div>
          )}

          <div className="divide-y divide-slate-200/80">
            {items.map((item, idx) => (
              <CartItemRow
                key={item.productId}
                item={item}
                index={idx}
                serverLine={quote?.lines.find((l) => l.productId === item.productId)}
                checkoutDraft={checkoutDraft}
                isMultiItem={isMultiItem}
                checkingItemId={checkingItemId}
                onUpdateQuantity={updateQuantity}
                onRemoveItem={removeItem}
                onCheckoutSingle={(productId) => void handleCheckoutSingle(productId)}
              />
            ))}
          </div>

          <div className="py-4 border-y border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-emerald-50 text-emerald-600">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Bản quyền chính hãng</p>
                <p className="text-[11px] text-slate-400">Bảo hành 1 đổi 1</p>
              </div>
            </div>
            <div className="flex items-center gap-3 pt-3 sm:pt-0 sm:pl-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-blue-50 text-blue-600">
                <Zap className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Kích hoạt tự động</p>
                <p className="text-[11px] text-slate-400">Nhận ngay sau thanh toán</p>
              </div>
            </div>
            <div className="flex items-center gap-3 pt-3 sm:pt-0 sm:pl-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-purple-50 text-purple-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Hỗ trợ 24/7</p>
                <p className="text-[11px] text-slate-400">Qua Telegram Bot</p>
              </div>
            </div>
          </div>
        </div>

        <CartSummarySidebar
          distinctItemCount={distinctItemCount}
          totalQuantity={totalQuantity}
          displayTotalVnd={displayTotalVnd}
          isAuth={isAuth}
          isMultiItem={isMultiItem}
          isQuoting={isQuoting}
          quote={quote}
          quoteError={quoteError}
          quoteErrorCode={quoteErrorCode}
          quoteErrorSupportUrl={quoteErrorSupportUrl}
          checkoutAllowed={checkoutAllowed}
          checkingItemId={checkingItemId}
          onRetryQuote={() => void loadQuote(items, { csrfToken: session?.csrfToken })}
          onProceedToCheckout={() => void handleProceedToCheckout()}
        />
      </div>

      {modalErrorCode && (
        <SupplierBalanceNotice
          code={modalErrorCode}
          message={modalErrorMessage}
          supportUrl={modalSupportUrl}
          mode="modal"
          isOpen={Boolean(modalErrorCode)}
          onClose={() => setModalErrorCode(null)}
          onRetry={
            modalErrorCode === 'SUPPLIER_BALANCE_UNAVAILABLE'
              ? () => {
                  setModalErrorCode(null);
                  void loadQuote(items, { csrfToken: session?.csrfToken });
                }
              : undefined
          }
          isRetrying={isQuoting}
        />
      )}
    </div>
  );
}
