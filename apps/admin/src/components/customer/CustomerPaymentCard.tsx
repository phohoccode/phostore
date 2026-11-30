'use client';

import { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, RefreshCw } from 'lucide-react';
import type { CustomerOrderWebView } from '@sumistore/contracts';
import { formatCurrencyVnd, formatIctDateTime } from '@/lib/customer/formatters';

export function CustomerPaymentCard({ order }: { order: CustomerOrderWebView }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const payment = order.payment;

  useEffect(() => {
    const canvas = canvasRef.current;
    const qrPayload = payment?.qrPayload;
    if (!canvas || !qrPayload) return;

    let cancelled = false;
    void import('qrcode')
      .then(({ default: QRCode }) => {
        if (cancelled) return;
        return QRCode.toCanvas(canvas, qrPayload, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#0f172a', light: '#ffffff' },
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [payment?.qrPayload]);

  if (!payment) return null;
  const pending = payment.status === 'PENDING';
  const review = payment.reason === 'PAYMENT_RECONCILING';
  const expired = payment.status === 'EXPIRED';
  const paid = payment.status === 'PAID';

  return (
    <section className="space-y-4 border-b border-slate-200/80 pb-5" aria-live="polite">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-800">Thanh toán đơn hàng</p>
          <p className="mt-1 text-[11px] text-slate-500">Lần thanh toán #{payment.attemptNo}</p>
        </div>
        {pending && <RefreshCw className="h-4 w-4 text-brand-600" aria-label="Đang chờ thanh toán" />}
        {paid && <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-label="Đã thanh toán" />}
        {review && <Clock className="h-5 w-5 text-amber-600" aria-label="Đang kiểm tra thanh toán" />}
        {expired && <AlertTriangle className="h-5 w-5 text-rose-600" aria-label="Đã hết hạn" />}
      </div>

      {pending && payment.qrPayload && (
        <div className="grid gap-4 sm:grid-cols-[auto,1fr] sm:items-center">
          <div className="mx-auto rounded-none border border-slate-200 bg-white p-2">
            <canvas ref={canvasRef} className="max-w-full rounded-none" aria-label="Mã QR thanh toán" />
          </div>
          <div className="space-y-3 text-sm text-slate-700">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">Số tiền</span>
              <strong className="text-brand-700">{formatCurrencyVnd(payment.amountVnd)}</strong>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Quét mã bằng ứng dụng ngân hàng. Hệ thống chỉ hiển thị QR của lần thanh toán hiện tại.
            </p>
            {payment.checkoutUrl && (
              <a href={payment.checkoutUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:underline">
                Mở trang thanh toán <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {pending && !payment.qrPayload && (
        <p className="rounded-none border-l-2 border-amber-500 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-900">
          Mã QR đang được tạo. Vui lòng bấm “Cập nhật trạng thái” sau vài giây để hiển thị mã.
        </p>
      )}

      {review && (
        <p className="rounded-none border-l-2 border-amber-500 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-900">
          Giao dịch đang được kiểm tra. Bạn không cần thanh toán lại trong lúc hệ thống đang xử lý.
        </p>
      )}
      {paid && <p className="text-sm text-emerald-700">Đã ghi nhận thanh toán an toàn.</p>}
      {expired && (
        <p className="text-xs leading-relaxed text-slate-600">
          {payment.reason === 'ORDER_EXPIRED' ? 'Đơn hàng đã hết hạn thanh toán.' : 'Lần thanh toán này đã hết hạn.'}
          {payment.canCreateNewAttempt && ' Bạn có thể tạo đơn mới từ giỏ hàng.'}
        </p>
      )}

      {pending && payment.expiresAt && (
        <p className="text-[11px] text-slate-500">Hết hạn: {formatIctDateTime(payment.expiresAt)}</p>
      )}
      <p className="text-[10px] text-slate-400">Cập nhật lúc: {formatIctDateTime(payment.serverTime)}</p>
    </section>
  );
}
