'use client';

import React, { useEffect, useState, useCallback, useTransition, useMemo } from 'react';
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
  QrCode,
} from 'lucide-react';
import { useCart, CartItem } from '@/lib/cart-context';
import {
  fetchCartQuote,
  CartQuoteData,
  formatVnd,
  formatCheckoutError,
  checkoutPurchaseInputs,
} from '@/lib/checkout-client';
import {
  SupplierBalanceNotice,
  isSupplierBalanceCode,
} from './supplier-balance-notice';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { CategoryBadge } from '@/components/Badge';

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

  const [quote, setQuote] = useState<CartQuoteData | null>(null);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteErrorCode, setQuoteErrorCode] = useState<string | null>(null);
  const [quoteErrorSupportUrl, setQuoteErrorSupportUrl] = useState<string | null>(null);
  const [checkingItemId, setCheckingItemId] = useState<string | null>(null);
  const [modalErrorCode, setModalErrorCode] = useState<string | null>(null);
  const [modalErrorMessage, setModalErrorMessage] = useState<string | null>(null);
  const [modalSupportUrl, setModalSupportUrl] = useState<string | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);
  const [, startTransition] = useTransition();

  // Fetch verified server quote
  const loadServerQuote = useCallback(
    async (currentItems: CartItem[], csrfToken?: string | null) => {
      if (currentItems.length === 0) {
        setQuote(null);
        setQuoteError(null);
        setQuoteErrorCode(null);
        setQuoteErrorSupportUrl(null);
        return;
      }

      setIsQuoting(true);
      setQuoteError(null);
      setQuoteErrorCode(null);
      setQuoteErrorSupportUrl(null);

      try {
        const quotePayload = currentItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          ...(checkoutPurchaseInputs(
            item.productType,
            item.purchaseRequirements,
            item.purchaseInputs,
          )
            ? {
                purchaseInputs: checkoutPurchaseInputs(
                  item.productType,
                  item.purchaseRequirements,
                  item.purchaseInputs,
                ),
              }
            : {}),
        }));

        const quoteData = await fetchCartQuote(quotePayload, undefined, csrfToken);
        setQuote(quoteData);
      } catch (err: unknown) {
        const formatted = formatCheckoutError(err);
        setQuoteError(formatted.message);
        setQuoteErrorCode(formatted.code || null);
        setQuoteErrorSupportUrl(formatted.supportUrl || null);
        setQuote(null);
      } finally {
        setIsQuoting(false);
      }
    },
    [],
  );

  // Trigger quote when items or session change
  useEffect(() => {
    if (!isLoaded || isSessionLoading) return;

    if (session?.authenticated && items.length > 0) {
      const timer = setTimeout(() => {
        loadServerQuote(items, session?.csrfToken);
      }, 350);
      return () => clearTimeout(timer);
    } else {
      setQuote(null);
      setQuoteError(null);
      setQuoteErrorCode(null);
      setQuoteErrorSupportUrl(null);
    }
  }, [
    items,
    isLoaded,
    session?.authenticated,
    session?.csrfToken,
    isSessionLoading,
    loadServerQuote,
  ]);

  const handleCheckoutSingle = async (productId: string) => {
    if (checkingItemId !== null) return;
    const targetItem = items.find((item) => item.productId === productId);
    if (!targetItem) return;

    // Preflight quote check if authenticated
    if (session?.authenticated) {
      setCheckingItemId(productId);
      setModalErrorCode(null);
      try {
        const payload = [
          {
            productId: targetItem.productId,
            quantity: targetItem.quantity,
            ...(checkoutPurchaseInputs(
              targetItem.productType,
              targetItem.purchaseRequirements,
              targetItem.purchaseInputs,
            )
              ? {
                  purchaseInputs: checkoutPurchaseInputs(
                    targetItem.productType,
                    targetItem.purchaseRequirements,
                    targetItem.purchaseInputs,
                  ),
                }
              : {}),
          },
        ];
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

  // Strictly flat loading skeleton matching layout
  if (!isLoaded || isSessionLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
        {/* Header Skeleton */}
        <div className="border-b border-slate-200/80 pb-5 space-y-3">
          <div className="h-4 w-32 rounded bg-slate-200 animate-pulse" />
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <div className="space-y-2">
              <div className="h-8 w-60 rounded-lg bg-slate-200 animate-pulse" />
              <div className="h-4 w-44 rounded bg-slate-200 animate-pulse" />
            </div>
            <div className="h-8 w-36 rounded-xl bg-slate-100 animate-pulse self-start sm:self-auto" />
          </div>
        </div>

        {/* Grid Skeleton */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-8 space-y-6">
            <div className="divide-y divide-slate-200/80 animate-pulse">
              {[1, 2].map((i) => (
                <div key={i} className="py-5 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 flex-1 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-slate-200 shrink-0" />
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="h-3.5 w-20 rounded bg-slate-200" />
                        <div className="h-5 w-48 sm:w-72 rounded bg-slate-200" />
                        <div className="h-3.5 w-32 rounded bg-slate-200" />
                      </div>
                    </div>
                    <div className="flex items-center gap-4 self-end sm:self-center shrink-0">
                      <div className="h-9 w-24 rounded-xl bg-slate-100" />
                      <div className="h-6 w-24 rounded bg-slate-200" />
                      <div className="h-8 w-8 rounded-lg bg-slate-100" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-5 lg:border-l lg:border-slate-200/80 lg:pl-8 animate-pulse">
            <div className="border-b border-slate-200/80 pb-3">
              <div className="h-5 w-36 rounded bg-slate-200" />
            </div>
            <div className="space-y-3 pt-1">
              <div className="flex justify-between">
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-4 w-10 rounded bg-slate-200" />
              </div>
              <div className="flex justify-between">
                <div className="h-4 w-24 rounded bg-slate-200" />
                <div className="h-4 w-10 rounded bg-slate-200" />
              </div>
              <div className="flex justify-between">
                <div className="h-4 w-32 rounded bg-slate-200" />
                <div className="h-4 w-20 rounded bg-slate-200" />
              </div>
              <div className="pt-3 border-t border-slate-200/80 flex justify-between items-baseline">
                <div className="h-5 w-36 rounded bg-slate-200" />
                <div className="h-7 w-28 rounded bg-slate-200" />
              </div>
              <div className="h-11 rounded-xl bg-slate-200 w-full mt-4" />
              <div className="h-10 rounded-xl bg-slate-100 w-full" />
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
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-brand-600 transition active:scale-95"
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
      {/* Flat Page Header */}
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
              Có <strong className="text-slate-800 font-semibold">{distinctItemCount}</strong> sản
              phẩm trong giỏ hàng.
            </p>
          </div>

          {/* Clear Cart with Inline Confirmation */}
          {showClearConfirm ? (
            <div className="flex items-center gap-2 self-start sm:self-auto rounded-xl border border-rose-200 bg-rose-50/60 p-1.5 px-3">
              <span className="text-xs text-rose-700 font-medium">Xác nhận xóa hết?</span>
              <button
                type="button"
                onClick={() => {
                  clearCart();
                  setShowClearConfirm(false);
                }}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 transition"
              >
                Xóa
              </button>
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              >
                Hủy
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-slate-200/80 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa toàn bộ giỏ hàng</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Split Layout */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left Column: Items List */}
        <div className="lg:col-span-8 space-y-6">
          {/* Concise Multi-item Guidance Banner */}
          {isMultiItem && (
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 text-xs text-slate-700">
              <AlertCircle className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
              <p className="leading-relaxed">
                Hiện tại, mỗi lần thanh toán chỉ áp dụng cho một sản phẩm. Các sản phẩm khác vẫn
                được giữ trong giỏ hàng.
              </p>
            </div>
          )}

          {/* Product Items List - Strictly Flat Canvas */}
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
                  className="py-5 first:pt-0 last:pb-0 space-y-3.5 transition"
                >
                  {/* Row 1: Product Info & Quantity Controls */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Left: Product Info (NO UUIDs shown) */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 font-bold text-xs border border-brand-200/80 shadow-2xs">
                        #{idx + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <CategoryBadge
                            label={item.categoryName || 'Sản phẩm số'}
                            maxWidthClass="max-w-full"
                            className="uppercase tracking-wider text-[10px]"
                          />
                        </div>
                        <Link
                          href={`/products/${item.slug}`}
                          className="text-sm sm:text-base font-bold text-slate-900 hover:text-brand-600 transition block leading-snug break-words line-clamp-2"
                        >
                          {item.title}
                        </Link>
                        {item.purchaseInputs && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            {item.purchaseInputs.customerEmail && (
                              <CategoryBadge
                                label={`Email: ${item.purchaseInputs.customerEmail}`}
                                maxWidthClass="max-w-full"
                                className="font-mono text-[10px]"
                              />
                            )}
                            {item.purchaseInputs.slotMonths && (
                              <CategoryBadge
                                label={`${item.purchaseInputs.slotMonths} tháng`}
                                maxWidthClass="max-w-full"
                                className="text-[10px]"
                              />
                            )}
                            {item.purchaseInputs.customerAccounts &&
                              item.purchaseInputs.customerAccounts.length > 0 && (
                                <CategoryBadge
                                  label={`${item.purchaseInputs.customerAccounts.length} tài khoản`}
                                  maxWidthClass="max-w-full"
                                  className="text-[10px]"
                                />
                              )}
                          </div>
                        )}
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
                    <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                      {/* Quantity Stepper with >=44px Touch Target */}
                      <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-0.5 shadow-2xs">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          className="flex h-8 w-8 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-500"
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
                            item.quantity >= 100 ||
                            (typeof maxStock === 'number' && item.quantity >= maxStock)
                          }
                          className="flex h-8 w-8 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-500"
                          aria-label="Tăng số lượng"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      {/* Line Total */}
                      <div className="text-right min-w-[90px]">
                        <span className="block text-sm sm:text-base font-bold text-slate-900 tabular-nums">
                          {formatVnd(lineTotal)}
                        </span>
                      </div>

                      {/* Remove Item Button */}
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId)}
                        className="flex h-8 w-8 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        aria-label="Xóa sản phẩm"
                        title="Xóa khỏi giỏ hàng"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Per-Product Actions: Pending Payment Recognition or Direct Checkout */}
                  {checkoutDraft?.paymentToken && checkoutDraft.productId === item.productId ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2.5 border-t border-dashed border-slate-100">
                      <div className="flex items-center gap-1.5 text-xs text-amber-700 font-medium">
                        <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                        <span>Có đơn hàng đang chờ thanh toán</span>
                      </div>
                      <div className="flex items-center gap-2 self-end justify-between sm:w-auto w-full sm:self-auto">
                        <button
                          type="button"
                          onClick={() => handleCheckoutSingle(item.productId)}
                          className="text-xs text-slate-500 hover:text-slate-800 underline px-1 py-1"
                        >
                          Tạo đơn mới
                        </button>
                        <Link
                          href={`/checkout/${checkoutDraft.paymentToken}`}
                          className="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white px-3.5 py-2 text-xs font-semibold shadow-2xs transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          <span>Xem đơn đang chờ thanh toán</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2.5 border-t border-dashed border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleCheckoutSingle(item.productId)}
                        disabled={maxStock === 0 || checkingItemId !== null}
                        aria-busy={checkingItemId === item.productId}
                        className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white px-4 py-2 text-xs font-semibold shadow-2xs transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                      >
                        {maxStock === 0 ? (
                          <span>Tạm hết hàng</span>
                        ) : checkingItemId === item.productId ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            <span>Đang kiểm tra khả năng cung cấp...</span>
                          </>
                        ) : (
                          <>
                            <Zap className="h-3.5 w-3.5" />
                            <span>
                              {isMultiItem
                                ? 'Thanh toán riêng sản phẩm này'
                                : 'Thanh toán sản phẩm này'}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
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

        {/* Right Column: Order Summary - Strictly Flat Sticky Column */}
        <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24 lg:border-l lg:border-slate-200/80 lg:pl-8">
          <div className="space-y-5">
            <div className="border-b border-slate-200/80 pb-3">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Tóm tắt giỏ hàng
              </h2>
            </div>

            {/* Price breakdown */}
            <div className="space-y-3 text-xs sm:text-sm" aria-live="polite">
              <div className="flex items-center justify-between text-slate-600">
                <span>Số loại sản phẩm:</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {distinctItemCount}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Tổng số lượng:</span>
                <span className="font-semibold text-slate-900 tabular-nums">{totalQuantity}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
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

              {/* Total Cart Reference Value */}
              <div className="pt-3 border-t border-slate-200/80 flex items-baseline justify-between">
                <div>
                  <span className="block text-sm font-bold text-slate-900">
                    Tổng giá trị giỏ hàng:
                  </span>
                  <span className="text-[11px] text-slate-400">Giá trị tham khảo toàn bộ giỏ</span>
                </div>
                <span className="text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
                  {formatVnd(displayTotalVnd)}
                </span>
              </div>
            </div>

            {/* Error Message if Quote Failed */}
            {quoteErrorCode && isSupplierBalanceCode(quoteErrorCode) ? (
              <SupplierBalanceNotice
                code={quoteErrorCode}
                message={quoteError}
                supportUrl={quoteErrorSupportUrl}
                mode="inline"
                onRetry={() => loadServerQuote(items, session?.csrfToken)}
                isRetrying={isQuoting}
              />
            ) : quoteError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                  <span>Không thể tạo báo giá</span>
                </div>
                <p className="text-[11px] leading-relaxed text-rose-700">{quoteError}</p>
                <button
                  type="button"
                  onClick={() => loadServerQuote(items, session?.csrfToken)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-900 underline hover:no-underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  Thử lại
                </button>
              </div>
            ) : null}

            {/* Summary Action Area: Clean Note or Single Checkout CTA */}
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
                /* Multi-item: Short Contextual Note (No disabled confusing button) */
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-800">Thanh toán theo từng sản phẩm</p>
                  <p className="leading-relaxed text-[11px] text-slate-500">
                    Vui lòng bấm{' '}
                    <strong className="text-brand-700">
                      &quot;Thanh toán riêng sản phẩm này&quot;
                    </strong>{' '}
                    tại sản phẩm bạn muốn mua.
                  </p>
                </div>
              ) : (
                /* Single Item Cart: Direct Checkout CTA */
                <button
                  type="button"
                  onClick={handleProceedToCheckout}
                  disabled={
                    !checkoutAllowed ||
                    isQuoting ||
                    isSupplierBalanceCode(quoteErrorCode) ||
                    checkingItemId !== null
                  }
                  aria-busy={isQuoting || checkingItemId !== null}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-brand-600 transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  {isQuoting || checkingItemId !== null ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Đang kiểm tra khả năng cung cấp...</span>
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
                className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              >
                <span>Tiếp tục mua sắm</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Supplier Balance Notice Modal */}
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
                  loadServerQuote(items, session?.csrfToken);
                }
              : undefined
          }
          isRetrying={isQuoting}
        />
      )}
    </div>
  );
}
