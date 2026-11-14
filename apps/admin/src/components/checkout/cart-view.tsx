'use client';

import React, { useEffect, useState, useCallback, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  ShieldCheck,
  Zap,
  AlertCircle,
  RefreshCw,
  LogIn,
  Package,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useCart, CartItem } from '@/lib/cart-context';
import {
  fetchCartQuote,
  CartQuoteData,
  formatVnd,
  formatCheckoutError,
} from '@/lib/checkout-client';
import { useCustomerAuth } from '@/lib/customer-auth-context';

export function CartView() {
  const router = useRouter();
  const {
    items,
    updateQuantity,
    removeItem,
    clearCart,
    isolateItemForCheckout,
    totalQuantity,
    estimatedTotalVnd,
    isLoaded,
  } = useCart();

  const { session, isLoading: isSessionLoading } = useCustomerAuth();

  const [quote, setQuote] = useState<CartQuoteData | null>(null);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteErrorCode, setQuoteErrorCode] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Fetch verified server quote
  const loadServerQuote = useCallback(async (currentItems: CartItem[]) => {
    if (currentItems.length === 0) {
      setQuote(null);
      setQuoteError(null);
      return;
    }

    setIsQuoting(true);
    setQuoteError(null);
    setQuoteErrorCode(null);

    try {
      const quotePayload = currentItems.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      }));

      const quoteData = await fetchCartQuote(quotePayload);
      setQuote(quoteData);
    } catch (err: unknown) {
      const formatted = formatCheckoutError(err);
      setQuoteError(formatted.message);
      setQuoteErrorCode(formatted.code || null);
      setQuote(null);
    } finally {
      setIsQuoting(false);
    }
  }, []);

  // Trigger quote when items or session change
  useEffect(() => {
    if (!isLoaded || isSessionLoading) return;

    if (session?.authenticated && items.length > 0) {
      const timer = setTimeout(() => {
        loadServerQuote(items);
      }, 350);
      return () => clearTimeout(timer);
    } else {
      setQuote(null);
      setQuoteError(null);
    }
  }, [items, isLoaded, session?.authenticated, isSessionLoading, loadServerQuote]);

  const handleCheckoutSingle = (productId: string) => {
    isolateItemForCheckout(productId);
    startTransition(() => {
      router.push('/checkout');
    });
  };

  const handleProceedToCheckout = () => {
    if (items.length === 1) {
      router.push('/checkout');
    }
  };

  if (!isLoaded || isSessionLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 font-sans">
        <div className="animate-pulse space-y-6">
          <div className="h-4 w-48 rounded bg-slate-200" />
          <div className="h-8 w-64 rounded-xl bg-slate-200" />
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-8 space-y-4">
              <div className="h-28 rounded-2xl bg-slate-200" />
              <div className="h-28 rounded-2xl bg-slate-200" />
            </div>
            <div className="lg:col-span-4">
              <div className="h-64 rounded-2xl bg-slate-200" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Empty cart view
  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 font-sans">
        <div className="mx-auto max-w-md text-center py-12 space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <ShoppingCart className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Giỏ hàng của bạn đang trống
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
              Bạn chưa thêm sản phẩm số nào vào giỏ hàng. Hãy khám phá kho bản quyền phần mềm và tài
              khoản chính hãng tại PhoStore!
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/products"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-slate-800 transition active:scale-95"
            >
              <Package className="h-4 w-4" />
              <span>Khám phá sản phẩm ngay</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isMultiItem = items.length > 1;
  const isAuth = session?.authenticated === true;
  const checkoutAllowed = isAuth && quote?.checkoutAllowed === true && !isMultiItem;
  const displayTotalVnd = quote ? quote.totalVnd : estimatedTotalVnd;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      {/* Open Page Header */}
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
              Có <strong className="text-slate-800 font-semibold">{totalQuantity}</strong> sản phẩm
              trong giỏ hàng.
            </p>
          </div>

          <button
            type="button"
            onClick={clearCart}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Xóa toàn bộ giỏ hàng</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Split Layout */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left Column: Items List */}
        <div className="lg:col-span-8 space-y-6">
          {/* Multi-item Guidance Alert */}
          {isMultiItem && (
            <div className="rounded-xl border border-amber-200/90 bg-amber-50/70 p-4 text-xs text-amber-900 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-amber-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>Lưu ý khi thanh toán</span>
              </div>

              <p className="text-xs leading-relaxed text-amber-800">
                Hệ thống hiện hỗ trợ thanh toán <strong>từng sản phẩm trong mỗi giao dịch</strong>{' '}
                để đảm bảo xử lý đơn hàng và giao sản phẩm chính xác.
              </p>

              <p className="text-xs leading-relaxed text-amber-700">
                Chọn <strong>&quot;Thanh toán riêng sản phẩm này&quot;</strong> để tiếp tục. Các sản
                phẩm còn lại vẫn được giữ nguyên trong giỏ hàng.
              </p>
            </div>
          )}

          {/* Product Items Table/List - Flat Canvas */}
          <div className="divide-y divide-slate-200/80">
            {items.map((item, idx) => {
              const serverLine = quote?.lines.find((l) => l.productId === item.productId);
              const unitPrice = serverLine ? serverLine.unitPriceVnd : item.priceVnd;
              const lineTotal = serverLine
                ? serverLine.lineTotalVnd
                : item.priceVnd * item.quantity;
              const maxStock = serverLine?.availableStock;

              return (
                <div
                  key={item.productId}
                  className="py-4 first:pt-0 last:pb-0 space-y-3 transition"
                >
                  {/* Row 1: Product Info & Quantity / Price Controls */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Left: Product Info */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 font-bold text-sm border border-brand-200 shadow-2xs">
                        #{idx + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                            {item.categoryName || 'Sản phẩm số'}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 truncate">
                            {item.slug}
                          </span>
                        </div>
                        <Link
                          href={`/products/${item.slug}`}
                          className="text-sm sm:text-base font-bold text-slate-900 hover:text-brand-600 transition block truncate"
                        >
                          {item.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-slate-500">
                          <span>
                            Đơn giá:{' '}
                            <strong className="text-slate-700 font-semibold tabular-nums">
                              {formatVnd(unitPrice)}
                            </strong>
                          </span>
                          {typeof maxStock === 'number' && (
                            <span className="text-[11px] text-emerald-600 font-medium">
                              (Còn lại: {maxStock})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Quantity Stepper, Line Total, Actions */}
                    <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                      {/* Stepper */}
                      <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 shadow-2xs">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent transition"
                          aria-label="Giảm số lượng"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-8 text-center text-xs font-bold text-slate-800 tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                          disabled={
                            item.quantity >= 10 ||
                            (typeof maxStock === 'number' && item.quantity >= maxStock)
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent transition"
                          aria-label="Tăng số lượng"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      {/* Line Total */}
                      <div className="text-right min-w-[90px]">
                        <span className="block text-sm sm:text-base font-bold text-brand-700 tabular-nums">
                          {formatVnd(lineTotal)}
                        </span>
                      </div>

                      {/* Remove Action */}
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        aria-label="Xóa sản phẩm"
                        title="Xóa khỏi giỏ hàng"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Single Checkout CTA for multi-item cart */}
                  {isMultiItem && (
                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2.5 border-t border-dashed border-slate-100">
                      <span className="text-[11px] text-slate-400 sm:hidden">
                        Thanh toán sản phẩm này:
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCheckoutSingle(item.productId)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-50 border border-brand-200/80 px-3.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 hover:border-brand-300 transition active:scale-95 shadow-2xs"
                      >
                        <Zap className="h-3.5 w-3.5 text-brand-600" />
                        <span>Thanh toán riêng sản phẩm này</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Flat Trust Strip */}
          <div className="py-4 border-y border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Bản quyền chính hãng</p>
                <p className="text-[11px] text-slate-400">Bảo hành 1 đổi 1</p>
              </div>
            </div>
            <div className="flex items-center gap-3 pt-3 sm:pt-0 sm:pl-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Zap className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Kích hoạt tự động</p>
                <p className="text-[11px] text-slate-400">Nhận ngay sau thanh toán</p>
              </div>
            </div>
            <div className="flex items-center gap-3 pt-3 sm:pt-0 sm:pl-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Hỗ trợ 24/7</p>
                <p className="text-[11px] text-slate-400">Qua Telegram Bot</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Order Summary & Quote - Flat Sticky Column */}
        <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24 lg:border-l lg:border-slate-200/80 lg:pl-8">
          <div className="space-y-5">
            <div className="border-b border-slate-200/80 pb-3">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Tóm tắt đơn hàng
              </h2>
            </div>

            {/* Price breakdown */}
            <div className="space-y-3 text-xs sm:text-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span>Số lượng sản phẩm:</span>
                <span className="font-semibold text-slate-800 tabular-nums">{totalQuantity}</span>
              </div>
              <div className="flex items-center justify-between text-slate-500">
                <span>Phí giao dịch payOS:</span>
                <span className="font-semibold text-emerald-600">Miễn phí 100%</span>
              </div>

              {/* Server Quote Status */}
              {isAuth && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Trạng thái báo giá:</span>
                    {isQuoting ? (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <RefreshCw className="h-3 w-3 animate-spin text-brand-600" />
                        Đang đối soát...
                      </span>
                    ) : quote ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        Đã xác thực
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

              {/* Total Row */}
              <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between">
                <div>
                  <span className="block text-sm font-bold text-slate-900">Tổng thanh toán:</span>
                  <span className="text-[11px] text-slate-400">Đã bao gồm VAT nếu áp dụng</span>
                </div>
                <span className="text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
                  {formatVnd(displayTotalVnd)}
                </span>
              </div>
            </div>

            {/* Error Message if Quote Failed */}
            {quoteError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                  <span>Không thể tạo báo giá ({quoteErrorCode || 'Lỗi'})</span>
                </div>
                <p className="text-[11px] leading-relaxed text-rose-700">{quoteError}</p>
                <button
                  type="button"
                  onClick={() => loadServerQuote(items)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-900 underline hover:no-underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  Thử đối soát lại
                </button>
              </div>
            )}

            {/* CTA Buttons */}
            <div className="space-y-3 pt-1">
              {!isAuth ? (
                <div className="space-y-2">
                  <Link
                    href={`/login?returnUrl=${encodeURIComponent('/cart')}`}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-slate-800 transition active:scale-95"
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
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-slate-200 px-6 py-2.5 text-xs sm:text-sm font-semibold text-slate-400 cursor-not-allowed"
                  >
                    <span>Vui lòng chọn 1 sản phẩm</span>
                  </button>
                  <p className="text-[11px] text-center text-slate-500 leading-relaxed">
                    Bấm &quot;Thanh toán riêng sản phẩm này&quot; ở danh sách bên trái để tiếp tục.
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleProceedToCheckout}
                  disabled={!checkoutAllowed || isQuoting}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-slate-800 transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
                >
                  {isQuoting ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Đang kiểm tra báo giá...</span>
                    </>
                  ) : (
                    <>
                      <span>Tiến hành thanh toán</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              )}

              <Link
                href="/products"
                className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              >
                <span>Tiếp tục xem sản phẩm khác</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
