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
import { fetchCustomerSession, CustomerSessionData } from '@/lib/customer-auth-client';

export function CheckoutView() {
  const router = useRouter();
  const formId = useId();
  const { items, isolateItemForCheckout, totalQuantity, isLoaded } = useCart();

  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState<boolean>(true);

  const [quote, setQuote] = useState<CartQuoteData | null>(null);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);

  // Load customer session
  useEffect(() => {
    let active = true;
    fetchCustomerSession()
      .then((data) => {
        if (active) {
          setSession(data);
          setIsSessionLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setSession({ authenticated: false });
          setIsSessionLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Fetch quote for the checkout item
  const loadCheckoutQuote = useCallback(async (currentItems: CartItem[]) => {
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

      const quoteData = await fetchCartQuote(quotePayload);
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
      loadCheckoutQuote(items);
    }
  }, [items, isLoaded, session?.authenticated, isSessionLoading, loadCheckoutQuote]);

  // Handle single item selection if multi-SKU is present
  const handleSelectSingleSKU = (productId: string) => {
    isolateItemForCheckout(productId);
  };

  // Submit checkout
  const handleCreateCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || items.length !== 1) return;

    const targetItem = items[0];
    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitErrorCode(null);

    try {
      // Generate unique, stable client idempotency key for this intent
      const randomSuffix = Math.random().toString(36).substring(2, 10);
      const idempotencyKey = `ck_${Date.now()}_${targetItem.productId.substring(0, 8)}_${randomSuffix}`;

      const paymentView = await createCheckout({
        productId: targetItem.productId,
        quantity: targetItem.quantity,
        idempotencyKey,
      });

      // Redirect directly to payment instructions page with the payment token
      router.push(`/checkout/${paymentView.token}`);
    } catch (err: unknown) {
      const formatted = formatCheckoutError(err);
      setSubmitError(formatted.message);
      setSubmitErrorCode(formatted.code || null);
      setIsSubmitting(false);
    }
  };

  if (!isLoaded || isSessionLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 w-48 rounded-lg bg-slate-200" />
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-4">
              <div className="h-48 rounded-2xl bg-slate-200" />
              <div className="h-36 rounded-2xl bg-slate-200" />
            </div>
            <div className="lg:col-span-5">
              <div className="h-72 rounded-2xl bg-slate-200" />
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
        <div className="mx-auto max-w-md text-center rounded-3xl border border-slate-200/90 bg-white p-8 sm:p-12 shadow-card space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Lock className="h-8 w-8" />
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
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 transition active:scale-95"
            >
              <LogIn className="h-4 w-4" />
              <span>Đăng nhập ngay</span>
            </Link>
            <Link
              href={`/register?returnUrl=${encodeURIComponent('/checkout')}`}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <span>Chưa có tài khoản? Đăng ký mới</span>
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
        <div className="mx-auto max-w-md text-center rounded-3xl border border-slate-200/90 bg-white p-8 sm:p-12 shadow-card space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <ShoppingBag className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Chưa có sản phẩm nào để thanh toán
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
              Giỏ hàng của bạn đang trống. Vui lòng chọn sản phẩm số từ danh mục để bắt đầu quy trình đặt mua.
            </p>
          </div>
          <Link
            href="/products"
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 transition active:scale-95"
          >
            <Package className="h-4 w-4" />
            <span>Xem danh mục sản phẩm</span>
          </Link>
        </div>
      </div>
    );
  }

  // Multi-item SKU selector guard
  if (items.length > 1) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 font-sans space-y-6">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 mb-3">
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
            Chọn sản phẩm thanh toán qua payOS
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Cổng thanh toán tự động xử lý từng sản phẩm trong mỗi giao dịch để cấp mã bản quyền chính xác.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-card space-y-6">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900 space-y-1">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              <span>Giỏ hàng của bạn đang có {items.length} loại sản phẩm</span>
            </div>
            <p className="leading-relaxed">
              Vui lòng chọn 1 sản phẩm bạn muốn thanh toán trước. Các sản phẩm còn lại vẫn được lưu an toàn trong giỏ hàng của bạn.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {items.map((item) => (
              <div
                key={item.productId}
                className="rounded-2xl border border-slate-200 p-5 flex flex-col justify-between hover:border-brand-500 hover:shadow-sm transition"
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

                <div className="mt-5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleSelectSingleSKU(item.productId)}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700 transition active:scale-95"
                  >
                    <Zap className="h-3.5 w-3.5" />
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
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
            >
              ← Quay lại chỉnh sửa giỏ hàng
            </Link>
          </div>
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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-8 font-sans">
      {/* Header & Steps */}
      <div>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 mb-3">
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Xác nhận đơn hàng & Thanh toán
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Kiểm tra thông tin chi tiết và khởi tạo cổng thanh toán tự động VietQR qua payOS.
            </p>
          </div>
          {/* Step Pill */}
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-xs font-bold text-brand-700 self-start sm:self-auto">
            <span>Bước 2 / 3: Khởi tạo thanh toán</span>
          </div>
        </div>
      </div>

      <form id={formId} onSubmit={handleCreateCheckout} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Column: Order Items & Customer Profile & Payment Method */}
        <div className="lg:col-span-7 space-y-6">
          {/* Product Snapshot Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Sản phẩm đăng ký mua
              </span>
              <Link href="/cart" className="text-xs font-semibold text-brand-600 hover:underline">
                Đổi sản phẩm
              </Link>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-50 to-emerald-100 border border-brand-200/60 text-brand-700 shadow-2xs">
                <Package className="h-8 w-8" />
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
                  <span>Đơn giá: <strong className="text-slate-800">{formatVnd(finalUnitPrice)}</strong></span>
                </div>
              </div>
            </div>

            {/* Server Revalidation Note */}
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 flex items-center justify-between border border-slate-100">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>Giá và kho hàng đã được máy chủ đối soát</span>
              </span>
              {isQuoting && (
                <span className="inline-flex items-center gap-1 text-[11px] text-brand-600">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Đang tải...
                </span>
              )}
            </div>
          </div>

          {/* Customer Account Identity Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 text-slate-900">
              <User className="h-4 w-4 text-brand-600" />
              <h3 className="text-sm font-bold">Thông tin tài khoản nhận bản quyền</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-[11px] text-slate-400 block mb-1">Email tài khoản</span>
                <strong className="text-slate-900 font-semibold truncate block">
                  {session.email || 'Tài khoản Telegram / Khách'}
                </strong>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-[11px] text-slate-400 block mb-1">Kênh giao dịch</span>
                <strong className="text-slate-900 font-semibold block">
                  PhoStore Website (payOS)
                </strong>
              </div>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Mã kích hoạt hoặc thông tin bản quyền số sẽ được lưu trữ an toàn trong mục{' '}
              <strong className="text-slate-600">Lịch sử đơn hàng</strong> tại tài khoản này sau khi thanh toán thành công.
            </p>
          </div>

          {/* Payment Method Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 text-slate-900">
              <CreditCard className="h-4 w-4 text-brand-600" />
              <h3 className="text-sm font-bold">Phương thức thanh toán</h3>
            </div>

            <div className="rounded-2xl border-2 border-brand-500 bg-brand-50/20 p-4 flex items-start gap-3.5">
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

        {/* Right Column: Checkout Summary & Submission */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card space-y-5">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              Tóm tắt thanh toán
            </h2>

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

              <div className="pt-3 border-t border-slate-200/80 flex items-baseline justify-between">
                <div>
                  <span className="block text-sm font-bold text-slate-900">Tổng tiền thanh toán:</span>
                  <span className="text-[11px] text-slate-400">Cố định theo mã đơn payOS</span>
                </div>
                <span className="text-2xl font-bold tracking-tight text-brand-700 tabular-nums">
                  {formatVnd(finalTotalVnd)}
                </span>
              </div>
            </div>

            {/* Error banner if submit failed */}
            {submitError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span>Không thể tạo cổng thanh toán ({submitErrorCode || 'Lỗi'})</span>
                </div>
                <p className="text-[11px] leading-relaxed text-rose-700">
                  {submitError}
                </p>
              </div>
            )}

            {/* Quote error banner */}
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
            <div className="pt-2 space-y-3">
              <button
                type="submit"
                disabled={isSubmitting || isQuoting}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-brand-700 transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Đang khởi tạo mã thanh toán payOS...</span>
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
