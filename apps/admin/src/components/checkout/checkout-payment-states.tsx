'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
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
  ArrowLeft,
  FileText,
} from 'lucide-react';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';
import { formatVnd, type PaymentView } from '@/lib/checkout-client';
import {
  formatCountdownMmSs,
  useCountdownSeconds,
  useQrCanvas,
  useTransientCopy,
} from '@/lib/use-qr-payment-helpers';

export function PaymentPaidState({ payment }: { payment: PaymentView }) {
  return (
    <div className="space-y-6 text-center max-w-2xl mx-auto py-8">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-none bg-emerald-100 text-emerald-600">
        <CheckCircle2 className="h-8 w-8" />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Thanh toán thành công!</h2>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          {payment.paymentMethod === 'WALLET'
            ? 'Hệ thống đã trừ số dư ví và xác nhận thanh toán thành công. Cảm ơn bạn đã mua sắm tại PhoStore!'
            : 'Giao dịch chuyển khoản đã được xác nhận thành công. Cảm ơn bạn đã mua sắm tại PhoStore!'}
        </p>
      </div>

      <div className="rounded-none border border-slate-200/90 bg-slate-50/70 p-4 text-left space-y-2.5 text-xs">
        <div className="flex justify-between items-center">
          <span className="text-slate-500">Mã đơn hàng:</span>
          <strong className="font-mono text-slate-900 text-sm">{payment.publicCode}</strong>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-slate-500">Phương thức:</span>
          <span className="font-semibold text-slate-800">
            {payment.paymentMethod === 'WALLET' ? 'Số dư ví' : 'Chuyển khoản VietQR'}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-slate-500">Sản phẩm:</span>
          <span className="font-bold text-slate-900 truncate max-w-[240px]">{payment.title}</span>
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

      <div className="rounded-none border border-brand-200/80 bg-brand-50/40 p-3.5 text-xs text-brand-900 text-left space-y-1">
        <div className="flex items-center gap-1.5 font-bold text-brand-800">
          <ShieldCheck className="h-4 w-4 text-brand-600 shrink-0" />
          <span>Quy trình giao nhận sản phẩm</span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Mã kích hoạt hoặc thông tin bàn giao đã được cập nhật trực tiếp tại mục{' '}
          <strong className="text-slate-800">Lịch sử đơn hàng</strong> trong tài khoản của bạn.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <Link
          href={`/account/orders/${encodeURIComponent(payment.publicCode)}`}
          className="control inline-flex flex-1 items-center justify-center gap-2 bg-slate-900 px-5 text-xs sm:text-sm font-bold text-white hover:bg-slate-800 transition"
        >
          <FileText className="h-4 w-4" />
          <span>Xem đơn hàng & nhận sản phẩm</span>
        </Link>
        <Link
          href="/account/orders"
          className="control inline-flex flex-1 items-center justify-center gap-2 border border-slate-200 bg-white px-5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
        >
          <span>Lịch sử đơn hàng</span>
        </Link>
      </div>
    </div>
  );
}

