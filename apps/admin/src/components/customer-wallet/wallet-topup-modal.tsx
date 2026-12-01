'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Copy,
  Check,
  Clock,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  QrCode,
  ShieldAlert,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import { SupportContactLinks } from '@/components/storefront/support-contact-links';
import {
  formatVnd,
  generateTopupIdempotencyKey,
  createCustomerWalletTopup,
  fetchCustomerWalletTopupStatus,
  getTopupStatusMeta,
  type CustomerWalletTopup,
} from '@/lib/customer-wallet-client';
import { Portal } from '@/components/Portal';
import { useScrollLock } from '@/lib/scroll-lock';

interface WalletTopupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  csrfToken?: string;
  initialAmount?: number;
}

const PRESET_AMOUNTS = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000];
const MIN_AMOUNT = 10_000;
const MAX_AMOUNT = 10_000_000;
const POLLING_INTERVAL_MS = 3000;

export function WalletTopupModal({
  isOpen,
  onClose,
  onSuccess,
  csrfToken,
  initialAmount,
}: WalletTopupModalProps) {
  useScrollLock(isOpen);

  const [step, setStep] = useState<'input' | 'qr'>('input');
  const [amountVnd, setAmountVnd] = useState<number>(initialAmount || 100_000);
  const [customInput, setCustomInput] = useState<string>(
    initialAmount ? String(initialAmount) : '100000',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [topupData, setTopupData] = useState<CustomerWalletTopup | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);

  // Sync initialAmount if changed
  useEffect(() => {
    if (initialAmount && initialAmount >= MIN_AMOUNT && initialAmount <= MAX_AMOUNT) {
      setAmountVnd(initialAmount);
      setCustomInput(String(initialAmount));
    }
  }, [initialAmount]);

  // Reset modal state on open/close
  useEffect(() => {
    if (!isOpen) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      setStep('input');
      setSubmitError(null);
      setIsSubmitting(false);
      setTopupData(null);
      setTimeLeftSec(null);
    }
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Preset selection handler
  const handleSelectPreset = (amount: number) => {
    setAmountVnd(amount);
    setCustomInput(String(amount));
    setSubmitError(null);
  };

  // Custom amount input change handler
  const handleCustomInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/[^0-9]/g, '');
    setCustomInput(rawValue);
    const parsed = parseInt(rawValue, 10);
    if (!isNaN(parsed)) {
      setAmountVnd(parsed);
    } else {
      setAmountVnd(0);
    }
    setSubmitError(null);
  };

  // Create Top-up Intent
  const handleCreateTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amountVnd < MIN_AMOUNT || amountVnd > MAX_AMOUNT) {
      setSubmitError(
        `Số tiền nạp tối thiểu là ${formatVnd(MIN_AMOUNT)} và tối đa là ${formatVnd(MAX_AMOUNT)}.`,
      );
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const idempotencyKey = generateTopupIdempotencyKey();
      const topup = await createCustomerWalletTopup(
        { amountVnd, idempotencyKey },
        csrfToken,
      );
      setTopupData(topup);
      setStep('qr');
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Không thể tạo yêu cầu nạp tiền lúc này.';
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Render QR Canvas when topupData is available
  useEffect(() => {
    const canvas = canvasRef.current;
    const qrPayload = topupData?.qrPayload;
    if (step !== 'qr' || !qrPayload || !canvas) return;

    let cancelled = false;
    void import('qrcode')
      .then(({ default: QRCode }) => {
        if (cancelled) return;
        QRCode.toCanvas(
          canvas,
          qrPayload,
          {
            width: 220,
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
      })
      .catch((err) => {
        console.error('[QRCode] Failed to load QRCode module', err);
      });

    return () => {
      cancelled = true;
    };
  }, [step, topupData?.qrPayload]);

  // Countdown timer for Top-up expiration
  useEffect(() => {
    if (step !== 'qr' || !topupData?.expiresAt) return;

    const calculateRemaining = () => {
      const diffMs = new Date(topupData.expiresAt).getTime() - Date.now();
      return Math.max(0, Math.floor(diffMs / 1000));
    };

    setTimeLeftSec(calculateRemaining());

    const timer = setInterval(() => {
      const sec = calculateRemaining();
      setTimeLeftSec(sec);
      if (sec <= 0) {
        clearInterval(timer);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [step, topupData?.expiresAt]);

  // Polling for top-up status until terminal state
  const pollStatus = useCallback(async () => {
    if (!topupData?.id) return;
    try {
      const statusRes = await fetchCustomerWalletTopupStatus(topupData.id);
      setTopupData(statusRes);

      if (statusRes.status === 'PAID_CREDITED') {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
        if (onSuccess) onSuccess();
      } else if (
        statusRes.status === 'EXPIRED' ||
        statusRes.status === 'FAILED' ||
        statusRes.status === 'RECONCILIATION_REQUIRED'
      ) {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      }
    } catch {
      // Ignore background transient network hiccups
    }
  }, [topupData?.id, onSuccess]);

  useEffect(() => {
    if (
      step !== 'qr' ||
      !topupData?.id ||
      topupData.status === 'PAID_CREDITED' ||
      topupData.status === 'EXPIRED' ||
      topupData.status === 'FAILED' ||
      topupData.status === 'RECONCILIATION_REQUIRED'
    ) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      return;
    }

    pollTimerRef.current = setInterval(pollStatus, POLLING_INTERVAL_MS);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [step, topupData?.id, topupData?.status, pollStatus]);

  // Copy helper
  const handleCopy = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback
    }
  };

  const formatCountdown = (seconds: number | null) => {
    if (seconds === null) return '--:--';
    if (seconds <= 0) return '00:00 (Hết hạn)';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (!isOpen) return null;

  const isTerminalSuccess = topupData?.status === 'PAID_CREDITED';
  const isExpired = topupData?.status === 'EXPIRED' || (timeLeftSec !== null && timeLeftSec <= 0);
  const isReconcile = topupData?.status === 'RECONCILIATION_REQUIRED';
  const statusMeta = topupData ? getTopupStatusMeta(topupData.status) : null;

  return (
    <Portal>
      <div
        role="presentation"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      >
        {/* Animated Full Viewport Backdrop with click outside */}
        <div
          role="presentation"
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
        />

        {/* Animated Dialog Surface */}
        <div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="wallet-topup-title"
          className="relative z-10 w-full max-w-lg rounded-none bg-white border border-slate-200/90 p-4 sm:p-6 max-h-[92vh] overflow-y-auto font-sans animate-dialog-modal flex flex-col"
        >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            {step === 'qr' && !isTerminalSuccess && (
              <button
                type="button"
                onClick={() => setStep('input')}
                aria-label="Quay lại chọn số tiền"
                className="control-icon-compact text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition justify-center"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}
            <div>
              <h2 id="wallet-topup-title" className="text-base sm:text-lg font-bold text-slate-900">
                {step === 'input' ? 'Nạp tiền vào ví' : 'Quét mã VietQR để nạp tiền'}
              </h2>
              <p className="text-xs text-slate-500">
                {step === 'input'
                  ? 'Nạp tiền nhanh qua chuyển khoản ngân hàng 24/7 (payOS)'
                  : `Mã giao dịch: #${topupData?.payosOrderCode ?? '------'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ nạp tiền"
            className="control-icon text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* STEP 1: Amount Selection */}
        {step === 'input' && (
          <form onSubmit={handleCreateTopup} className="mt-5 space-y-5">
            {/* Quick Presets */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Chọn nhanh mệnh giá
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PRESET_AMOUNTS.map((preset) => {
                  const isSelected = amountVnd === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`control border px-2 sm:px-3 text-xs font-bold transition justify-center ${
                        isSelected
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {formatVnd(preset)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Amount Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="topup-amount-input"
                className="text-xs font-semibold uppercase tracking-wider text-slate-500"
              >
                Hoặc nhập số tiền tùy chọn (VND)
              </label>
              <div className="relative">
                <input
                  id="topup-amount-input"
                  type="text"
                  inputMode="numeric"
                  value={customInput}
                  onChange={handleCustomInputChange}
                  placeholder="Ví dụ: 250000"
                  className="form-field w-full border border-slate-200 bg-white px-4 text-sm font-bold text-slate-900 placeholder-slate-400"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                  VND
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Tối thiểu: {formatVnd(MIN_AMOUNT)}</span>
                <span>Tối đa: {formatVnd(MAX_AMOUNT)}</span>
              </div>
            </div>

            {submitError && (
              <div className="rounded-none bg-rose-50/80 border-l-2 border-rose-500 p-3 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Submit Action */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting || amountVnd < MIN_AMOUNT || amountVnd > MAX_AMOUNT}
                className="control w-full bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang tạo mã VietQR...</span>
                  </>
                ) : (
                  <>
                    <QrCode className="h-4 w-4" />
                    <span>Tiếp tục: Nạp {formatVnd(amountVnd)}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: VietQR Presentation & Polling */}
        {step === 'qr' && topupData && (
          <div className="mt-5 space-y-5">
            {/* Success state */}
            {isTerminalSuccess ? (
              <div className="py-6 text-center space-y-4">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-none bg-emerald-100 text-emerald-600">
                  <CheckCircle2 className="h-10 w-10" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-slate-900">Nạp tiền thành công!</h3>
                  <p className="text-xs text-slate-500">
                    Số tiền{' '}
                    <span className="font-bold text-emerald-600">
                      {formatVnd(topupData.amountVnd)}
                    </span>{' '}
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
                {/* Reconciliation alert */}
                {isReconcile && (
                  <div className="rounded-none bg-amber-50/80 border-l-2 border-amber-500 p-3.5 text-xs text-amber-800 space-y-2">
                    <div className="flex items-center gap-2 font-bold text-amber-900">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>Giao dịch đang được đối soát</span>
                    </div>
                    <p className="leading-relaxed">
                      Hệ thống đang kiểm tra thanh toán với ngân hàng. Nếu bạn đã chuyển tiền, vui
                      lòng không thực hiện lại và liên hệ hỗ trợ Telegram để được cộng tiền ngay.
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

                {/* Expired alert */}
                {isExpired && !isReconcile && (
                  <div className="rounded-none bg-slate-100 border-l-2 border-slate-400 p-3.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                    <span>Mã thanh toán này đã hết hạn hiệu lực.</span>
                    <button
                      type="button"
                      onClick={() => setStep('input')}
                      className="control-text font-bold text-brand-600 hover:underline justify-center shrink-0"
                    >
                      Tạo mã mới
                    </button>
                  </div>
                )}

                {/* QR Canvas Container */}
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

                  {/* Countdown Timer */}
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    <span>Hiệu lực còn lại:</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatCountdown(timeLeftSec)}
                    </span>
                  </div>
                </div>

                {/* Transfer Details with One-click Copy */}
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
                      onClick={() => handleCopy(String(topupData.amountVnd), 'amount')}
                      className="control-compact inline-flex items-center gap-1.5 border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50 transition"
                    >
                      {copiedField === 'amount' ? (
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
                      onClick={() => handleCopy(String(topupData.payosOrderCode), 'orderCode')}
                      className="control-compact inline-flex items-center gap-1.5 border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50 transition"
                    >
                      {copiedField === 'orderCode' ? (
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

                {/* Polling indicator & Direct Link */}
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
        )}
      </div>
    </div>
  </Portal>
);
}
