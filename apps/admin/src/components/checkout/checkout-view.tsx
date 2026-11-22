'use client';

import React, { useEffect, useState, useCallback, useId } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CreditCard,
  ShieldCheck,
  Zap,
  Lock,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  RefreshCw,
  LogIn,
  CheckCircle2,
  Package,
  QrCode,
  Wallet,
  PlusCircle,
  User,
  ShoppingBag,
  Clock,
} from 'lucide-react';
import { useCart, CartItem } from '@/lib/cart-context';
import {
  fetchCartQuote,
  createCheckout,
  CartQuoteData,
  formatVnd,
  formatCheckoutError,
  checkoutPurchaseInputs,
} from '@/lib/checkout-client';
import { checkoutPaymentCache } from '@/lib/query-cache';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { useNotifications } from '@/lib/notifications';
import { CheckoutCouponSection } from './checkout-coupon-section';
import { CategoryBadge, StatusBadge } from '@/components/Badge';
import {
  SupplierBalanceNotice,
  isSupplierBalanceCode,
} from './supplier-balance-notice';
import { fetchCustomerWallet } from '@/lib/customer-wallet-client';
import { WalletTopupModal } from '@/components/customer-wallet/wallet-topup-modal';

type CheckoutSubmitState = 'idle' | 'creating' | 'navigating';

