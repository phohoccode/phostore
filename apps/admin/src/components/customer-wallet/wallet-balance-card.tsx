'use client';

import React from 'react';
import { Wallet, RefreshCw, PlusCircle } from 'lucide-react';
import { formatVnd, type CustomerWalletBalance } from '@/lib/customer-wallet-client';

interface WalletBalanceCardProps {
  balance: CustomerWalletBalance | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenTopup: () => void;
}

export function WalletBalanceCard({
  balance,
  isLoading,
  isRefreshing,
  error,
  onRefresh,
  onOpenTopup,
}: WalletBalanceCardProps) {
  if (isLoading && !balance) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-2xs animate-pulse font-sans">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-2xl bg-slate-200" />
            <div className="space-y-2">
              <div className="h-3.5 w-28 rounded bg-slate-200" />
              <div className="h-9 w-44 rounded-lg bg-slate-200" />
              <div className="h-3 w-32 rounded bg-slate-100" />
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-11 w-11 rounded-xl bg-slate-200" />
            <div className="h-11 w-36 rounded-xl bg-slate-200" />
          </div>
        </div>
      </div>
    );
  }

  const formattedAmount = balance ? formatVnd(balance.availableBalanceVnd) : '0 ₫';
  const updatedDate = balance?.updatedAt
    ? new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(balance.updatedAt))
    : null;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-2xs font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Balance Profile Header */}
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 font-bold border border-brand-200/80 shadow-2xs">
            <Wallet className="h-7 w-7" />
          </div>
          <div className="space-y-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Số dư ví khả dụng
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                {formattedAmount}
              </span>
            </div>
            {updatedDate && (
              <p className="text-[11px] text-slate-400">
                Cập nhật lúc: <span className="tabular-nums font-medium text-slate-600">{updatedDate}</span>
              </p>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 self-start sm:self-center">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Làm mới số dư"
            title="Làm mới số dư"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 active:scale-95 transition disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-brand-600' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={onOpenTopup}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-500 hover:bg-brand-600 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-2xs active:scale-95 transition"
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>Nạp thêm tiền</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border-l-2 border-rose-500 bg-rose-50/60 p-3.5 text-xs text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="font-bold underline ml-2 hover:text-rose-900"
          >
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}
