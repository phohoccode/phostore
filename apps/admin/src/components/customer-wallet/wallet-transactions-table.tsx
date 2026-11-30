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

const SOURCE_TYPE_LABELS: Record<string, string> = {
  WALLET_TOPUP: 'Mã nạp tiền',
  ORDER: 'Mã đơn hàng',
  WALLET_REFUND: 'Mã hoàn tiền',
  ADMIN_ADJUSTMENT: 'Mã điều chỉnh',
};

function formatTransactionSource(sourceType: string, sourceId: string | null | undefined): string {
  const label = SOURCE_TYPE_LABELS[sourceType] || 'Mã giao dịch';
  return `${label}: ${sourceId ? sourceId.slice(0, 8) : '------'}`;
}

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
      <div className="space-y-4 font-sans animate-pulse" aria-busy="true" aria-label="Đang tải lịch sử giao dịch">
        <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-3">
          <div className="h-5 w-44 rounded-none bg-slate-200 dark:bg-slate-700" />
          <div className="h-4 w-16 rounded-none bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="space-y-3 pt-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 w-full rounded-none bg-slate-100 dark:bg-slate-800/60" />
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

  const renderOperationIcon = (operationType: string, isCredit: boolean) => {
    const iconClass = `h-9 w-9 shrink-0 flex items-center justify-center rounded-none border ${
      isCredit
        ? 'bg-emerald-50 text-emerald-600 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800/60'
        : 'bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
    }`;

    return (
      <div className={iconClass}>
        {operationType === 'TOPUP_CREDIT' && <PlusCircle className="h-4 w-4" />}
        {operationType === 'WALLET_PAYMENT' && <ShoppingBag className="h-4 w-4" />}
        {operationType === 'WALLET_REFUND' && <RotateCcw className="h-4 w-4" />}
        {operationType !== 'TOPUP_CREDIT' &&
          operationType !== 'WALLET_PAYMENT' &&
          operationType !== 'WALLET_REFUND' && <History className="h-4 w-4" />}
      </div>
    );
  };

  return (
    <div className="space-y-4 font-sans">
      {/* Flat Section Header matching Customer Orders */}
      <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-brand-600 dark:text-brand-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Lịch sử giao dịch
            {transactions.length > 0 && (
              <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">
                ({transactions.length} giao dịch gần nhất)
              </span>
            )}
          </h3>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="control-compact inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 px-2"
          title="Làm mới danh sách giao dịch"
        >
          <RotateCcw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Flat Alert Banner with Left Border Accent */}
      {error && (
        <div className="my-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-none border-l-2 border-rose-500 bg-rose-50/60 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="control inline-flex items-center gap-1.5 bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 transition shrink-0"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Thử lại</span>
          </button>
        </div>
      )}

      {/* Empty State in Open Flat Style */}
      {transactions.length === 0 && !error && !isLoading ? (
        <div className="py-16 text-center">
          <History className="mx-auto h-12 w-12 text-slate-300 dark:text-slate-600" strokeWidth={1.5} />
          <h4 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">Chưa có giao dịch nào</h4>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
            Mọi biến động số dư khi bạn nạp tiền qua VietQR hoặc thanh toán đơn hàng sẽ được ghi nhận chi tiết tại đây.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table View (>=640px): 4 Columns */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <th className="py-3 pl-1">Giao dịch</th>
                  <th className="py-3 text-center">Biến động</th>
                  <th className="py-3 text-right">Số dư sau</th>
                  <th className="py-3 text-right pr-1">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((tx) => {
                  const meta = getLedgerOperationMeta(tx.operationType, tx.direction);
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                      {/* Operation details */}
                      <td className="py-3.5 pl-1">
                        <div className="flex items-start gap-3">
                          {renderOperationIcon(tx.operationType, meta.isCredit)}
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 dark:text-slate-100 block text-xs truncate">
                              {meta.label}
                            </span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono block truncate">
                              {formatTransactionSource(tx.sourceType, tx.sourceId)}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Amount */}
                      <td className="py-3.5 text-center font-bold text-xs sm:text-sm tabular-nums whitespace-nowrap">
                        <span
                          className={
                            meta.isCredit
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }
                        >
                          {meta.isCredit ? '+' : '-'}
                          {formatVnd(tx.amountVnd)}
                        </span>
                      </td>

                      {/* Balance after */}
                      <td className="py-3.5 text-right font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatVnd(tx.balanceAfterVnd)}
                      </td>

                      {/* Timestamp */}
                      <td className="py-3.5 text-right pr-1 text-slate-400 dark:text-slate-500 tabular-nums text-[11px] whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive List View (<640px): Modern Flat UI */}
          <div className="block sm:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.map((tx) => {
              const meta = getLedgerOperationMeta(tx.operationType, tx.direction);
              return (
                <div
                  key={tx.id}
                  className="py-3 px-1 flex items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                >
                  {/* Left: Operation Icon */}
                  {renderOperationIcon(tx.operationType, meta.isCredit)}

                  {/* Middle: Name + Reference Code + Timestamp */}
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs block truncate leading-snug">
                      {meta.label}
                    </span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono block truncate leading-tight">
                      {formatTransactionSource(tx.sourceType, tx.sourceId)}
                    </span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums block truncate leading-tight">
                      {formatDateTime(tx.createdAt)}
                    </span>
                  </div>

                  {/* Right: Amount change + Balance after */}
                  <div className="shrink-0 text-right space-y-0.5">
                    <div
                      className={`text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap ${
                        meta.isCredit
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {meta.isCredit ? '+' : '-'}
                      {formatVnd(tx.amountVnd)}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium tabular-nums whitespace-nowrap">
                      <span className="text-slate-400 dark:text-slate-500 font-normal mr-0.5">Dư:</span>
                      {formatVnd(tx.balanceAfterVnd)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Pagination Load More */}
      {nextCursor && onLoadMore && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={isLoading}
            className="control inline-flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
          >
            <span>Tải thêm giao dịch cũ hơn</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
