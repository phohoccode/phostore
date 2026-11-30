'use client';

import React from 'react';
import { Wallet, RefreshCw, PlusCircle } from 'lucide-react';
import { CssCountUp } from '@/components/CssCountUp';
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
      <div className="rounded-none border border-slate-200/90 bg-white p-5 sm:p-6 animate-pulse font-sans">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-none bg-slate-200" />
            <div className="space-y-2">
              <div className="h-3.5 w-28 rounded-none bg-slate-200" />
              <div className="h-9 w-44 rounded-none bg-slate-200" />
              <div className="h-3 w-32 rounded-none bg-slate-100" />
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-11 w-11 rounded-none bg-slate-200" />
            <div className="h-11 w-36 rounded-none bg-slate-200" />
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
    <div className="rounded-none border border-slate-200/90 bg-white p-5 sm:p-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Balance Profile Header */}
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-none bg-brand-50 text-brand-600 font-bold">
            <Wallet className="h-7 w-7" />
          </div>
          <div className="space-y-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Số dư ví khả dụng
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                <CssCountUp value={formattedAmount} />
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
            className="control-icon inline-flex items-center justify-center border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-brand-600' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={onOpenTopup}
            className="control inline-flex items-center justify-center gap-2 bg-brand-500 hover:bg-brand-600 px-5 text-xs sm:text-sm font-semibold text-white transition"
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>Nạp thêm tiền</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-none border-l-2 border-rose-500 bg-rose-50/60 p-3.5 text-xs text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="control-text font-bold underline ml-2 hover:text-rose-900 justify-center"
          >
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}