export function CheckoutView() {
  const router = useRouter();
  const formId = useId();
  const notifications = useNotifications();
  const {
    items,
    checkoutDraft,
    selectItemForCheckout,
    setCheckoutQuoteSnapshot,
    setCheckoutPaymentToken,
    setCheckoutIdempotencyKey,
    totalQuantity,
    isLoaded,
  } = useCart();

  const { session, isLoading: isSessionLoading } = useCustomerAuth();

  const [quote, setQuote] = useState<CartQuoteData | null>(null);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteErrorCode, setQuoteErrorCode] = useState<string | null>(null);
  const [quoteErrorSupportUrl, setQuoteErrorSupportUrl] = useState<string | null>(null);
  // Keep the latest code without changing loadCheckoutQuote's identity and
  // retriggering the automatic quote effect on every apply/remove/failure.
  const couponCode = React.useRef<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const couponToastId = React.useRef<string | null>(null);
  const submitToastId = React.useRef<string | null>(null);

  useEffect(() => () => {
    if (couponToastId.current) notifications.dismiss(couponToastId.current);
    if (submitToastId.current) notifications.dismiss(submitToastId.current);
  }, [notifications]);

  const [submitState, setSubmitState] = useState<CheckoutSubmitState>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [submitErrorSupportUrl, setSubmitErrorSupportUrl] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'PAYOS_QR' | 'WALLET'>('PAYOS_QR');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [isWalletLoading, setIsWalletLoading] = useState(false);
  const [isTopupModalOpen, setIsTopupModalOpen] = useState(false);
  const quoteRequestId = React.useRef(0);
  const quoteAbort = React.useRef<AbortController | null>(null);
  const submitLock = React.useRef(false);
  const cancelCheckoutQuote = useCallback(() => {
    ++quoteRequestId.current;
    quoteAbort.current?.abort();
  }, []);

  const checkoutItem = checkoutDraft || (items.length === 1 ? items[0] : null);

  useEffect(() => {
    if (isLoaded && items.length === 1 && !checkoutDraft) {
      selectItemForCheckout(items[0]!.productId);
    }
  }, [isLoaded, items, checkoutDraft, selectItemForCheckout]);

  const loadWalletBalance = useCallback(async () => {
    if (!session?.authenticated) return;
    setIsWalletLoading(true);
    try {
      const data = await fetchCustomerWallet();
      setWalletBalance(data.availableBalanceVnd);
    } catch {
      // Wallet might not be enabled or user not logged in
    } finally {
      setIsWalletLoading(false);
    }
  }, [session?.authenticated]);

  useEffect(() => {
    loadWalletBalance();
  }, [loadWalletBalance]);

  // Fetch quote for the checkout item with optional coupon
  const loadCheckoutQuote = useCallback(
    async (
      currentItems: CartItem[],
      csrfToken?: string | null,
      customCouponCode?: string | null,
    ) => {
      if (currentItems.length === 0) {
        setQuote(null);
        return;
      }

      setIsQuoting(true);
      setQuoteError(null);
      setQuoteErrorCode(null);
      setQuoteErrorSupportUrl(null);
      const requestId = ++quoteRequestId.current;
      quoteAbort.current?.abort();
      const controller = new AbortController();
      quoteAbort.current = controller;

      const effectiveCoupon =
        customCouponCode !== undefined ? customCouponCode : couponCode.current;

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

        const quoteData = await fetchCartQuote(
          {
            items: quotePayload,
            ...(effectiveCoupon ? { discountCode: effectiveCoupon } : {}),
          },
          controller.signal,
          csrfToken,
        );
        if (requestId !== quoteRequestId.current) return;
        setQuote(quoteData);
        if (quoteData.appliedCode) {
          couponCode.current = quoteData.appliedCode.code;
        } else if (effectiveCoupon) {
          couponCode.current = null;
        }
        const line = quoteData.lines[0];
        if (line) setCheckoutQuoteSnapshot(line.productId, line.unitPriceVnd, line.version);
      } catch (err: unknown) {
        const formatted = formatCheckoutError(err);
        if (requestId === quoteRequestId.current && !controller.signal.aborted) {
          if (effectiveCoupon) {
            setCouponError(formatted.message);
            if (couponToastId.current) notifications.dismiss(couponToastId.current);
            couponToastId.current = notifications.notify({
              kind: 'error',
              title: 'Không thể áp dụng mã giảm giá',
              description: formatted.message,
            });
          }
          if (
            formatted.code?.startsWith('DISCOUNT_') ||
            formatted.code === 'DISCOUNTS_UNAVAILABLE' ||
            formatted.code === 'MULTI_ITEM_DISCOUNT_UNSUPPORTED'
          ) {
            couponCode.current = null;
            // Re-fetch base quote without coupon so customer can continue
            try {
              const basePayload = currentItems.map((item) => ({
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
              const baseQuote = await fetchCartQuote(
                { items: basePayload },
                controller.signal,
                csrfToken,
              );
              if (requestId === quoteRequestId.current && !controller.signal.aborted) {
                setQuote(baseQuote);
                const line = baseQuote.lines[0];
                if (line) setCheckoutQuoteSnapshot(line.productId, line.unitPriceVnd, line.version);
              }
            } catch (baseError: unknown) {
              if (requestId === quoteRequestId.current && !controller.signal.aborted) {
                const baseFormatted = formatCheckoutError(baseError);
                setQuoteError(baseFormatted.message);
                setQuoteErrorCode(baseFormatted.code || null);
                setQuoteErrorSupportUrl(baseFormatted.supportUrl || null);
                setQuote(null);
              }
            }
          } else {
            setQuoteError(formatted.message);
            setQuoteErrorCode(formatted.code || null);
            setQuoteErrorSupportUrl(formatted.supportUrl || null);
            setQuote(null);
          }
        }
      } finally {
        if (requestId === quoteRequestId.current) setIsQuoting(false);
      }
    },
    [setCheckoutQuoteSnapshot, notifications],
  );

  const handleApplyCoupon = (codeToApply: string) => {
    setCouponError(null);
    if (couponToastId.current) notifications.dismiss(couponToastId.current);
    if (checkoutItem) {
      void loadCheckoutQuote([checkoutItem], session?.csrfToken, codeToApply);
    }
  };

  const handleRemoveCoupon = () => {
    couponCode.current = null;
    setCouponError(null);
    if (couponToastId.current) notifications.dismiss(couponToastId.current);
    if (checkoutItem) {
      void loadCheckoutQuote([checkoutItem], session?.csrfToken, null);
    }
  };

  useEffect(() => {
    if (!isLoaded || isSessionLoading) return;

    if (session?.authenticated && checkoutItem) {
      void loadCheckoutQuote([checkoutItem], session?.csrfToken);
    }
    return cancelCheckoutQuote;
  }, [
    checkoutItem,
    isLoaded,
    session?.authenticated,
    session?.csrfToken,
    isSessionLoading,
    loadCheckoutQuote,
    cancelCheckoutQuote,
  ]);

  useEffect(() => {
    if (!quote || !checkoutItem || submitState !== 'idle') return;
    const timer = setTimeout(
      () => {
        void loadCheckoutQuote([checkoutItem], session?.csrfToken, couponCode.current);
      },
      Math.max(1000, Date.parse(quote.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [quote, checkoutItem, submitState, session?.csrfToken, loadCheckoutQuote]);

  // Handle single item selection if multi-SKU is present
  const handleSelectSingleSKU = (productId: string) => {
    selectItemForCheckout(productId);
  };

  // Submit checkout
  const handleCreateCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      submitLock.current ||
      submitState !== 'idle' ||
      !checkoutItem ||
      !quote ||
      !quote.quoteToken ||
      quote.lines[0]?.productId !== checkoutItem.productId ||
      quote.lines[0]?.quantity !== checkoutItem.quantity ||
      Date.parse(quote.expiresAt) <= Date.now()
    )
      return;

    if (paymentMethod === 'WALLET') {
      if (!session?.authenticated) {
        setSubmitError('Vui lòng đăng nhập tài khoản để sử dụng số dư ví PhoStore.');
        return;
      }
      if (walletBalance !== null && walletBalance < quote.totalVnd) {
        setSubmitError(
          `Số dư ví không đủ để thanh toán. Bạn còn thiếu ${formatVnd(quote.totalVnd - walletBalance)}.`,
        );
        return;
      }
    }

    submitLock.current = true;

    const targetItem = checkoutItem;
    setSubmitState('creating');
    if (submitToastId.current) notifications.dismiss(submitToastId.current);
    setSubmitError(null);
    setSubmitErrorCode(null);
    setSubmitErrorSupportUrl(null);

    try {
      const randomSuffix = Math.random().toString(36).substring(2, 10);
      const idempotencyKey =
        checkoutDraft?.idempotencyKey ??
        `ck_${Date.now()}_${targetItem.productId.substring(0, 8)}_${randomSuffix}`;
      setCheckoutIdempotencyKey(idempotencyKey);

      const paymentView = await createCheckout(
        {
          productId: targetItem.productId,
          quantity: targetItem.quantity,
          idempotencyKey,
          paymentMethod,
          ...(quote.appliedCode ? { discountCode: quote.appliedCode.code } : {}),
          ...(quote?.quoteToken ? { quoteToken: quote.quoteToken } : {}),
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
        undefined,
        session?.csrfToken,
      );

      // Seed in-memory cache to guarantee instant render without empty/loading flash
      checkoutPaymentCache.set(paymentView.token, paymentView);
      setCheckoutPaymentToken(paymentView.token);

      setSubmitState('navigating');
      router.push(`/checkout/${paymentView.token}`);
    } catch (err: unknown) {
      const formatted = formatCheckoutError(err);
      setSubmitError(formatted.message);
      setSubmitErrorCode(formatted.code || null);
      setSubmitErrorSupportUrl(formatted.supportUrl || null);
      if (!isSupplierBalanceCode(formatted.code)) {
        submitToastId.current = notifications.notify({
          kind: 'error',
          title:
            formatted.code === 'SALES_MAINTENANCE'
              ? 'Cửa hàng tạm dừng nhận đơn'
              : 'Không thể tạo thanh toán',
          description: formatted.message,
        });
      }
      setSubmitState('idle');
      submitLock.current = false;
      if (formatted.code === 'QUOTE_CHANGED' || (formatted.code && formatted.code.startsWith('DISCOUNT_')))
        void loadCheckoutQuote([targetItem], session?.csrfToken, couponCode.current);
    }
  };

  if (!isLoaded || isSessionLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 font-sans">
        <div className="animate-pulse space-y-6">
          <div className="h-4 w-48 rounded bg-slate-200" />
          <div className="h-8 w-64 rounded-xl bg-slate-200" />
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-4">
              <div className="h-44 rounded-2xl bg-slate-200" />
              <div className="h-32 rounded-2xl bg-slate-200" />
            </div>
            <div className="lg:col-span-5">
              <div className="h-64 rounded-2xl bg-slate-200" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Auth requirement guard
  if (!session?.authenticated) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 font-sans">
        <div className="mx-auto max-w-md text-center py-12 space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Lock className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Yêu cầu đăng nhập tài khoản
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
              Để bảo vệ quyền sở hữu bản quyền số và liên kết lịch sử đơn hàng chính chủ, quý khách
              vui lòng đăng nhập trước khi tạo cổng thanh toán payOS.
            </p>
          </div>
          <div className="space-y-3 pt-2">
            <Link
              href={`/login?returnUrl=${encodeURIComponent('/checkout')}`}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition active:scale-95"
            >
              <LogIn className="h-4 w-4" />
              <span>Đăng nhập ngay</span>
            </Link>
            <Link
              href="/cart"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <span>Quay lại giỏ hàng</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Empty cart guard
  if (items.length === 0 && !checkoutItem) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 font-sans">
        <div className="mx-auto max-w-md text-center py-12 space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Giỏ hàng đang trống
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
              Bạn chưa có sản phẩm nào để tiến hành thanh toán. Vui lòng chọn sản phẩm bạn muốn mua.
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/products"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition active:scale-95"
            >
              <Package className="h-4 w-4" />
              <span>Xem danh mục sản phẩm</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Multi-item Cart Guidance - Strictly Flat Canvas
  if (items.length > 1 && !checkoutDraft) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
        <div className="border-b border-slate-200/80 pb-5 space-y-3">
          <div className="flex items-center justify-between md:flex-row flex-col gap-4">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
              <Link href="/" className="hover:text-slate-800 transition">
                Trang chủ
              </Link>
              <span className="text-slate-300">/</span>
              <Link href="/cart" className="hover:text-slate-800 transition">
                Giỏ hàng
              </Link>
              <span className="text-slate-300">/</span>
              <span className="text-brand-600 font-semibold">Chọn sản phẩm thanh toán</span>
            </nav>
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Chọn sản phẩm thanh toán
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Hiện tại, mỗi giao dịch VietQR payOS áp dụng cho một sản phẩm. Các sản phẩm khác vẫn
              được giữ an toàn trong giỏ hàng.
            </p>
          </div>
        </div>

        {/* Flat items list */}
        <div className="divide-y divide-slate-200/80">
          {items.map((item, idx) => (
            <div
              key={item.productId}
              className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 font-bold text-xs border border-brand-200/80 shadow-2xs">
                  #{idx + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <CategoryBadge
                    label={item.categoryName || 'Sản phẩm số'}
                    maxWidthClass="max-w-full"
                    className="uppercase tracking-wider text-[10px]"
                  />
                  <h3 className="mt-1 text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {item.title}
                  </h3>
                  <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                    <span>
                      Số lượng: <strong className="text-slate-800">{item.quantity}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Đơn giá:{' '}
                      <strong className="text-slate-800 tabular-nums">
                        {formatVnd(item.priceVnd)}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 block">Thành tiền</span>
                  <span className="text-sm sm:text-base font-bold text-brand-700 tabular-nums">
                    {formatVnd(item.priceVnd * item.quantity)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectSingleSKU(item.productId)}
                  className="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white px-4 py-2 text-xs font-semibold shadow-2xs transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Thanh toán riêng sản phẩm này</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Exact Single Item Checkout
  const singleItem = checkoutItem!;
  const serverLine = quote?.lines[0];
  const finalUnitPrice = serverLine ? serverLine.unitPriceVnd : singleItem.priceVnd;
  const finalTotalVnd = serverLine
    ? serverLine.lineTotalVnd
    : singleItem.priceVnd * singleItem.quantity;
  const payableAmount = quote ? quote.totalVnd : finalTotalVnd;
  const isOutOfStock =
    typeof serverLine?.availableStock === 'number' &&
    serverLine.availableStock < singleItem.quantity;
  const isPriceChanged = Boolean(serverLine && serverLine.unitPriceVnd !== singleItem.priceVnd);
  const isWalletInsufficient = Boolean(
    paymentMethod === 'WALLET' &&
      session?.authenticated &&
      walletBalance !== null &&
      walletBalance < payableAmount,
  );
  const isWalletUnauthenticated = Boolean(paymentMethod === 'WALLET' && !session?.authenticated);
  const isCheckoutBlocked = Boolean(
    !quote ||
      !quote.quoteToken ||
      quote.lines[0]?.productId !== singleItem.productId ||
      quote.lines[0]?.quantity !== singleItem.quantity ||
      isOutOfStock ||
      quote.checkoutAllowed === false ||
      isSupplierBalanceCode(quoteErrorCode) ||
      isSupplierBalanceCode(submitErrorCode) ||
      isWalletInsufficient ||
      isWalletUnauthenticated,
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      {/* Open Page Header */}
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <div className="flex items-center justify-between">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
            <Link href="/" className="hover:text-slate-800 transition">
              Trang chủ
            </Link>
            <span className="text-slate-300">/</span>
            <Link href="/cart" className="hover:text-slate-800 transition">
              Giỏ hàng
            </Link>
            <span className="text-slate-300">/</span>
            <span className="text-brand-600 font-semibold">Xác nhận đơn hàng</span>
          </nav>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Xác nhận đơn hàng & Thanh toán
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Kiểm tra thông tin chi tiết và khởi tạo cổng thanh toán tự động VietQR qua payOS.
            </p>
          </div>
          <StatusBadge
            tone="neutral"
            icon={<Clock className="h-3.5 w-3.5 text-slate-400" />}
            className="self-start sm:self-auto"
          >
            Chưa tạo yêu cầu thanh toán
          </StatusBadge>
        </div>
      </div>

      <form
        id={formId}
        onSubmit={handleCreateCheckout}
        className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start"
      >
        {/* Left Column: Flat Sections for Order Snapshot, Account, and Payment Method */}
        <div className="lg:col-span-7 divide-y divide-slate-200/80">
          {/* Flat Section 1: Sản phẩm đăng ký mua */}
          <div className="pb-6 space-y-4">
            <div className="flex items-center justify-between pb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Sản phẩm đăng ký mua
              </span>
              <Link href="/cart" className="text-xs font-semibold text-brand-600 hover:underline">
                Đổi sản phẩm
              </Link>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 border border-brand-200 font-bold shadow-2xs">
                <Package className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <CategoryBadge
                  label={singleItem.categoryName || 'Sản phẩm số'}
                  maxWidthClass="max-w-full"
                  className="uppercase tracking-wider text-[10px]"
                />
                <h2 className="mt-1 text-base sm:text-lg font-bold text-slate-900">
                  {singleItem.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>
                    Số lượng: <strong className="text-slate-800">{singleItem.quantity}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Đơn giá:{' '}
                    <strong className="text-slate-800 tabular-nums">
                      {formatVnd(finalUnitPrice)}
                    </strong>
                  </span>
                  {typeof serverLine?.availableStock === 'number' && (
                    <>
                      <span>•</span>
                      <span
                        className={
                          isOutOfStock
                            ? 'text-rose-600 font-semibold'
                            : 'text-emerald-600 font-medium'
                        }
                      >
                        {isOutOfStock ? 'Tạm hết hàng' : `Còn lại: ${serverLine.availableStock}`}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Purchase Requirements Review (Strict Flat UI) */}
            {singleItem.purchaseInputs && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Thông tin kích hoạt đã cung cấp
                </span>
                <div className="space-y-1.5 text-xs">
                  {singleItem.purchaseInputs.customerEmail && (
                    <div className="flex items-center justify-between text-slate-700 bg-slate-50 px-3 py-2 rounded-lg">
                      <span className="text-slate-500">Email kích hoạt:</span>
                      <span className="font-mono font-medium">
                        {singleItem.purchaseInputs.customerEmail}
                      </span>
                    </div>
                  )}
                  {singleItem.purchaseInputs.slotMonths && (
                    <div className="flex items-center justify-between text-slate-700 bg-slate-50 px-3 py-2 rounded-lg">
                      <span className="text-slate-500">Thời hạn gói:</span>
                      <span className="font-medium">
                        {singleItem.purchaseInputs.slotMonths} tháng
                      </span>
                    </div>
                  )}
                  {singleItem.purchaseInputs.customerAccounts &&
                    singleItem.purchaseInputs.customerAccounts.length > 0 && (
                      <div className="space-y-1 bg-slate-50 p-3 rounded-lg">
                        <span className="text-slate-500 block mb-1">
                          Tài khoản nâng cấp ({singleItem.purchaseInputs.customerAccounts.length}):
                        </span>
                        {singleItem.purchaseInputs.customerAccounts.map((acc, i) => (
                          <div
                            key={i}
                            className="font-mono text-[11px] text-slate-800 pl-2 border-l border-brand-300"
                          >
                            #{i + 1}: {acc}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            )}

            {/* Price change notice if applicable */}
            {isPriceChanged && serverLine && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Đơn giá đã được cập nhật từ máy chủ</p>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  Đơn giá thực tế hiện tại là{' '}
                  <strong className="tabular-nums">{formatVnd(serverLine.unitPriceVnd)}</strong>{' '}
                  (trước đó: {formatVnd(singleItem.priceVnd)}).
                </p>
              </div>
            )}

            {/* Stock insufficient notice if applicable */}
            {isOutOfStock && serverLine && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                  <span>Tồn kho không đủ</span>
                </div>
                <p className="text-[11px] leading-relaxed text-rose-700">
                  Kho hàng hiện chỉ còn <strong>{serverLine.availableStock}</strong> sản phẩm, không
                  đủ số lượng <strong>{singleItem.quantity}</strong> bạn đặt mua. Vui lòng quay lại
                  giỏ hàng để điều chỉnh số lượng.
                </p>
              </div>
            )}

            {/* Revalidation subtle status */}
            <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  {isQuoting
                    ? 'Đang kiểm tra giá và tồn kho...'
                    : quote
                      ? 'Giá và tồn kho đã được xác nhận'
                      : 'Đang kiểm tra tồn kho...'}
                </span>
              </span>
            </div>
          </div>

          {/* Flat Section 2: Thông tin nhận bản quyền */}
          <div className="py-6 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <User className="h-4 w-4 text-brand-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Thông tin nhận bản quyền
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-1">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                  Email tài khoản
                </span>
                <strong className="text-slate-900 font-semibold text-sm truncate block mt-0.5">
                  {session.email || 'Tài khoản Telegram / Khách'}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                  Kênh giao dịch
                </span>
                <strong className="text-slate-900 font-semibold text-sm block mt-0.5">
                  PhoStore Website (payOS)
                </strong>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
              Mã kích hoạt hoặc thông tin bản quyền số sẽ được lưu trữ an toàn trong mục{' '}
              <strong className="text-slate-600">Lịch sử đơn hàng</strong> tại tài khoản này sau khi
              thanh toán thành công.
            </p>
          </div>

          {/* Flat Section 3: Phương thức thanh toán */}
          <div className="pt-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900">
              <CreditCard className="h-4 w-4 text-brand-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Phương thức thanh toán
              </h3>
            </div>

            <div className="space-y-3">
              {/* Option 1: VietQR payOS */}
              <label
                onClick={() => setPaymentMethod('PAYOS_QR')}
                className={`flex items-start gap-3.5 p-3.5 rounded-xl border cursor-pointer transition ${
                  paymentMethod === 'PAYOS_QR'
                    ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-500'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="checkoutPaymentMethod"
                  value="PAYOS_QR"
                  checked={paymentMethod === 'PAYOS_QR'}
                  onChange={() => setPaymentMethod('PAYOS_QR')}
                  className="mt-1 h-4 w-4 text-brand-600 border-slate-300 focus:ring-brand-500"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <QrCode className="h-4 w-4 text-brand-600" />
                    <span className="text-sm font-bold text-slate-900">
                      Chuyển khoản VietQR (payOS)
                    </span>
                    <StatusBadge tone="success" className="text-[10px]">
                      Miễn phí
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Tạo mã VietQR tự động chuẩn NAPAS 24/7. Quét mã bằng ứng dụng ngân hàng bất kỳ để
                    hoàn tất.
                  </p>
                </div>
              </label>

              {/* Option 2: Customer Wallet */}
              <label
                onClick={() => setPaymentMethod('WALLET')}
                className={`flex items-start gap-3.5 p-3.5 rounded-xl border cursor-pointer transition ${
                  paymentMethod === 'WALLET'
                    ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-500'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="checkoutPaymentMethod"
                  value="WALLET"
                  checked={paymentMethod === 'WALLET'}
                  onChange={() => setPaymentMethod('WALLET')}
                  className="mt-1 h-4 w-4 text-brand-600 border-slate-300 focus:ring-brand-500"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <Wallet className="h-4 w-4 text-brand-600" />
                    <span className="text-sm font-bold text-slate-900">Số dư ví PhoStore</span>
                    {session?.authenticated && walletBalance !== null && (
                      <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md tabular-nums">
                        Khả dụng: {formatVnd(walletBalance)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Trừ trực tiếp từ số dư tài khoản của bạn, kích hoạt đơn hàng tức thì không cần
                    chuyển khoản ngân hàng.
                  </p>

                  {/* Wallet status detail when selected */}
                  {paymentMethod === 'WALLET' && (
                    <div className="mt-3 pt-3 border-t border-slate-200/80">
                      {!session?.authenticated ? (
                        <div className="text-xs text-slate-600 flex items-center justify-between">
                          <span>Vui lòng đăng nhập để sử dụng số dư ví.</span>
                          <Link
                            href={`/login?returnUrl=${encodeURIComponent('/checkout')}`}
                            className="font-semibold text-brand-600 hover:underline"
                          >
                            Đăng nhập ngay
                          </Link>
                        </div>
                      ) : isWalletLoading ? (
                        <div className="text-xs text-slate-400 flex items-center gap-2">
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          <span>Đang kiểm tra số dư ví...</span>
                        </div>
                      ) : isWalletInsufficient ? (
                        <div className="space-y-2">
                          <div className="text-xs text-rose-700 flex items-center gap-1.5 font-medium">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              Số dư hiện tại ({formatVnd(walletBalance ?? 0)}) không đủ. Còn thiếu{' '}
                              <strong>{formatVnd(payableAmount - (walletBalance ?? 0))}</strong>.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setIsTopupModalOpen(true);
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 active:scale-95 transition"
                          >
                            <PlusCircle className="h-3.5 w-3.5" />
                            <span>
                              Nạp thêm {formatVnd(payableAmount - (walletBalance ?? 0))} vào ví
                            </span>
                          </button>
                        </div>
                      ) : (
                        <div className="text-xs text-emerald-700 flex items-center gap-1.5 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Số dư ví khả dụng ({formatVnd(walletBalance ?? 0)}) đủ để thanh toán đơn
                            hàng này.
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Right Column: Sticky Order Summary & Submission - Flat */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24 lg:border-l lg:border-slate-200/80 lg:pl-8">
          <div className="space-y-5">
            <div className="border-b border-slate-200/80 pb-3">
              <h2 className="text-base font-bold text-slate-900 tracking-tight">
                Tóm tắt thanh toán
              </h2>
            </div>

            {/* Coupon Section */}
            <CheckoutCouponSection
              appliedCode={quote?.appliedCode || null}
              isQuoting={isQuoting}
              quoteError={couponError}
              onApplyCode={handleApplyCoupon}
              onRemoveCode={handleRemoveCoupon}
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

              <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between">
                <div>
                  <span className="block text-sm font-bold text-slate-900">
                    Tổng tiền thanh toán:
                  </span>
                  <span className="text-[11px] text-slate-400">Cố định theo mã đơn payOS</span>
                </div>
                <span className="text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
                  {formatVnd(quote ? quote.totalVnd : finalTotalVnd)}
                </span>
              </div>
            </div>

            {/* Error banners */}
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
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>
                    {submitErrorCode === 'SALES_MAINTENANCE'
                      ? 'Cửa hàng tạm dừng nhận đơn'
                      : 'Không thể tạo cổng thanh toán'}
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
                onRetry={() =>
                  loadCheckoutQuote([singleItem], session?.csrfToken, couponCode.current)
                }
                isRetrying={isQuoting}
                backHref="/cart"
                backLabel="Quay lại giỏ hàng"
              />
            ) : quoteError && !submitError ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>Cảnh báo báo giá</span>
                </div>
                <p className="text-[11px] leading-relaxed">{quoteError}</p>
              </div>
            ) : null}

            {/* Submit Button */}
            <div className="pt-1 space-y-3">
              <button
                type="submit"
                disabled={submitState !== 'idle' || isQuoting || isCheckoutBlocked}
                aria-busy={submitState !== 'idle'}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-slate-800 transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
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
                ) : isSupplierBalanceCode(submitErrorCode) ||
                  isSupplierBalanceCode(quoteErrorCode) ? (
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
                <span>Thanh toán tự động 24/7 qua cổng VietQR payOS</span>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Quick Top-up Modal for Insufficient Wallet Balance */}
      <WalletTopupModal
        isOpen={isTopupModalOpen}
        onClose={() => setIsTopupModalOpen(false)}
        onSuccess={() => {
          setIsTopupModalOpen(false);
          loadWalletBalance();
        }}
        csrfToken={session?.csrfToken}
        initialAmount={Math.max(10_000, payableAmount - (walletBalance ?? 0))}
      />
    </div>
  );
}