export function PaymentPendingQrState({ payment }: { payment: PaymentView }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { copiedKey, copy } = useTransientCopy();
  useQrCanvas(canvasRef, payment.qrPayload, { width: 240, enabled: true });
  const timeLeftSec = useCountdownSeconds(payment.expiresAt, true);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
      <div className="md:col-span-5 flex flex-col items-center space-y-4">
        <div className="p-3 bg-white rounded-none border border-slate-200/80">
          <canvas ref={canvasRef} className="max-w-full rounded-none" aria-label="Mã VietQR" />
        </div>

        <div className="text-center">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
            Mã VietQR NAPAS 24/7
          </span>
          <span className="text-[10px] text-slate-400">
            Sử dụng App Ngân hàng bất kỳ để quét mã
          </span>
        </div>

        <div className="flex w-full items-center justify-center gap-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 rounded-none px-3 py-2">
          <Clock className="h-4 w-4 text-amber-600 shrink-0" />
          <span>Hiệu lực thanh toán:</span>
          <span className="font-mono text-sm font-bold">{formatCountdownMmSs(timeLeftSec)}</span>
        </div>

        {payment.checkoutUrl && (
          <a
            href={payment.checkoutUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700 hover:underline pt-1"
          >
            <span>Mở trang thanh toán trên trình duyệt</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      <div className="md:col-span-7 space-y-5 md:border-l md:border-slate-200/80 md:pl-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-brand-600">
            Thông tin chuyển khoản
          </span>
          <h2 className="mt-1 text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            Quét mã hoặc chuyển khoản thủ công
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Hệ thống tự động phát hiện và xác thực giao dịch trong 3-15 giây ngay khi tiền về tài khoản.
          </p>
        </div>

        <div className="divide-y divide-slate-200/80 text-xs sm:text-sm">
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
              onClick={() => payment.amountVnd && void copy(String(payment.amountVnd), 'amount')}
              className="control inline-flex items-center gap-1.5 border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              {copiedKey === 'amount' ? (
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

          {payment.appliedCode && (
            <div className="py-2.5 flex items-center justify-between text-xs bg-emerald-50/60 dark:bg-emerald-950/30 px-3 rounded-none border border-emerald-200/60 dark:border-emerald-800/60">
              <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                Đã áp dụng mã <strong className="font-mono">{payment.appliedCode.code}</strong>:
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                - {formatVnd(payment.discountVnd || payment.appliedCode.discountVnd)}
              </span>
            </div>
          )}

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
              onClick={() => payment.publicCode && void copy(payment.publicCode, 'code')}
              className="control inline-flex items-center gap-1.5 bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 transition shrink-0"
            >
              {copiedKey === 'code' ? (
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

          <div className="py-3 flex items-center justify-between text-xs text-slate-600">
            <span>Sản phẩm đặt mua:</span>
            <span className="font-semibold text-slate-800 truncate max-w-[240px]">
              {payment.title} (x{payment.quantity})
            </span>
          </div>
        </div>

        <div className="border-l-4 border-amber-400 bg-amber-50/50 rounded-none p-3.5 text-xs text-amber-900 space-y-1">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>Lưu ý quan trọng khi chuyển khoản</span>
          </div>
          <p className="leading-relaxed text-amber-800 text-[11px]">
            Vui lòng chuyển <strong>đúng số tiền</strong> và điền{' '}
            <strong>chính xác nội dung chuyển khoản</strong> ({payment.publicCode}). Không sửa đổi nội dung để hệ thống tự động hoàn tất đơn hàng.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400 pt-1">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand-600" />
          <span>Đang chờ xác nhận thanh toán...</span>
        </div>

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
  );
}

export function PaymentReviewState({
  telegramSupportUrl,
  onRefresh,
}: {
  telegramSupportUrl: string;
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-5 text-center max-w-xl mx-auto py-8">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-none bg-amber-50 text-amber-600">
        <Clock className="h-7 w-7 animate-pulse" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">Đang kiểm tra thanh toán</h2>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          Hệ thống đã nhận được yêu cầu và đang kiểm tra dữ liệu với ngân hàng. Bạn vui lòng không chuyển khoản lại để tránh trùng lặp.
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <button
          type="button"
          onClick={onRefresh}
          className="control inline-flex flex-1 items-center justify-center gap-2 bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 transition"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Kiểm tra lại</span>
        </button>
        <SupportContactLinks telegramUrl={telegramSupportUrl} className="flex-1 justify-center" />
      </div>
    </div>
  );
}

export function PaymentClosedState({
  status,
  telegramSupportUrl,
}: {
  status: string;
  telegramSupportUrl: string;
}) {
  return (
    <div className="space-y-5 text-center max-w-xl mx-auto py-8">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-none bg-rose-50 text-rose-600">
        <XCircle className="h-7 w-7" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">Giao dịch đã kết thúc</h2>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          {status === 'EXPIRED'
            ? 'Mã thanh toán VietQR này đã quá thời gian hiệu lực và đã tự động đóng.'
            : 'Giao dịch thanh toán đã bị hủy bỏ hoặc không thể hoàn tất.'}
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <Link
          href="/cart"
          className="control inline-flex flex-1 items-center justify-center gap-2 bg-slate-900 px-6 text-xs font-semibold text-white hover:bg-slate-800 transition"
        >
          <span>Tạo lại thanh toán mới</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
        <SupportContactLinks telegramUrl={telegramSupportUrl} className="flex-1 justify-center" />
      </div>
    </div>
  );
}
