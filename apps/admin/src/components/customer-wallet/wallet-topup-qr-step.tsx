'use client';

import React, { useRef } from 'react';
import { Copy, Check, Clock, CheckCircle2, ExternalLink, Loader2, ShieldAlert } from 'lucide-react';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';
import { formatVnd, type CustomerWalletTopup } from '@/lib/customer-wallet-client';
import {
  formatCountdownMmSs,
  useCountdownSeconds,
  useQrCanvas,
  useTransientCopy,
} from '@/lib/use-qr-payment-helpers';

interface WalletTopupQrStepProps {
  topupData: CustomerWalletTopup;
  onClose: () => void;
  onBackToInput: () => void;
}

export function WalletTopupQrStep({
  topupData,
  onClose,
  onBackToInput,
}: WalletTopupQrStepProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { copiedKey, copy } = useTransientCopy();

  useQrCanvas(canvasRef, topupData.qrPayload, { width: 220, enabled: true });
  const timeLeftSec = useCountdownSeconds(topupData.expiresAt, true);

  const isTerminalSuccess = topupData.status === 'PAID_CREDITED';
  const isExpired = topupData.status === 'EXPIRED' || (timeLeftSec !== null && timeLeftSec <= 0);
  const isReconcile = topupData.status === 'RECONCILIATION_REQUIRED';

  return (
    <div className="mt-5 space-y-5">
      {isTerminalSuccess ? (
        <div className="py-6 text-center space-y-4">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-none bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-slate-900">Nạp tiền thành công!</h3>
            <p className="text-xs text-slate-500">
              Số tiền{' '}
              <span className="font-bold text-emerald-600">{formatVnd(topupData.amountVnd)}</span>{' '}
              đã được cộng vào ví của bạn.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="control w-full bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 transition justify-center"
          >
            Hoàn tất
          </button>
        </div>
      ) : (
        <>
          {isReconcile && (
            <div className="rounded-none bg-amber-50/80 border-l-2 border-amber-500 p-3.5 text-xs text-amber-800 space-y-2">
              <div className="flex items-center gap-2 font-bold text-amber-900">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                <span>Giao dịch đang được đối soát</span>
              </div>
              <p className="leading-relaxed">
                Hệ thống đang kiểm tra thanh toán với ngân hàng. Nếu bạn đã chuyển tiền, vui lòng không thực hiện lại và liên hệ hỗ trợ Telegram để được cộng tiền ngay.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href="https://t.me/phohoccode"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-bold text-brand-600 hover:underline"
                >
                  <span>Liên hệ hỗ trợ @phohoccode</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <SupportContactLinks showTelegram={false} size="sm" />
              </div>
            </div>
          )}

          {isExpired && !isReconcile && (
            <div className="rounded-none bg-slate-100 border-l-2 border-slate-400 p-3.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span>Mã thanh toán này đã hết hạn hiệu lực.</span>
              <button
                type="button"
                onClick={onBackToInput}
                className="control-text font-bold text-brand-600 hover:underline justify-center shrink-0"
              >
                Tạo mã mới
              </button>
            </div>
          )}

          <div className="flex flex-col items-center justify-center py-2 space-y-3">
            <div className="relative p-2 bg-white rounded-none border border-slate-200">
              <canvas ref={canvasRef} className="block mx-auto rounded-none" />
              {isExpired && (
                <div className="absolute inset-0 bg-white/90 backdrop-blur-2xs flex flex-col items-center justify-center rounded-none p-4 text-center">
                  <Clock className="h-8 w-8 text-slate-400 mb-1" />
                  <span className="text-xs font-bold text-slate-700">Mã QR hết hạn</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              <span>Hiệu lực còn lại:</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatCountdownMmSs(timeLeftSec)}
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-200/80 border-y border-slate-200/80 text-xs">
            <div className="flex items-center justify-between py-2.5">
              <div>
                <span className="text-[11px] text-slate-400 block">Số tiền nạp</span>
                <span className="font-bold text-sm text-slate-900 tabular-nums">
                  {formatVnd(topupData.amountVnd)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void copy(String(topupData.amountVnd), 'amount')}
                className="control-compact inline-flex items-center gap-1.5 border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50 transition"
              >
                {copiedKey === 'amount' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-600 font-medium">Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Sao chép</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between py-2.5">
              <div>
                <span className="text-[11px] text-slate-400 block">Mã đơn / Nội dung</span>
                <span className="font-mono font-bold text-xs text-slate-900">
                  {topupData.payosOrderCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void copy(String(topupData.payosOrderCode), 'orderCode')}
                className="control-compact inline-flex items-center gap-1.5 border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50 transition"
              >
                {copiedKey === 'orderCode' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-600 font-medium">Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Sao chép</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
              <span>Hệ thống tự động ghi nhận khi bạn chuyển khoản thành công...</span>
            </div>

            {topupData.checkoutUrl && (
              <a
                href={topupData.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="control w-full inline-flex items-center justify-center gap-2 border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <span>Mở cổng thanh toán payOS</span>
                <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
              </a>
            )}
          </div>
        </>
      )}
    </div>
  );
}
