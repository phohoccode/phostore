'use client';

import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import type { CustomerOrderPayment } from '@sumistore/contracts';
import { formatVnd, formatDateTime } from '@/lib/customer-dashboard-client';

interface AccountPaymentCardProps {
  payment: CustomerOrderPayment | null | undefined;
  amountVnd: number;
  publicCode: string;
  orderState: string;
  onRefresh: () => void;
  refreshing?: boolean;
}

export function AccountPaymentCard({
  payment,
  amountVnd,
  publicCode,
  orderState,
  onRefresh,
  refreshing = false,
}: AccountPaymentCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);

  // Render QR
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !payment?.qrPayload) return;
    QRCode.toCanvas(canvas, payment.qrPayload, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    }).catch((err) => {
      console.error('[QRCode] Failed to render VietQR canvas', err);
    });
  }, [payment?.qrPayload]);

  // Countdown timer
  useEffect(() => {
    if (!payment?.expiresAt) {
      setTimeLeftSec(null);
      return;
    }

    const calcRemaining = () => {
      const diffMs = new Date(payment.expiresAt!).getTime() - Date.now();
      return Math.max(0, Math.floor(diffMs / 1000));
    };

    setTimeLeftSec(calcRemaining());

    const interval = setInterval(() => {
      const remaining = calcRemaining();
      setTimeLeftSec(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [payment?.expiresAt]);

  const copyCode = () => {
    const code = publicCode;
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const copyAmount = () => {
    const amt = payment?.amountVnd || amountVnd;
    if (!amt) return;
    navigator.clipboard.writeText(String(amt));
    setCopiedAmount(true);
    setTimeout(() => setCopiedAmount(false), 2000);
  };

  const formatCountdown = (totalSeconds: number | null) => {
    if (totalSeconds === null) return '--:--';
    if (totalSeconds <= 0) return '00:00 (Hết hạn)';
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  };

  const pending = payment?.status === 'PENDING' || payment?.status === 'CREATE_PENDING';
  const reconciling = payment?.reason === 'PAYMENT_RECONCILING' || payment?.status === 'PAYMENT_REVIEW';
  const paid = payment?.status === 'PAID' || orderState === 'PAID' || orderState === 'DELIVERED';
  const expired = payment?.status === 'EXPIRED' || orderState === 'EXPIRED';
  const canceled = payment?.status === 'CANCELED' || orderState === 'CANCELED';

  const effectiveAmount = payment?.amountVnd || amountVnd;
  const effectiveCode = publicCode;

  return (
    <div className="space-y-5 font-sans">
      {/* Header & Total */}
      <div className="border-b border-slate-200/80 pb-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Thông tin thanh toán
          </span>
          {payment?.attemptNo ? (
            <span className="text-[11px] font-medium text-slate-400">
              Lần #{payment.attemptNo}
            </span>
          ) : null}
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
            {formatVnd(effectiveAmount)}
          </span>
          {paid ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Đã thanh toán
            </span>
          ) : pending ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
              Chờ thanh toán
            </span>
          ) : reconciling ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-purple-700 border border-purple-200">
              <Clock className="h-3.5 w-3.5" />
              Đang đối soát
            </span>
          ) : expired || canceled ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 border border-slate-200">
              {expired ? 'Đã hết hạn' : 'Đã hủy'}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Cổng thanh toán tự động VietQR Napas 24/7 qua payOS
        </p>
      </div>

      {/* State 1: PENDING WITH QR */}
      {pending && payment?.qrPayload && (
        <div className="space-y-4">
          {/* VietQR Canvas: Minimal white protective backing for optical camera reading only */}
          <div className="flex flex-col items-center justify-center py-2 text-center">
            <div className="inline-block p-2.5 bg-white rounded-xl border border-slate-200/80 shadow-2xs">
              <canvas ref={canvasRef} aria-label="Mã QR thanh toán VietQR" className="block max-w-full rounded" />
            </div>
            <span className="mt-2.5 text-[11px] font-semibold text-slate-700">
              Mã VietQR NAPAS 24/7
            </span>
            <span className="text-[10px] text-slate-400">
              Quét bằng bất kỳ App ngân hàng nào
            </span>
          </div>

          {/* Countdown timer */}
          {payment.expiresAt && (
            <div className="flex items-center justify-between border-y border-amber-200/70 bg-amber-50/40 py-2.5 px-2 text-xs text-amber-800">
              <span className="flex items-center gap-1.5 font-medium">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                Thời hạn thanh toán:
              </span>
              <span className="font-mono font-bold text-amber-900">
                {formatCountdown(timeLeftSec)}
              </span>
            </div>
          )}

          {/* Transfer detail flat rows */}
          <div className="divide-y divide-slate-200/70 text-xs">
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Số tiền</span>
                <span className="font-bold text-brand-700 text-base tabular-nums">
                  {formatVnd(effectiveAmount)}
                </span>
              </div>
              <button
                type="button"
                onClick={copyAmount}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
              >
                {copiedAmount ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span className="text-emerald-700">Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Sao chép</span>
                  </>
                )}
              </button>
            </div>

            <div className="py-2.5 flex items-center justify-between">
              <div className="min-w-0 flex-1 mr-2">
                <span className="text-[10px] text-slate-400 block uppercase font-medium">Nội dung CK</span>
                <span className="font-mono font-bold text-slate-900 text-sm truncate block">
                  {effectiveCode}
                </span>
              </div>
              <button
                type="button"
                onClick={copyCode}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-2xs shrink-0"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Sao chép</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* payOS checkout link */}
          {payment.checkoutUrl && (
            <a
              href={payment.checkoutUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 hover:border-brand-200 transition"
            >
              <span>Mở trang thanh toán payOS</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* State 2: PENDING BUT NO QR */}
      {pending && !payment?.qrPayload && (
        <div className="border-l-2 border-amber-400 bg-amber-50/40 pl-3.5 py-2 text-xs leading-relaxed text-amber-900">
          <p className="font-semibold">Mã QR đang được khởi tạo</p>
          <p className="mt-0.5 text-amber-700">
            Hệ thống đang chuẩn bị cổng thanh toán payOS. Vui lòng bấm &ldquo;Cập nhật QR&rdquo; bên dưới.
          </p>
        </div>
      )}

      {/* State 3: RECONCILING */}
      {reconciling && (
        <div className="border-l-2 border-purple-500 bg-purple-50/40 pl-3.5 py-2 text-xs leading-relaxed text-purple-900 space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-purple-600" />
            Đang đối soát giao dịch
          </p>
          <p className="text-purple-700">
            Hệ thống đang kiểm tra trạng thái chuyển khoản với ngân hàng. Quá trình tự động diễn ra trong 1-3 phút.
          </p>
        </div>
      )}

      {/* State 4: PAID */}
      {paid && (
        <div className="border-l-2 border-emerald-500 bg-emerald-50/40 pl-3.5 py-2 text-xs text-emerald-900 space-y-1">
          <p className="font-semibold flex items-center gap-1.5 text-emerald-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Thanh toán an toàn đã xác nhận
          </p>
          <p className="text-emerald-700 leading-relaxed">
            {orderState === 'DELIVERED'
              ? 'Đơn hàng đã được thanh toán đầy đủ. Tài nguyên bản quyền đã sẵn sàng trong phần Bàn giao sản phẩm.'
              : 'Đơn hàng đã được thanh toán đầy đủ. Hệ thống đang tiếp tục xử lý và bàn giao tài nguyên bản quyền.'}
          </p>
        </div>
      )}

      {/* State 5: EXPIRED */}
      {expired && (
        <div className="border-l-2 border-slate-400 bg-slate-50/60 pl-3.5 py-2 text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-slate-800 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-slate-500" />
            Đơn hàng đã hết hạn
          </p>
          <p className="text-slate-500">
            Thời hạn giữ chỗ thanh toán đã kết thúc. Quý khách vui lòng tạo đơn mới nếu vẫn có nhu cầu.
          </p>
        </div>
      )}

      {/* Footer Actions */}
      <div className="border-t border-slate-200/80 pt-3 flex items-center justify-between text-[11px] text-slate-400">
        <span>Bảo mật SSL 256-bit</span>
        {payment?.canRefreshQr ? (
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50 transition"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Đang cập nhật...' : 'Cập nhật QR'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 disabled:opacity-50 transition"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        )}
      </div>
    </div>
  );
}
