'use client';

import React, { useState, useMemo } from 'react';
import {
  RefreshCw,
  Search,
  Filter,
  Copy,
  Check,
  PlusCircle,
  Clock,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { StatusBadge } from '@/components/Badge';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { formatCurrencyVnd } from '@/lib/formatters';
import { domainReasonLabel } from '@/lib/admin-display';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import type { AdminWalletTopupItem } from './customer-wallet-admin.types';

interface CustomerWalletTopupsTabProps {
  topups: AdminWalletTopupItem[];
  isLoading: boolean;
  error: string | null;
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  onRefresh: () => void;
}

export function CustomerWalletTopupsTab({
  topups,
  isLoading,
  error,
  statusFilter,
  onStatusFilterChange,
  onRefresh,
}: CustomerWalletTopupsTabProps) {
  const copy = useAdminClipboard();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const handleCopy = async (value: string, id: string) => {
    const success = await copy(value);
    if (success) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    }
  };

  const filteredTopups = useMemo(() => {
    if (!searchQuery.trim()) return topups;
    const q = searchQuery.trim().toLowerCase();
    return topups.filter(
      (item) =>
        String(item.payosOrderCode).includes(q) ||
        item.customerId.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q),
    );
  }, [topups, searchQuery]);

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

  const renderStatusBadge = (status: string, reason?: string | null) => {
    switch (status) {
      case 'PAID_CREDITED':
        return <StatusBadge tone="success">Đã nạp thành công</StatusBadge>;
      case 'PENDING':
      case 'CREATED':
        return <StatusBadge tone="warning">Chờ thanh toán</StatusBadge>;
      case 'RECONCILIATION_REQUIRED':
        return (
          <div className="flex flex-col items-center gap-1">
            <StatusBadge tone="danger">Cần đối soát</StatusBadge>
            {reason && (
              <span className="text-[10px] text-rose-600 dark:text-rose-400">
                {domainReasonLabel(reason)}
              </span>
            )}
          </div>
        );
      case 'EXPIRED':
        return <StatusBadge tone="neutral">Đã hết hạn</StatusBadge>;
      case 'FAILED':
        return <StatusBadge tone="danger">Thất bại</StatusBadge>;
      default:
        return <StatusBadge tone="neutral">Đang cập nhật</StatusBadge>;
    }
  };

  return (
    <div className="space-y-4">
      {/* Section Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Yêu cầu nạp tiền
          </h2>
          {!isLoading && (
            <span className="inline-flex items-center h-6 rounded-none bg-slate-100 dark:bg-slate-800 px-2.5 text-xs font-semibold leading-none text-slate-600 dark:text-slate-300 tabular-nums">
              {filteredTopups.length}
              {filteredTopups.length !== topups.length ? ` / ${topups.length}` : ''} ghi nhận
            </span>
          )}
        </div>

        {/* Filters and Actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Status Filter */}
          <div className="relative min-w-[170px]">
            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              aria-label="Lọc theo trạng thái yêu cầu nạp"
              className="form-field w-full appearance-none border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 pr-8 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="PAID_CREDITED">Đã nạp thành công</option>
              <option value="PENDING">Chờ thanh toán</option>
              <option value="RECONCILIATION_REQUIRED">Cần đối soát</option>
              <option value="EXPIRED">Đã hết hạn</option>
              <option value="FAILED">Thất bại</option>
            </select>
            <Filter className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>

          {/* Search Input */}
          <div className="relative min-w-[210px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã đơn hoặc khách hàng..."
              className="form-field w-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 pl-8 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400"
            />
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>

          {/* Refresh Action */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            aria-label="Làm mới danh sách nạp tiền"
            className="control inline-flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-brand-600' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Error state */}
      {error && (
        <ErrorState
          title="Không thể tải danh sách nạp tiền"
          message={error}
          onRetry={onRefresh}
        />
      )}

      {/* Loading Skeleton */}
      {isLoading && topups.length === 0 && !error && (
        <div className="rounded-none border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 animate-pulse">
          <div className="h-11 bg-slate-50 dark:bg-slate-800/50" />
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between p-4 gap-3 sm:gap-4">
              <div className="h-4 w-full sm:w-28 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-full sm:w-24 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="hidden sm:block h-4 w-20 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="hidden sm:block h-4 w-20 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="skeleton-badge w-24 bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-24 sm:w-28 justify-self-end sm:justify-self-auto rounded-none bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && filteredTopups.length === 0 && !error && (
        <EmptyState
          title="Không tìm thấy yêu cầu nạp tiền nào"
          description={
            searchQuery || statusFilter !== 'ALL'
              ? 'Không có yêu cầu nạp tiền nào khớp với điều kiện lọc hiện tại. Hãy thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.'
              : 'Hiện chưa có yêu cầu nạp tiền ví nào được ghi nhận trên hệ thống.'
          }
          icon={PlusCircle}
        />
      )}

      {/* Data Table */}
      {!error && filteredTopups.length > 0 && (
        <div className="rounded-none border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3.5 px-4">Mã đơn payOS</th>
                  <th className="py-3.5 px-4">Khách hàng ID</th>
                  <th className="py-3.5 px-4 text-right">Số tiền nạp</th>
                  <th className="py-3.5 px-4 text-right">Số dư ví sau nạp</th>
                  <th className="py-3.5 px-4 text-center">Trạng thái</th>
                  <th className="py-3.5 px-4 text-right">Ngày tạo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTopups.map((item) => {
                  const isOrderCopied = copiedId === `order-${item.id}`;
                  const isCustomerCopied = copiedId === `cust-${item.id}`;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Mã đơn payOS */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-xs">
                            #{item.payosOrderCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(String(item.payosOrderCode), `order-${item.id}`)}
                            title="Sao chép mã đơn payOS"
                            className="control-icon-compact text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition justify-center"
                          >
                            {isOrderCopied ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Khách hàng ID */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                            {item.customerId.slice(0, 8)}...
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(item.customerId, `cust-${item.id}`)}
                            title="Sao chép toàn bộ Customer UUID"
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

                      {/* Số tiền nạp */}
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900 dark:text-slate-100 tabular-nums text-xs sm:text-sm">
                        {formatCurrencyVnd(item.amountVnd)}
                      </td>

                      {/* Số dư ví sau nạp */}
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatCurrencyVnd(item.walletBalanceVnd)}
                      </td>

                      {/* Trạng thái */}
                      <td className="py-3.5 px-4 text-center">
                        {renderStatusBadge(item.status, item.reconciliationReason)}
                      </td>

                      {/* Ngày tạo */}
                      <td className="py-3.5 px-4 text-right text-slate-400 tabular-nums text-[11px]">
                        {formatDateTime(item.createdAt)}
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
