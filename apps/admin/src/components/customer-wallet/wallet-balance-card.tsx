'use client';

import React from 'react';
import { Wallet, RefreshCw, PlusCircle, ArrowUpRight } from 'lucide-react';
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
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-4 w-32 rounded bg-slate-200" />
          <div className="h-8 w-8 rounded-lg bg-slate-100" />
        </div>
        <div className="h-10 w-48 rounded-lg bg-slate-200" />
        <div className="flex items-center justify-between pt-2">
          <div className="h-4 w-36 rounded bg-slate-100" />
          <div className="h-10 w-28 rounded-xl bg-slate-200" />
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
    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-2xs transition-all">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Balance Info */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <Wallet className="h-4 w-4 text-brand-600" />
            <span>Số dư ví PhoStore</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 tabular-nums">
              {formattedAmount}
            </span>
          </div>
          {updatedDate && (
            <p className="text-[11px] text-slate-500">
              Cập nhật lúc: <span className="tabular-nums font-medium text-slate-600">{updatedDate}</span>
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 pt-2 sm:pt-0">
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
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-2xs hover:bg-brand-700 active:scale-95 transition"
          >
            <PlusCircle className="h-4 w-4 shrink-0" />
            <span>Nạp thêm tiền</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200/80 p-3 text-xs text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="font-semibold underline ml-2 hover:text-rose-900"
          >
            Thử lại
          </button>
        </div>
      )}
    </div>
  );
}
