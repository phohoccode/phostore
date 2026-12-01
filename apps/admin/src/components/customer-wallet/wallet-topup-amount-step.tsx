'use client';

import React, { type ChangeEvent, type FormEvent } from 'react';
import { AlertCircle, Loader2, QrCode } from 'lucide-react';
import { formatVnd } from '@/lib/customer-wallet-client';
import {
  WALLET_TOPUP_MAX_AMOUNT,
  WALLET_TOPUP_MIN_AMOUNT,
  WALLET_TOPUP_PRESET_AMOUNTS,
} from '@/lib/use-wallet-topup';

interface WalletTopupAmountStepProps {
  amountVnd: number;
  customInput: string;
  isSubmitting: boolean;
  submitError: string | null;
  onSelectPreset: (amount: number) => void;
  onCustomInputChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: (e: FormEvent) => void;
}

export function WalletTopupAmountStep({
  amountVnd,
  customInput,
  isSubmitting,
  submitError,
  onSelectPreset,
  onCustomInputChange,
  onSubmit,
}: WalletTopupAmountStepProps) {
  return (
    <form onSubmit={onSubmit} className="mt-5 space-y-5">
      <div className="space-y-2">
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Chọn nhanh mệnh giá
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {WALLET_TOPUP_PRESET_AMOUNTS.map((preset) => {
            const isSelected = amountVnd === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onSelectPreset(preset)}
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
            onChange={onCustomInputChange}
            placeholder="Ví dụ: 250000"
            className="form-field w-full border border-slate-200 bg-white px-4 text-sm font-bold text-slate-900 placeholder-slate-400"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
            VND
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Tối thiểu: {formatVnd(WALLET_TOPUP_MIN_AMOUNT)}</span>
          <span>Tối đa: {formatVnd(WALLET_TOPUP_MAX_AMOUNT)}</span>
        </div>
      </div>

      {submitError && (
        <div className="rounded-none bg-rose-50/80 border-l-2 border-rose-500 p-3 text-xs text-rose-700 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="pt-2">
        <button
          type="submit"
          disabled={
            isSubmitting ||
            amountVnd < WALLET_TOPUP_MIN_AMOUNT ||
            amountVnd > WALLET_TOPUP_MAX_AMOUNT
          }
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
  );
}
