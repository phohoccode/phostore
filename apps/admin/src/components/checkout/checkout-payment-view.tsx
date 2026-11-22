'use client';

import React, { useEffect, useRef, useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  Copy,
  Check,
  AlertTriangle,
  XCircle,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  Lock,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  Package,
  HelpCircle,
  FileText,
  Send,
} from 'lucide-react';
import { usePaymentStatus } from '@/lib/use-payment-status';
import { useCart } from '@/lib/cart-context';
import { formatVnd, formatDateTime, getPaymentStatusMeta } from '@/lib/checkout-client';
import { StatusBadge, inferBadgeToneFromClasses } from '@/components/Badge';

interface CheckoutPaymentViewProps {
  token: string;
}

export function CheckoutPaymentView({ token }: CheckoutPaymentViewProps) {
  const router = useRouter();
  const { payment, isLoading, error, errorCode, errorStatus, refresh } = usePaymentStatus(token);
  const { reconcilePaidCheckout } = useCart();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedAmount, setCopiedAmount] = useState<boolean>(false);
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);
  const [reconciledToken, setReconciledToken] = useState<string | null>(null);
  const [reconcileRetry, setReconcileRetry] = useState(0);

  // Status metadata
  const statusMeta = useMemo(() => {
    return getPaymentStatusMeta(payment?.status);
  }, [payment?.status]);

  // Render QR Code onto canvas
  useEffect(() => {
    if (!payment?.qrPayload || !canvasRef.current) return;

    QRCode.toCanvas(
      canvasRef.current,
      payment.qrPayload,
      {
        width: 240,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err) => {
        if (err) {
          console.error('[QRCode] Failed to render VietQR canvas', err);
        }
      },
    );
  }, [payment?.qrPayload]);

  // Countdown timer calculation
  useEffect(() => {
    if (!payment?.expiresAt) return;

    const calculateRemaining = () => {
      const diffMs = new Date(payment.expiresAt).getTime() - Date.now();
      const sec = Math.max(0, Math.floor(diffMs / 1000));
      return sec;
    };

    setTimeLeftSec(calculateRemaining());

    const interval = setInterval(() => {
      const remaining = calculateRemaining();
      setTimeLeftSec(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [payment?.expiresAt]);

  // Reconcile only after the server reports a verified PAID state. The payment
  // token makes this idempotent across polling, refreshes and duplicate tabs.
  useEffect(() => {
    if (
      payment?.status !== 'PAID' ||
      reconciledToken === payment.token ||
      !payment.token ||
      !payment.productId
    )
      return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    void reconcilePaidCheckout(payment.token, payment.productId, payment.quantity)
      .then(() => {
        if (!cancelled) setReconciledToken(payment.token);
      })
      .catch(() => {
        if (!cancelled) retry = setTimeout(() => setReconcileRetry((n) => n + 1), 1000);
      });
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
  }, [
    payment?.status,
    payment?.token,
    payment?.productId,
    payment?.quantity,
    reconciledToken,
    reconcileRetry,
    reconcilePaidCheckout,
  ]);

  // Copy helpers
  const handleCopyCode = async () => {
    if (!payment?.publicCode) return;
    try {
      await navigator.clipboard.writeText(payment.publicCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleCopyAmount = async () => {
    if (!payment?.amountVnd) return;
    try {
      await navigator.clipboard.writeText(String(payment.amountVnd));
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2000);
    } catch {
      // Fallback
    }
  };

  // Format countdown mm:ss
  const formatCountdown = (totalSeconds: number | null) => {
    if (totalSeconds === null) return '--:--';
    if (totalSeconds <= 0) return '00:00 (Hết hạn)';
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  };

  // 1. Error state when payment not loaded
  if (!payment) {
    if (error) {
      const isAuthRequired = errorStatus === 401 || errorCode === 'CUSTOMER_AUTH_REQUIRED';
      const isPermissionDenied = errorStatus === 403 || errorCode === 'CUSTOMER_PERMISSION_DENIED';
      const isNotFound = errorStatus === 404 || errorCode === 'PAYMENT_NOT_FOUND';
      const isNetworkOrUnavailable =
        errorStatus === 503 || errorCode === 'WEBSITE_CHECKOUT_UNAVAILABLE';

      return (
        <div className="mx-auto max-w-lg px-4 py-16 sm:px-6 font-sans">
          <div className="text-center py-12 space-y-5">
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
                isAuthRequired || isNetworkOrUnavailable
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              {isAuthRequired ? (
                <Lock className="h-7 w-7" />
              ) : isPermissionDenied ? (
                <ShieldAlert className="h-7 w-7" />
              ) : isNetworkOrUnavailable ? (
                <AlertTriangle className="h-7 w-7" />
              ) : (
                <XCircle className="h-7 w-7" />
              )}
            </div>

            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {isAuthRequired
                  ? 'Yêu cầu đăng nhập tài khoản'
                  : isPermissionDenied
                    ? 'Từ chối quyền truy cập'
                    : isNotFound
                      ? 'Không tìm thấy thông tin thanh toán'
                      : isNetworkOrUnavailable
                        ? 'Không thể kết nối đến máy chủ thanh toán'
                        : 'Lỗi tải phiên thanh toán'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
                {isAuthRequired
                  ? 'Vui lòng đăng nhập tài khoản để xem thông tin thanh toán và nhận bản quyền đơn hàng.'
                  : isPermissionDenied
                    ? 'Phiên thanh toán này thuộc về tài khoản khác. Vui lòng đăng nhập đúng tài khoản đã đặt mua.'
                    : isNotFound
                      ? 'Mã giao dịch không tồn tại, đã hết hạn hoặc bạn không có quyền truy cập vào phiên thanh toán này.'
                      : isNetworkOrUnavailable
                        ? 'Hệ thống thanh toán đang bận hoặc gián đoạn kết nối. Vui lòng thử tải lại hoặc liên hệ hỗ trợ.'
                        : error}
              </p>
            </div>

            <div className="space-y-3 pt-2">
              {isAuthRequired ? (
                <Link
                  href={`/login?returnUrl=${encodeURIComponent(`/checkout/${token}`)}`}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
                >
                  <Lock className="h-4 w-4" />
                  <span>Đăng nhập tài khoản</span>
                </Link>
              ) : isPermissionDenied ? (
                <Link
                  href="/account/orders"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
                >
                  <span>Xem đơn hàng của tôi</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={refresh}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Thử tải lại</span>
                </button>
              )}

              <Link
                href="/products"
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <span>Xem danh mục sản phẩm</span>
              </Link>
            </div>
          </div>
        </div>
      );
    }

    // Loading skeleton in Open Split Layout
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
        {/* Breadcrumb Skeleton */}
        <div className="flex items-center gap-2">
          <div className="h-3.5 w-16 rounded bg-slate-200 animate-pulse" />
          <span className="text-slate-300">/</span>
          <div className="h-3.5 w-16 rounded bg-slate-200 animate-pulse" />
          <span className="text-slate-300">/</span>
          <div className="h-3.5 w-32 rounded bg-slate-200 animate-pulse" />
        </div>

        {/* Title Skeleton */}
        <div className="space-y-2 border-b border-slate-100 pb-5">
          <div className="h-8 w-64 rounded-xl bg-slate-200 animate-pulse" />
          <div className="h-4 w-48 rounded bg-slate-100 animate-pulse" />
        </div>

        {/* Split Layout Skeleton - Flat */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-5 space-y-4 flex flex-col items-center">
            <div className="w-56 h-56 rounded-xl bg-slate-200 animate-pulse" />
            <div className="h-4 w-40 rounded bg-slate-200 animate-pulse" />
            <div className="h-8 w-full rounded-xl bg-slate-100 animate-pulse" />
          </div>
          <div className="md:col-span-7 space-y-4 md:border-l md:border-slate-200/80 md:pl-8">
            <div className="h-4 w-40 rounded bg-slate-200 animate-pulse" />
            <div className="h-6 w-64 rounded bg-slate-200 animate-pulse" />
            <div className="h-20 w-full rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-20 w-full rounded-xl bg-slate-100 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  const isTerminalSuccess = payment.status === 'PAID';
  const isPending = payment.status === 'PENDING' || payment.status === 'CREATE_PENDING';
  const isReview = payment.status === 'PAYMENT_REVIEW' || payment.status === 'CREATE_UNKNOWN';
  const isFailedOrExpired =
    payment.status === 'EXPIRED' || payment.status === 'CANCELED' || payment.status === 'FAILED';

  const telegramSupportUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi cần hỗ trợ đối soát đơn hàng: ${payment.publicCode} (${formatVnd(payment.amountVnd)})`,
  )}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      {/* Open Page Header (Directly on canvas, no giant outer card) */}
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
          <span className="text-brand-600 font-semibold">Cổng thanh toán VietQR</span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Chi tiết thanh toán đơn hàng
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Mã giao dịch hệ thống:{' '}
              <strong className="font-mono text-slate-800">{payment.publicCode}</strong>
            </p>
          </div>

          <div className="self-start sm:self-auto">
            <StatusBadge
              tone={inferBadgeToneFromClasses(statusMeta.badgeClass)}
              className="font-semibold"
            >
              {statusMeta.label}
            </StatusBadge>
          </div>
        </div>
      </div>

      {/* STATE 1: TERMINAL SUCCESS (PAID) */}
      {isTerminalSuccess && (
        <div className="space-y-6 text-center max-w-2xl mx-auto py-8">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600 shadow-sm">
            <CheckCircle2 className="h-8 w-8" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Thanh toán thành công!
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {payment.paymentMethod === 'WALLET'
                ? 'Hệ thống đã trừ số dư ví PhoStore và xác nhận thanh toán thành công. Cảm ơn quý khách đã mua sắm tại PhoStore!'
                : 'Cổng thanh toán payOS đã xác thực giao dịch chuyển khoản. Cảm ơn quý khách đã mua sắm tại PhoStore!'}
            </p>
          </div>

          {/* Paid Order Summary */}
          <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 text-left space-y-2.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Mã đơn hàng:</span>
              <strong className="font-mono text-slate-900 text-sm">{payment.publicCode}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Phương thức:</span>
              <span className="font-semibold text-slate-800">
                {payment.paymentMethod === 'WALLET' ? 'Số dư ví PhoStore' : 'VietQR (payOS)'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Sản phẩm:</span>
              <span className="font-bold text-slate-900 truncate max-w-[240px]">
                {payment.title}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Số lượng:</span>
              <span className="font-semibold text-slate-800">× {payment.quantity}</span>
            </div>
            {payment.appliedCode && (
              <>
                <div className="flex justify-between items-center text-slate-500 text-xs">
                  <span>Tạm tính:</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {formatVnd(payment.subtotalVnd ?? payment.amountVnd + (payment.discountVnd || 0))}
                  </span>
                </div>
                <div className="flex justify-between items-center text-emerald-600 text-xs">
                  <span>Mã giảm giá ({payment.appliedCode.code}):</span>
                  <span className="font-semibold tabular-nums">
                    - {formatVnd(payment.discountVnd || payment.appliedCode.discountVnd)}
                  </span>
                </div>
              </>
            )}
            <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
              <span className="text-slate-600 font-semibold">Tổng tiền đã thanh toán:</span>
              <span className="font-bold text-emerald-700 text-base tabular-nums">
                {formatVnd(payment.amountVnd)}
              </span>
            </div>
          </div>

          {/* Fulfillment note */}
          <div className="rounded-xl border border-brand-200/80 bg-brand-50/40 p-3.5 text-xs text-brand-900 text-left space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-brand-800">
              <ShieldCheck className="h-4 w-4 text-brand-600 shrink-0" />
              <span>Quy trình bàn giao bản quyền số</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mã kích hoạt hoặc thông tin bàn giao đã được cập nhật trực tiếp tại mục{' '}
              <strong className="text-slate-800">Lịch sử đơn hàng</strong> trong tài khoản của quý
              khách.
            </p>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href={`/account/orders/${encodeURIComponent(payment.publicCode)}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-slate-800 transition active:scale-95"
            >
              <FileText className="h-4 w-4" />
              <span>Xem đơn hàng & nhận bản quyền</span>
            </Link>
            <Link
              href="/account/orders"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <span>Lịch sử đơn hàng</span>
            </Link>
          </div>
        </div>
      )}

      {/* STATE 2: PENDING PAYMENT (Split Layout: VietQR Canvas Left + Transfer Info Right) */}
      {isPending && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Left Column: Dedicated VietQR Action - Flat */}
          <div className="md:col-span-5 flex flex-col items-center space-y-4">
            <div className="p-3 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
              <canvas ref={canvasRef} className="max-w-full rounded-lg" aria-label="Mã VietQR" />
            </div>

            <div className="text-center">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                Mã VietQR NAPAS 24/7
              </span>
              <span className="text-[10px] text-slate-400">
                Sử dụng App Ngân hàng bất kỳ để quét mã
              </span>
            </div>

            {/* Countdown timer */}
            <div className="flex w-full items-center justify-center gap-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
              <Clock className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Hiệu lực thanh toán:</span>
              <span className="font-mono text-sm font-bold">{formatCountdown(timeLeftSec)}</span>
            </div>

            {/* PayOS external link */}
            {payment.checkoutUrl && (
              <a
                href={payment.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700 hover:underline pt-1"
              >
                <span>Mở trang thanh toán cổng payOS</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {/* Right Column: Flat Transfer Details & Guidance */}
          <div className="md:col-span-7 space-y-5 md:border-l md:border-slate-200/80 md:pl-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
                Thông tin chuyển khoản
              </span>
              <h2 className="mt-1 text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Quét mã hoặc chuyển khoản thủ công
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Hệ thống tự động phát hiện và xác thực giao dịch trong 3-15 giây ngay khi tiền về
                tài khoản.
              </p>
            </div>

            {/* Transfer Details Flat Rows with divide-y */}
            <div className="divide-y divide-slate-200/80 text-xs sm:text-sm">
              {/* Amount Row */}
              <div className="py-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                    Số tiền
                  </span>
                  <span className="mt-0.5 text-2xl font-bold text-brand-700 tabular-nums block">
                    {formatVnd(payment.amountVnd)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAmount}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
                >
                  {copiedAmount ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>

              {/* Discount Details if applied */}
              {payment.appliedCode && (
                <div className="py-2.5 flex items-center justify-between text-xs bg-emerald-50/60 dark:bg-emerald-950/30 px-3 rounded-lg border border-emerald-200/60 dark:border-emerald-800/60">
                  <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                    Đã áp dụng mã <strong className="font-mono">{payment.appliedCode.code}</strong>:
                  </span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    - {formatVnd(payment.discountVnd || payment.appliedCode.discountVnd)}
                  </span>
                </div>
              )}

              {/* Public Code Row */}
              <div className="py-3 flex items-center justify-between">
                <div className="min-w-0 flex-1 mr-3">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                    Nội dung chuyển khoản (bắt buộc)
                  </span>
                  <span className="mt-0.5 font-mono text-lg font-bold text-slate-900 block tracking-wider truncate">
                    {payment.publicCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs shrink-0"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>

              {/* Product item snapshot */}
              <div className="py-3 flex items-center justify-between text-xs text-slate-600">
                <span>Sản phẩm đặt mua:</span>
                <span className="font-semibold text-slate-800 truncate max-w-[240px]">
                  {payment.title} (x{payment.quantity})
                </span>
              </div>
            </div>

            {/* Crucial Note Alert: Subtle left accent border instead of heavy nested card */}
            <div className="border-l-4 border-amber-400 bg-amber-50/50 rounded-r-xl p-3.5 text-xs text-amber-900 space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>Lưu ý quan trọng khi chuyển khoản</span>
              </div>
              <p className="leading-relaxed text-amber-800 text-[11px]">
                Vui lòng chuyển <strong>đúng số tiền</strong> và điền{' '}
                <strong>chính xác nội dung chuyển khoản</strong> ({payment.publicCode}). Không sửa
                đổi nội dung để hệ thống tự động hoàn tất đơn hàng.
              </p>
            </div>

            {/* Live Polling Signal */}
            <div className="flex items-center gap-2 text-xs text-slate-400 pt-1">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand-600" />
              <span>Đang chờ xác nhận thanh toán từ payOS...</span>
            </div>

            {/* Navigation: Back to Cart without mutating cart, or View in Orders */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              <Link
                href="/cart"
                className="inline-flex items-center gap-1.5 font-semibold text-slate-500 hover:text-slate-800 transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Quay lại giỏ hàng</span>
              </Link>
              <Link
                href="/account/orders"
                className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline"
              >
                <span>Xem lịch sử đơn hàng</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* STATE 3: REVIEW / RECONCILING */}
      {isReview && (
        <div className="space-y-5 text-center max-w-xl mx-auto py-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Clock className="h-7 w-7 animate-pulse" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Đang đối soát giao dịch
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Hệ thống đã nhận được yêu cầu và đang đối soát dữ liệu với ngân hàng. Quý khách vui
              lòng không thực hiện thanh toán mới để tránh trùng lặp.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={refresh}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Kiểm tra lại</span>
            </button>
            <a
              href={telegramSupportUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-5 py-2 text-xs font-semibold text-white hover:bg-[#229ED9] transition"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Hỗ trợ Telegram</span>
            </a>
          </div>
        </div>
      )}

      {/* STATE 4: EXPIRED / CANCELED / FAILED */}
      {isFailedOrExpired && (
        <div className="space-y-5 text-center max-w-xl mx-auto py-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <XCircle className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Giao dịch đã kết thúc
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {payment.status === 'EXPIRED'
                ? 'Mã thanh toán VietQR này đã quá thời gian hiệu lực và đã tự động đóng.'
                : 'Giao dịch thanh toán đã bị hủy bỏ hoặc không thể hoàn tất.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href="/cart"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              <span>Tạo lại thanh toán mới</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href={telegramSupportUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Send className="h-3.5 w-3.5 text-[#2AABEE]" />
              <span>Hỗ trợ trực tiếp</span>
            </a>
          </div>
        </div>
      )}

      {/* Flat Footer Trust Bar */}
      <div className="border-t border-slate-200/80 pt-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>Hệ thống kiểm tra thanh toán tự động qua cổng thanh toán payOS VietQR.</span>
        </div>
        <div className="flex items-center gap-2">
          <span>Hỗ trợ kỹ thuật:</span>
          <a
            href="https://t.me/phohoccode"
            target="_blank"
            rel="noreferrer"
            className="text-brand-600 font-semibold hover:underline"
          >
            Telegram @phohoccode
          </a>
        </div>
      </div>
    </div>
  );
}
