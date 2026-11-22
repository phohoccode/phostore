'use client';

import React from 'react';
import {
  History,
  RotateCcw,
  ShoppingBag,
  PlusCircle,
  ChevronRight,
  AlertCircle,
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
      <div className="space-y-4 font-sans animate-pulse">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div className="h-5 w-44 rounded bg-slate-200" />
          <div className="h-4 w-16 rounded bg-slate-100" />
        </div>
        <div className="space-y-3 pt-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 w-full rounded-xl bg-slate-100" />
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
    <div className="space-y-4 font-sans">
      {/* Flat Section Header matching Customer Orders */}
      <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-brand-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Lịch sử giao dịch
            {transactions.length > 0 && (
              <span className="ml-1 text-xs font-normal text-slate-500">
                ({transactions.length} giao dịch gần nhất)
              </span>
            )}
          </h3>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-50 transition"
          title="Làm mới danh sách giao dịch"
        >
          <RotateCcw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Flat Alert Banner with Left Border Accent */}
      {error && (
        <div className="my-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border-l-2 border-rose-500 bg-rose-50/60 p-4 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-rose-700 transition active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      {/* Empty State in Open Flat Style */}
      {transactions.length === 0 && !error && !isLoading ? (
        <div className="py-16 text-center">
          <History className="mx-auto h-12 w-12 text-slate-300" strokeWidth={1.5} />
          <h4 className="mt-3 text-sm font-bold text-slate-800">Chưa có giao dịch nào</h4>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            Mọi biến động số dư khi bạn nạp tiền qua VietQR hoặc thanh toán đơn hàng sẽ được ghi nhận chi tiết tại đây.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pl-1">Giao dịch</th>
                <th className="py-3 text-center">Biến động</th>
                <th className="py-3 text-right">Số dư sau</th>
                <th className="py-3 text-right pr-1">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((tx) => {
                const meta = getLedgerOperationMeta(tx.operationType, tx.direction);
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* Operation details */}
                    <td className="py-3.5 pl-1">
                      <div className="flex items-center gap-3">
                        <div
                          className={`h-9 w-9 sm:flex hidden shrink-0 items-center justify-center rounded-xl border ${
                            meta.isCredit
                              ? 'bg-emerald-50 text-emerald-600 border-emerald-200/80'
                              : 'bg-slate-100 text-slate-600 border-slate-200/80'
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
                    <td className="py-3.5 text-center font-bold text-xs sm:text-sm tabular-nums">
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
        <div className="pt-4 border-t border-slate-100 text-center">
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
