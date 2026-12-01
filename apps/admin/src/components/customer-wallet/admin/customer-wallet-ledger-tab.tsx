'use client';

import React, { useState, useMemo } from 'react';
import {
  RefreshCw,
  Search,
  Filter,
  Copy,
  Check,
  History,
  ArrowRight,
  PlusCircle,
  ShoppingBag,
  RotateCcw,
} from 'lucide-react';
import { StatusBadge } from '@/components/Badge';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { formatCurrencyVnd } from '@/lib/formatters';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import type { AdminWalletLedgerItem } from './customer-wallet-admin.types';

interface CustomerWalletLedgerTabProps {
  ledgerItems: AdminWalletLedgerItem[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function CustomerWalletLedgerTab({
  ledgerItems,
  isLoading,
  error,
  onRefresh,
}: CustomerWalletLedgerTabProps) {
  const copy = useAdminClipboard();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [operationFilter, setOperationFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const handleCopy = async (value: string, id: string) => {
    const success = await copy(value);
    if (success) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    }
  };

  const filteredItems = useMemo(() => {
    return ledgerItems.filter((item) => {
      if (operationFilter !== 'ALL' && item.operationType !== operationFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          item.id.toLowerCase().includes(q) ||
          item.customerId.toLowerCase().includes(q) ||
          item.sourceId.toLowerCase().includes(q) ||
          item.sourceType.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [ledgerItems, operationFilter, searchQuery]);

  const formatDateTime = (dateStr: string) => {
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(new Date(dateStr));
    } catch {
      return dateStr;
    }
  };

  const renderOperationBadge = (opType: string, isCredit: boolean) => {
    switch (opType) {
      case 'TOPUP_CREDIT':
        return (
          <StatusBadge tone="success" icon={<PlusCircle className="h-3 w-3" />}>
            Nạp tiền vào ví
          </StatusBadge>
        );
      case 'WALLET_PAYMENT':
        return (
          <StatusBadge tone="neutral" icon={<ShoppingBag className="h-3 w-3" />}>
            Thanh toán đơn hàng
          </StatusBadge>
        );
      case 'WALLET_REFUND':
        return (
          <StatusBadge tone="warning" icon={<RotateCcw className="h-3 w-3" />}>
            Hoàn tiền đơn hàng
          </StatusBadge>
        );
      default:
        return <StatusBadge tone={isCredit ? 'success' : 'neutral'}>{opType}</StatusBadge>;
    }
  };

  return (
    <div className="space-y-4">
      {/* Section Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Lịch sử giao dịch ví
            </h2>
            {!isLoading && (
              <span className="inline-flex items-center h-6 rounded-none bg-slate-100 dark:bg-slate-800 px-2.5 text-xs font-semibold leading-none text-slate-600 dark:text-slate-300 tabular-nums">
                {filteredItems.length}
                {filteredItems.length !== ledgerItems.length ? ` / ${ledgerItems.length}` : ''} giao
                dịch
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Theo dõi chi tiết mọi biến động số dư, đảm bảo tính minh bạch và toàn vẹn dữ liệu giao
            dịch.
          </p>
        </div>

        {/* Filters and Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Operation Filter */}
          <div className="relative min-w-[180px]">
            <select
              value={operationFilter}
              onChange={(e) => setOperationFilter(e.target.value)}
              aria-label="Lọc theo loại hành động ví"
              className="form-field w-full appearance-none border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 pr-8 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Tất cả hành động</option>
              <option value="TOPUP_CREDIT">Nạp tiền vào ví</option>
              <option value="WALLET_PAYMENT">Thanh toán đơn hàng</option>
              <option value="WALLET_REFUND">Hoàn tiền đơn hàng</option>
            </select>
            <Filter className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>

          {/* Search Input */}
          <div className="relative min-w-[210px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo ID, nguồn..."
              className="form-field w-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 pl-8 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400"
            />
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>

          {/* Refresh Action */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Làm mới danh sách giao dịch"
            className="control inline-flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-brand-600' : ''}`}
            />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <ErrorState title="Không thể tải lịch sử giao dịch" message={error} onRetry={onRefresh} />
      )}

      {/* Loading Skeleton */}
      {isLoading && ledgerItems.length === 0 && !error && (
        <div className="rounded-none border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 animate-pulse">
          <div className="h-11 bg-slate-50 dark:bg-slate-800/50" />
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between p-4 gap-3 sm:gap-4">
              <div className="h-4 w-full sm:w-32 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-full sm:w-24 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="skeleton-badge w-24 sm:w-28 bg-slate-200 dark:bg-slate-800" />
              <div className="hidden sm:block h-4 w-20 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="hidden md:block h-4 w-32 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-24 sm:w-28 justify-self-end sm:justify-self-auto rounded-none bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && filteredItems.length === 0 && !error && (
        <EmptyState
          title="Không tìm thấy giao dịch nào"
          description={
            searchQuery || operationFilter !== 'ALL'
              ? 'Không có giao dịch ví nào khớp với bộ lọc hiện tại.'
              : 'Chưa có lịch sử biến động số dư nào trong ví khách hàng.'
          }
          icon={History}
        />
      )}

      {/* Data Table */}
      {!error && filteredItems.length > 0 && (
        <div className="rounded-none border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3.5 px-4">Giao dịch / Nguồn</th>
                  <th className="py-3.5 px-4">Khách hàng ID</th>
                  <th className="py-3.5 px-4 text-center">Hành động</th>
                  <th className="py-3.5 px-4 text-right">Biến động</th>
                  <th className="py-3.5 px-4 text-right">Trước → Sau</th>
                  <th className="py-3.5 px-4 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.map((entry) => {
                  const isCredit = entry.direction === 'CREDIT';
                  const isSourceCopied = copiedId === `src-${entry.id}`;
                  const isCustomerCopied = copiedId === `cust-${entry.id}`;
                  const sourceLabel =
                    entry.sourceType === 'wallet_topups' || entry.sourceType === 'WALLET_TOPUP'
                      ? 'Nạp tiền ví'
                      : entry.sourceType === 'orders' || entry.sourceType === 'ORDER'
                        ? 'Đơn hàng'
                        : entry.sourceType === 'wallet_refunds' || entry.sourceType === 'WALLET_REFUND'
                          ? 'Hoàn tiền ví'
                          : 'Giao dịch ví';

                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Nguồn / Source */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <div>
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                              {sourceLabel}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {entry.sourceId ? `${entry.sourceId.slice(0, 8)}...` : '------'}
                            </span>
                          </div>
                          {entry.sourceId && (
                            <button
                              type="button"
                              onClick={() => handleCopy(entry.sourceId, `src-${entry.id}`)}
                              title="Sao chép mã nguồn giao dịch"
                              className="control-icon-compact text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition justify-center"
                            >
                              {isSourceCopied ? (
                                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Khách hàng ID */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                            {entry.customerId.slice(0, 8)}...
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(entry.customerId, `cust-${entry.id}`)}
                            title="Sao chép mã khách hàng"
                            className="control-icon-compact text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition justify-center"
                          >
                            {isCustomerCopied ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Nghiệp vụ */}
                      <td className="py-3.5 px-4 text-center">
                        {renderOperationBadge(entry.operationType, isCredit)}
                      </td>

                      {/* Biến động */}
                      <td className="py-3.5 px-4 text-right font-bold tabular-nums text-xs sm:text-sm">
                        <span
                          className={
                            isCredit
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }
                        >
                          {isCredit ? '+' : '-'}
                          {formatCurrencyVnd(entry.amountVnd)}
                        </span>
                      </td>

                      {/* Trước -> Sau */}
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{formatCurrencyVnd(entry.balanceBeforeVnd)}</span>
                        <span className="mx-1.5 text-slate-300 dark:text-slate-600">→</span>
                        <strong className="text-slate-900 dark:text-slate-100 font-bold">
                          {formatCurrencyVnd(entry.balanceAfterVnd)}
                        </strong>
                      </td>

                      {/* Thời gian */}
                      <td className="py-3.5 px-4 text-right text-slate-400 tabular-nums text-[11px]">
                        {formatDateTime(entry.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
