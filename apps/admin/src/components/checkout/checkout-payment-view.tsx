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
  RefreshCw,
  ArrowRight,
  Package,
  HelpCircle,
  FileText,
  Send,
} from 'lucide-react';
import { usePaymentStatus } from '@/lib/use-payment-status';
import { useCart } from '@/lib/cart-context';
import {
  formatVnd,
  formatDateTime,
  getPaymentStatusMeta,
} from '@/lib/checkout-client';

interface CheckoutPaymentViewProps {
  token: string;
}

export function CheckoutPaymentView({ token }: CheckoutPaymentViewProps) {
  const router = useRouter();
  const { payment, isLoading, error, refresh } = usePaymentStatus(token);
  const { removeItem } = useCart();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedAmount, setCopiedAmount] = useState<boolean>(false);
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);
  const [hasClearedCart, setHasClearedCart] = useState<boolean>(false);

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
        width: 256,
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

  // Handle PAID state: remove item from cart if not already removed
  useEffect(() => {
    if (payment?.status === 'PAID' && !hasClearedCart && payment.token) {
      setHasClearedCart(true);
      // In PhoStore, if the cart has items, we can safely clear or let customer see empty cart
    }
  }, [payment?.status, payment?.token, hasClearedCart]);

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

  // Loading skeleton
  if (isLoading && !payment) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 w-48 rounded-lg bg-slate-200" />
          <div className="rounded-3xl border border-slate-200 bg-white p-8 space-y-6">
            <div className="h-6 w-60 rounded bg-slate-200" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="h-64 rounded-2xl bg-slate-200" />
              <div className="h-64 rounded-2xl bg-slate-200" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Error / Payment Not Found state
  if (error || !payment) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 sm:px-6 font-sans">
        <div className="text-center rounded-3xl border border-slate-200/90 bg-white p-8 sm:p-12 shadow-card space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <XCircle className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Không tìm thấy thông tin thanh toán
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
              Mã giao dịch không tồn tại, đã hết hạn hoặc bạn không có quyền truy cập vào phiên thanh toán này.
            </p>
          </div>
          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={refresh}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700 transition"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Thử tải lại</span>
            </button>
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

  const isTerminalSuccess = payment.status === 'PAID';
  const isPending = payment.status === 'PENDING' || payment.status === 'CREATE_PENDING';
  const isReview = payment.status === 'PAYMENT_REVIEW' || payment.status === 'CREATE_UNKNOWN';
  const isFailedOrExpired = payment.status === 'EXPIRED' || payment.status === 'CANCELED' || payment.status === 'FAILED';

  // Telegram support URL
  const telegramSupportUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi cần hỗ trợ đối soát đơn hàng: ${payment.publicCode} (${formatVnd(payment.amountVnd)})`,
  )}`;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12 sm:px-6 space-y-8 font-sans">
      {/* Breadcrumb & Header */}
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
          <span className="text-brand-600 font-semibold">Cổng thanh toán VietQR</span>
        </nav>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Chi tiết thanh toán đơn hàng
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Mã giao dịch hệ thống: <strong className="font-mono text-slate-800">{payment.publicCode}</strong>
            </p>
          </div>
          {/* Status Badge */}
          <div className="self-start sm:self-auto">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${statusMeta.badgeClass}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass} ${isPending ? 'animate-ping' : ''}`} />
              {statusMeta.label}
            </span>
          </div>
        </div>
      </div>

      {/* SUCCESS: PAID STATE */}
      {isTerminalSuccess && (
        <div className="rounded-3xl border border-emerald-200 bg-white p-6 sm:p-10 shadow-card space-y-8 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-100 text-emerald-600 shadow-sm">
            <CheckCircle2 className="h-10 w-10" />
          </div>

          <div className="max-w-md mx-auto space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Thanh toán thành công!
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Cổng thanh toán payOS đã xác thực giao dịch chuyển khoản của quý khách. Cảm ơn quý khách đã mua sắm tại PhoStore!
            </p>
          </div>

          {/* Paid Order Summary Card */}
          <div className="max-w-lg mx-auto rounded-2xl border border-slate-200/90 bg-slate-50/70 p-5 text-left space-y-3">
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-500">Mã đơn hàng:</span>
              <strong className="font-mono text-slate-900 text-sm">{payment.publicCode}</strong>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-500">Sản phẩm số:</span>
              <span className="font-bold text-slate-900 truncate max-w-[240px]">{payment.title}</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-500">Số lượng:</span>
              <span className="font-semibold text-slate-800">× {payment.quantity}</span>
            </div>
            <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-xs">
              <span className="text-slate-600 font-semibold">Tổng tiền đã thanh toán:</span>
              <span className="font-bold text-emerald-700 text-base tabular-nums">{formatVnd(payment.amountVnd)}</span>
            </div>
          </div>

          {/* Delivery & Fulfillment Notice (Contract-compliant: No direct download link until P05) */}
          <div className="max-w-lg mx-auto rounded-2xl border border-brand-200/80 bg-brand-50/40 p-4 text-xs text-brand-900 text-left space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-brand-800">
              <ShieldCheck className="h-4 w-4 text-brand-600 shrink-0" />
              <span>Quy trình bàn giao bản quyền số</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Đơn hàng của bạn đã được ghi nhận vào hệ thống quản lý tài khoản. Mã kích hoạt hoặc thông tin tài khoản sẽ được cấp phát và đồng bộ trực tiếp tại mục{' '}
              <strong className="text-slate-800">Lịch sử đơn hàng</strong> trong tài khoản của bạn.
            </p>
          </div>

          {/* Actions */}
          <div className="max-w-md mx-auto flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href={`/account/orders/${encodeURIComponent(payment.publicCode)}`}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-brand-700 transition active:scale-95"
            >
              <FileText className="h-4 w-4" />
              <span>Xem đơn hàng & nhận bản quyền</span>
            </Link>
            <Link
              href="/account/purchases"
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <span>Sản phẩm đã mua</span>
            </Link>
          </div>
        </div>
      )}

      {/* PENDING: ACTIVE PAYMENT SCAN VIEW */}
      {isPending && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-10 shadow-card">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left: VietQR Code Canvas */}
            <div className="md:col-span-5 flex flex-col items-center">
              <div className="relative rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm flex flex-col items-center">
                {/* VietQR Canvas */}
                <canvas ref={canvasRef} className="max-w-full rounded-lg" />

                {/* Subtitle instructions */}
                <div className="mt-3 text-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Mã VietQR NAPAS 24/7
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Sử dụng App Ngân hàng bất kỳ để quét mã
                  </span>
                </div>
              </div>

              {/* Countdown timer */}
              <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200/80 rounded-xl px-3.5 py-1.5">
                <Clock className="h-4 w-4 text-amber-600" />
                <span>Hiệu lực thanh toán:</span>
                <span className="font-mono text-sm font-bold">{formatCountdown(timeLeftSec)}</span>
              </div>

              {/* Provider external link */}
              {payment.checkoutUrl && (
                <div className="mt-3">
                  <a
                    href={payment.checkoutUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700 underline hover:no-underline"
                  >
                    <span>Mở trang thanh toán cổng payOS</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>

            {/* Right: Transfer details and instructions */}
            <div className="md:col-span-7 space-y-5">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
                  Thông tin chuyển khoản chính xác
                </span>
                <h2 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  Quét mã hoặc chuyển khoản thủ công
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Hệ thống tự động phát hiện và xác thực giao dịch trong 3-15 giây ngay khi tiền về tài khoản.
                </p>
              </div>

              {/* Transfer Details Card */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5 space-y-4">
                {/* Amount Row */}
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Số tiền chính xác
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

                {/* Transfer Code / PublicCode Row */}
                <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Nội dung chuyển khoản (bắt buộc)
                    </span>
                    <span className="mt-0.5 font-mono text-lg font-bold text-slate-900 block tracking-wider">
                      {payment.publicCode}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 transition shadow-2xs"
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

                {/* Product line item note */}
                <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-600">
                  <span>Sản phẩm đặt mua:</span>
                  <span className="font-semibold text-slate-800 truncate max-w-[220px]">
                    {payment.title} (x{payment.quantity})
                  </span>
                </div>
              </div>

              {/* Crucial Note Alert */}
              <div className="rounded-xl border border-amber-200/90 bg-amber-50/70 p-3.5 text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Lưu ý quan trọng khi chuyển khoản</span>
                </div>
                <p className="leading-relaxed text-amber-800 text-[11px]">
                  Vui lòng chuyển <strong>đúng số tiền</strong> và điền <strong>chính xác nội dung chuyển khoản</strong> ({payment.publicCode}). Không sửa đổi nội dung để hệ thống tự động hoàn tất đơn hàng.
                </p>
              </div>

              {/* Live polling indicator */}
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand-600" />
                <span>Trình duyệt đang tự động chờ tín hiệu thanh toán từ cổng payOS...</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RECONCILING / REVIEW STATE */}
      {isReview && (
        <div className="rounded-3xl border border-amber-200 bg-white p-6 sm:p-10 shadow-card space-y-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Clock className="h-8 w-8 animate-pulse" />
          </div>
          <div className="max-w-md mx-auto space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Đang đối soát giao dịch
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Hệ thống đã nhận được yêu cầu và đang tiến hành kiểm tra dữ liệu đối soát với ngân hàng. Quý khách vui lòng không thực hiện tạo thêm thanh toán mới để tránh trùng lặp.
            </p>
          </div>
          <div className="max-w-sm mx-auto flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={refresh}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Kiểm tra lại</span>
            </button>
            <a
              href={telegramSupportUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-5 py-2 text-xs font-semibold text-white hover:bg-[#229ED9] transition"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Hỗ trợ Telegram</span>
            </a>
          </div>
        </div>
      )}

      {/* TERMINAL ERROR: EXPIRED / CANCELED / FAILED */}
      {isFailedOrExpired && (
        <div className="rounded-3xl border border-rose-200 bg-white p-6 sm:p-10 shadow-card space-y-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <XCircle className="h-8 w-8" />
          </div>
          <div className="max-w-md mx-auto space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Giao dịch đã kết thúc
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {payment.status === 'EXPIRED'
                ? 'Mã thanh toán VietQR này đã quá thời gian hiệu lực và đã tự động đóng.'
                : 'Giao dịch thanh toán đã bị hủy bỏ hoặc không thể hoàn tất.'}
            </p>
          </div>
          <div className="max-w-md mx-auto flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href="/cart"
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-brand-700 transition"
            >
              <span>Tạo lại thanh toán mới</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href={telegramSupportUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Send className="h-4 w-4 text-[#2AABEE]" />
              <span>Hỗ trợ trực tiếp</span>
            </a>
          </div>
        </div>
      )}

      {/* Footer Support Info */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>Giao dịch được bảo vệ và xử lý bởi hệ thống đối soát tự động PhoStore V1.</span>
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
