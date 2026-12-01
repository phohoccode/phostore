'use client';

import React, { useRef } from 'react';
import { X, ArrowLeft } from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useScrollLock } from '@/lib/scroll-lock';
import { useWalletTopup } from '@/lib/use-wallet-topup';
import { WalletTopupAmountStep } from './wallet-topup-amount-step';
import { WalletTopupQrStep } from './wallet-topup-qr-step';

interface WalletTopupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  csrfToken?: string;
  initialAmount?: number;
}

export function WalletTopupModal({
  isOpen,
  onClose,
  onSuccess,
  csrfToken,
  initialAmount,
}: WalletTopupModalProps) {
  useScrollLock(isOpen);
  const modalRef = useRef<HTMLDivElement | null>(null);

  const {
    step,
    setStep,
    amountVnd,
    customInput,
    isSubmitting,
    submitError,
    topupData,
    handleSelectPreset,
    handleCustomInputChange,
    handleCreateTopup,
  } = useWalletTopup({
    isOpen,
    onClose,
    onSuccess,
    csrfToken,
    initialAmount,
  });

  if (!isOpen) return null;

  const isTerminalSuccess = topupData?.status === 'PAID_CREDITED';

  return (
    <Portal>
      <div
        role="presentation"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      >
        <div
          role="presentation"
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
        />

        <div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="wallet-topup-title"
          className="relative z-10 w-full max-w-lg rounded-none bg-white border border-slate-200/90 p-4 sm:p-6 max-h-[92vh] overflow-y-auto font-sans animate-dialog-modal flex flex-col"
        >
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
                <h2
                  id="wallet-topup-title"
                  className="text-base sm:text-lg font-bold text-slate-900"
                >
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

          {step === 'input' && (
            <WalletTopupAmountStep
              amountVnd={amountVnd}
              customInput={customInput}
              isSubmitting={isSubmitting}
              submitError={submitError}
              onSelectPreset={handleSelectPreset}
              onCustomInputChange={handleCustomInputChange}
              onSubmit={handleCreateTopup}
            />
          )}

          {step === 'qr' && topupData && (
            <WalletTopupQrStep
              topupData={topupData}
              onClose={onClose}
              onBackToInput={() => setStep('input')}
            />
          )}
        </div>
      </div>
    </Portal>
  );
}
