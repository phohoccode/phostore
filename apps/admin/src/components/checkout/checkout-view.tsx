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
  User,
  ShoppingBag,
} from 'lucide-react';
import { useCart, CartItem } from '@/lib/cart-context';
import {
  fetchCartQuote,
  createCheckout,
  CartQuoteData,
  formatVnd,
  formatCheckoutError,
} from '@/lib/checkout-client';
import { checkoutPaymentCache } from '@/lib/query-cache';
import { useCustomerAuth } from '@/lib/customer-auth-context';

type CheckoutSubmitState = 'idle' | 'creating' | 'navigating';

export function CheckoutView() {
  const router = useRouter();
  const formId = useId();
  const { items, isolateItemForCheckout, totalQuantity, isLoaded } = useCart();

  const { session, isLoading: isSessionLoading } = useCustomerAuth();

  const [quote, setQuote] = useState<CartQuoteData | null>(null);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [submitState, setSubmitState] = useState<CheckoutSubmitState>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);

  // Fetch quote for the checkout item
  const loadCheckoutQuote = useCallback(async (currentItems: CartItem[], csrfToken?: string | null) => {
    if (currentItems.length === 0) {
      setQuote(null);
      return;
    }

    setIsQuoting(true);
    setQuoteError(null);

    try {
      const quotePayload = currentItems.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      }));

      const quoteData = await fetchCartQuote(quotePayload, undefined, csrfToken);
      setQuote(quoteData);
    } catch (err: unknown) {
      const formatted = formatCheckoutError(err);
      setQuoteError(formatted.message);
      setQuote(null);
    } finally {
      setIsQuoting(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || isSessionLoading) return;

    if (session?.authenticated && items.length === 1) {
      loadCheckoutQuote(items, session?.csrfToken);
    }
  }, [items, isLoaded, session?.authenticated, session?.csrfToken, isSessionLoading, loadCheckoutQuote]);

  // Handle single item selection if multi-SKU is present
  const handleSelectSingleSKU = (productId: string) => {
    isolateItemForCheckout(productId);
  };

  // Submit checkout
  const handleCreateCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitState !== 'idle' || items.length !== 1) return;

    const targetItem = items[0];
    setSubmitState('creating');
    setSubmitError(null);
    setSubmitErrorCode(null);

    try {
      const randomSuffix = Math.random().toString(36).substring(2, 10);
      const idempotencyKey = `ck_${Date.now()}_${targetItem.productId.substring(0, 8)}_${randomSuffix}`;

      const paymentView = await createCheckout({
        productId: targetItem.productId,
        quantity: targetItem.quantity,
        idempotencyKey,
      }, undefined, session?.csrfToken);

      // Seed in-memory cache to guarantee instant render without empty/loading flash
      checkoutPaymentCache.set(paymentView.token, paymentView);

      setSubmitState('navigating');
      router.push(`/checkout/${paymentView.token}`);
    } catch (err: unknown) {
      const formatted = formatCheckoutError(err);
      setSubmitError(formatted.message);
      setSubmitErrorCode(formatted.code || null);
      setSubmitState('idle');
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
              Để bảo vệ quyền sở hữu bản quyền số và liên kết lịch sử đơn hàng chính chủ, quý khách vui lòng đăng nhập trước khi tạo cổng thanh toán payOS.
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
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <span>Quay lại giỏ hàng</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Empty cart guard
  if (items.length === 0) {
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

  // Multi-item Cart Guidance
  if (items.length > 1) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
        <div className="border-b border-slate-200/80 pb-5">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 mb-2">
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
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Chọn sản phẩm thanh toán
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Cổng thanh toán tự động payOS hiện tại xử lý từng sản phẩm trong mỗi giao dịch để đảm bảo kích hoạt bản quyền an toàn tuyệt đối.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => (
            <div
              key={item.productId}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between shadow-card hover:border-brand-500 transition"
            >
              <div>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  {item.categoryName || 'Sản phẩm số'}
                </span>
                <h3 className="mt-2 text-base font-bold text-slate-900">
                  {item.title}
                </h3>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                  <span>Số lượng: <strong className="text-slate-900">{item.quantity}</strong></span>
                  <span className="font-bold text-brand-700 text-sm">{formatVnd(item.priceVnd * item.quantity)}</span>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleSelectSingleSKU(item.productId)}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-slate-800 transition active:scale-95"
                >
                  <Zap className="h-3.5 w-3.5 text-amber-400" />
                  <span>Thanh toán ngay sản phẩm này</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 text-center">
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại chỉnh sửa giỏ hàng</span>
          </Link>
        </div>
      </div>
    );
  }

  // Exact Single Item Checkout
  const singleItem = items[0];
  const serverLine = quote?.lines[0];
  const finalUnitPrice = serverLine ? serverLine.unitPriceVnd : singleItem.priceVnd;
  const finalTotalVnd = serverLine ? serverLine.lineTotalVnd : singleItem.priceVnd * singleItem.quantity;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      {/* Open Page Header */}
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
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

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Xác nhận đơn hàng & Thanh toán
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Kiểm tra thông tin chi tiết và khởi tạo cổng thanh toán tự động VietQR qua payOS.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 self-start sm:self-auto">
            <span>Bước 2 / 3: Khởi tạo thanh toán</span>
          </div>
        </div>
      </div>

      <form id={formId} onSubmit={handleCreateCheckout} className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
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
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  {singleItem.categoryName || 'Sản phẩm số'}
                </span>
                <h2 className="mt-1 text-base sm:text-lg font-bold text-slate-900">
                  {singleItem.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>Mã SKU: <strong className="font-mono text-slate-700">{singleItem.slug}</strong></span>
                  <span>•</span>
                  <span>Số lượng: <strong className="text-slate-800">{singleItem.quantity}</strong></span>
                  <span>•</span>
                  <span>Đơn giá: <strong className="text-slate-800 tabular-nums">{formatVnd(finalUnitPrice)}</strong></span>
                </div>
              </div>
            </div>

            {/* Revalidation subtle status */}
            <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Giá và kho hàng đã được máy chủ đối soát hợp lệ</span>
              </span>
              {isQuoting && (
                <span className="inline-flex items-center gap-1 text-[11px] text-brand-600">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Đang tải...
                </span>
              )}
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
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Email tài khoản</span>
                <strong className="text-slate-900 font-semibold text-sm truncate block mt-0.5">
                  {session.email || 'Tài khoản Telegram / Khách'}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Kênh giao dịch</span>
                <strong className="text-slate-900 font-semibold text-sm block mt-0.5">
                  PhoStore Website (payOS)
                </strong>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
              Mã kích hoạt hoặc thông tin bản quyền số sẽ được lưu trữ an toàn trong mục{' '}
              <strong className="text-slate-600">Lịch sử đơn hàng</strong> tại tài khoản này sau khi thanh toán thành công.
            </p>
          </div>

          {/* Flat Section 3: Phương thức thanh toán */}
          <div className="pt-6 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <CreditCard className="h-4 w-4 text-brand-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Phương thức thanh toán
              </h3>
            </div>

            <div className="flex items-start gap-3.5 pt-1">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-2xs">
                <QrCode className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    Chuyển khoản VietQR tự động qua payOS
                  </h4>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Miễn phí
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Hệ thống tự động hiển thị mã QR VietQR chuẩn NAPAS 24/7. Bạn chỉ cần mở ứng dụng ngân hàng bất kỳ để quét mã và giao dịch được duyệt tức thì trong 3-15 giây.
                </p>
              </div>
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

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span>Đơn giá niêm yết:</span>
                <span className="font-semibold text-slate-800 tabular-nums">{formatVnd(finalUnitPrice)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-500">
                <span>Số lượng đặt mua:</span>
                <span className="font-semibold text-slate-800 tabular-nums">× {singleItem.quantity}</span>
              </div>
              <div className="flex items-center justify-between text-slate-500">
                <span>Phí xử lý giao dịch:</span>
                <span className="font-semibold text-emerald-600">0 ₫ (Miễn phí)</span>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between">
                <div>
                  <span className="block text-sm font-bold text-slate-900">Tổng tiền thanh toán:</span>
                  <span className="text-[11px] text-slate-400">Cố định theo mã đơn payOS</span>
                </div>
                <span className="text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
                  {formatVnd(finalTotalVnd)}
                </span>
              </div>
            </div>

            {/* Error banners */}
            {submitError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>Không thể tạo cổng thanh toán ({submitErrorCode || 'Lỗi'})</span>
                </div>
                <p className="text-[11px] leading-relaxed text-rose-700">
                  {submitError}
                </p>
              </div>
            )}

            {quoteError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>Cảnh báo báo giá</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  {quoteError}
                </p>
              </div>
            )}

            {/* Submit Button */}
            <div className="pt-1 space-y-3">
              <button
                type="submit"
                disabled={submitState !== 'idle' || isQuoting}
                aria-busy={submitState !== 'idle'}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-slate-800 transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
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
                ) : (
                  <>
                    <QrCode className="h-4 w-4" />
                    <span>Tạo mã thanh toán VietQR</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
                <Lock className="h-3.5 w-3.5 text-emerald-600" />
                <span>Bảo mật giao dịch mã hóa SSL 256-bit</span>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
