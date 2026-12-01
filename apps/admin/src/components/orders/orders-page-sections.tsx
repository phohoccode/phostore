'use client';

import React from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert, ShoppingCart } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox';

export function OrdersDeepLinkNoticeBanner({
  notice,
  onDismiss,
}: {
  notice: string;
  onDismiss: () => void;
}) {
  return (
    <div className="p-3.5 rounded-none border border-amber-200 bg-amber-50 flex items-center justify-between gap-3 text-xs text-amber-900">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
        <span>{notice}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="control-text text-xs font-semibold text-amber-800 hover:underline shrink-0 justify-center"
      >
        Đóng thông báo
      </button>
    </div>
  );
}

export function OrdersPageTabs({
  activeTab,
  isLoading,
  totalCount,
  resolutionTotalCount,
  onTabChange,
}: {
  activeTab: 'orders' | 'resolutions';
  isLoading: boolean;
  totalCount: number;
  resolutionTotalCount: number;
  onTabChange: (tab: 'orders' | 'resolutions') => void;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
      <button
        type="button"
        onClick={() => onTabChange('orders')}
        className={`control-compact inline-flex items-center gap-2 px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
          activeTab === 'orders'
            ? 'bg-brand-500 text-white'
            : 'text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <ShoppingCart className="w-4 h-4 shrink-0" />
        <span>Tất cả đơn hàng</span>
        {!isLoading && (
          <span
            className={`inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-none text-[10px] font-bold leading-none whitespace-nowrap shrink-0 tabular-nums ${
              activeTab === 'orders'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {totalCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => onTabChange('resolutions')}
        className={`control-compact inline-flex items-center gap-2 px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
          activeTab === 'resolutions'
            ? 'bg-brand-500 text-white'
            : 'text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <ShieldAlert className="w-4 h-4 shrink-0" />
        <span>Đơn cần xử lý & Hoàn tiền</span>
        {resolutionTotalCount > 0 && (
          <span
            className={`inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-none text-[10px] font-bold leading-none whitespace-nowrap shrink-0 tabular-nums ${
              activeTab === 'resolutions'
                ? 'bg-white/20 text-white'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
            }`}
          >
            {resolutionTotalCount}
          </span>
        )}
      </button>
    </div>
  );
}

export function OrdersResolutionsToolbar({
  selectedResolutionStatus,
  isOverdueOnly,
  isResolutionLoading,
  isResolutionRefreshing,
  resolutionTotalCount,
  onStatusChange,
  onOverdueChange,
  onRefresh,
}: {
  selectedResolutionStatus: string;
  isOverdueOnly: boolean;
  isResolutionLoading: boolean;
  isResolutionRefreshing: boolean;
  resolutionTotalCount: number;
  onStatusChange: (status: string) => void;
  onOverdueChange: (checked: boolean) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 flex-1">
        <div className="flex items-center gap-1.5">
          <select
            value={selectedResolutionStatus}
            onChange={(e) => onStatusChange(e.target.value)}
            className="form-field bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 text-xs text-slate-700 dark:text-slate-200 font-medium transition-colors cursor-pointer"
          >
            <option value="ALL">Tất cả trạng thái xử lý</option>
            <option value="NEEDS_REVIEW">Cần xem xét xử lý</option>
            <option value="RECONCILING">Đang đối soát nguồn</option>
            <option value="REFUND_REQUESTED">Yêu cầu hoàn tiền</option>
            <option value="REFUND_REVIEW">Đang xác minh hoàn tiền</option>
            <option value="REFUND_PENDING_CONFIRMATION">Đang chờ xác nhận hoàn</option>
            <option value="REFUNDED">Đã hoàn tiền</option>
            <option value="RESOLVED_DELIVERED">Đã giải quyết giao hàng</option>
          </select>
        </div>

        <label
          className={`control inline-flex items-center gap-2 cursor-pointer select-none px-3 border text-xs transition-colors ${
            isOverdueOnly
              ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          <Checkbox
            checked={isOverdueOnly}
            onChange={(e) => onOverdueChange(e.target.checked)}
          />
          <span className="font-semibold text-rose-700 dark:text-rose-400">
            Chỉ đơn quá hạn 24h
          </span>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
          {isResolutionLoading ? (
            <span className="inline-block w-14 h-3.5 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-none align-middle" />
          ) : (
            <>
              Tổng:{' '}
              <strong className="text-slate-800 dark:text-slate-200 tabular-nums">
                {resolutionTotalCount}
              </strong>{' '}
              đơn
            </>
          )}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isResolutionRefreshing}
          className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isResolutionRefreshing ? 'animate-spin' : ''}`}
          />
          <span>Làm mới</span>
        </button>
      </div>
    </div>
  );
}
