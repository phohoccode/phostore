'use client';

import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  History,
  RotateCcw,
  ShoppingBag,
  PlusCircle,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import {
  formatVnd,
  getLedgerOperationMeta,
  type CustomerWalletTransaction,
} from '@/lib/customer-wallet-client';

interface WalletTransactionsTableProps {
  transactions: CustomerWalletTransaction[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  nextCursor?: string;
  onLoadMore?: () => void;
}

export function WalletTransactionsTable({
  transactions,
  isLoading,
  error,
  onRefresh,
  nextCursor,
  onLoadMore,
}: WalletTransactionsTableProps) {
  if (isLoading && transactions.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs space-y-4 font-sans animate-pulse">
        <div className="h-5 w-44 rounded bg-slate-200" />
        <div className="space-y-3 pt-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 w-full rounded-xl bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  const formatDateTime = (dateStr: string) => {
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(dateStr));
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-2xs space-y-5 font-sans">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-brand-600" />
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            Lịch sử giao dịch
          </h3>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="text-xs font-medium text-slate-500 hover:text-slate-800 transition"
        >
          Làm mới
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200/80 p-3.5 text-xs text-rose-700 flex items-center justify-between">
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

      {transactions.length === 0 && !error ? (
        <div className="py-12 text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
            <History className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-700">Chưa có giao dịch nào</p>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Các biến động số dư khi bạn nạp tiền hoặc thanh toán đơn hàng sẽ được ghi nhận chi tiết tại đây.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="pb-3 pl-1">Giao dịch</th>
                <th className="pb-3 text-center">Biến động</th>
                <th className="pb-3 text-right">Số dư sau</th>
                <th className="pb-3 text-right pr-1">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((tx) => {
                const meta = getLedgerOperationMeta(tx.operationType, tx.direction);
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* Operation details */}
                    <td className="py-3.5 pl-1">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            meta.isCredit
                              ? 'bg-emerald-50 text-emerald-600 border-emerald-200/60'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {tx.operationType === 'TOPUP_CREDIT' && (
                            <PlusCircle className="h-4 w-4" />
                          )}
                          {tx.operationType === 'WALLET_PAYMENT' && (
                            <ShoppingBag className="h-4 w-4" />
                          )}
                          {tx.operationType === 'WALLET_REFUND' && (
                            <RotateCcw className="h-4 w-4" />
                          )}
                        </div>
                        <div>
                          <span className="font-semibold text-slate-900 block text-xs">
                            {meta.label}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {tx.sourceType}: {tx.sourceId ? tx.sourceId.slice(0, 8) : '------'}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Amount */}
                    <td className="py-3.5 text-center font-bold tabular-nums">
                      <span
                        className={meta.isCredit ? 'text-emerald-600' : 'text-slate-900'}
                      >
                        {meta.isCredit ? '+' : '-'}
                        {formatVnd(tx.amountVnd)}
                      </span>
                    </td>

                    {/* Balance after */}
                    <td className="py-3.5 text-right font-semibold text-slate-700 tabular-nums">
                      {formatVnd(tx.balanceAfterVnd)}
                    </td>

                    {/* Timestamp */}
                    <td className="py-3.5 text-right pr-1 text-slate-400 tabular-nums text-[11px]">
                      {formatDateTime(tx.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Load More */}
      {nextCursor && onLoadMore && (
        <div className="pt-3 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isLoading}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition disabled:opacity-50"
          >
            <span>Tải thêm giao dịch cũ hơn</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
