'use client';

import React from 'react';
import { Wallet, AlertTriangle, Info, Clock, AlertCircle, ExternalLink } from 'lucide-react';
import { AdminWalletInfo, BalanceFreshness } from '@/types/dashboard-view';
import { formatCurrencyVnd, formatDateTimeVi, BALANCE_FRESHNESS_META } from '@/lib/formatters';
import { ActionBadge, StatusBadge, inferBadgeToneFromClasses } from './Badge';

interface WalletBalanceCardProps {
  wallet: AdminWalletInfo;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  className?: string;
}

export function WalletBalanceCard({
  wallet,
  className = '',
}: WalletBalanceCardProps) {
  // Freshness state with bulletproof fallback
  const freshness: BalanceFreshness =
    wallet.balanceFreshness && wallet.balanceFreshness in BALANCE_FRESHNESS_META
      ? wallet.balanceFreshness
      : 'unknown';
  const meta =
    BALANCE_FRESHNESS_META[freshness] ||
    BALANCE_FRESHNESS_META.unknown || {
      label: 'Chưa xác minh',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400',
      description: 'Chưa có thông tin cập nhật số dư đối tác',
    };

  const displayBalance =
    wallet.supplierBalanceVnd !== null
      ? wallet.supplierBalanceVnd
      : (wallet.lastKnownGoodBalanceVnd ?? null);

  const isLow = displayBalance !== null && displayBalance < wallet.lowBalanceThresholdVnd;

  return (
    <div
      className={`rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 bg-white dark:bg-slate-900 shadow-xs space-y-5 transition-all ${className}`}
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center border bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 border-brand-100/70 dark:border-brand-900/60 shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Số dư Ví Đối tác SumiStore</h3>
              {/* Freshness Status Badge */}
              <StatusBadge
                tone={inferBadgeToneFromClasses(meta.badgeClass)}
                dot
                title={meta.description}
              >
                {meta.label}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Kiểm tra (UTC+7):</span>
              <span className="font-medium text-slate-600 dark:text-slate-400 tabular-nums">
                {formatDateTimeVi(wallet.supplierBalanceCheckedAt)}
              </span>
            </p>
          </div>
        </div>

        {/* Portal shortcut - replaces redundant duplicate refresh button */}
        <div className="flex items-center gap-2">
          <a
            href="https://sumistore.me"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors shadow-2xs"
          >
            <span>Nạp thêm số dư</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
          </a>
        </div>
      </div>

      {/* Error note if in error mode */}
      {(freshness === 'error' || wallet.errorNote) && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-300 space-y-1"
        >
          <div className="font-semibold flex items-center gap-1.5 text-rose-900 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>Lỗi kiểm tra ví</span>
          </div>
          <p className="text-rose-700 dark:text-rose-400 text-[11px] leading-relaxed">
            {wallet.errorNote || 'Không nhận được phản hồi. Đang hiển thị số dư gần nhất.'}
          </p>
        </div>
      )}

      {/* Main Balance Display - Clean 2-column hero without chunky grey boxes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-1">
        <div className="sm:col-span-2 space-y-1.5">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            {freshness === 'error' || freshness === 'stale'
              ? 'Số dư lần kiểm tra cuối'
              : 'Số dư khả dụng hiện tại'}
          </span>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span
              className={`text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums ${
                isLow ? 'text-amber-900 dark:text-amber-300' : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {displayBalance !== null ? formatCurrencyVnd(displayBalance) : 'Chưa xác minh'}
            </span>
            {isLow && (
              <ActionBadge
                tone="warning"
                icon={<AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />}
              >
                Sắp hết tiền
              </ActionBadge>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Dùng để tự động thanh toán đơn mua sỉ khi khách đặt mua tài khoản số trên Bot.
          </p>
        </div>

        <div className="sm:border-l sm:border-slate-100 dark:sm:border-slate-800 sm:pl-6 space-y-1.5 flex flex-col justify-center">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Ngưỡng cảnh báo an toàn
          </span>
          <div className="text-lg sm:text-xl font-bold text-slate-700 dark:text-slate-300 tabular-nums">
            {formatCurrencyVnd(wallet.lowBalanceThresholdVnd)}
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Hệ thống cảnh báo khi số dư ví xuống dưới mức này.
          </p>
        </div>
      </div>

      {/* Low-Balance Alert Banner (Clean, calm) */}
      {isLow && (
        <div className="rounded-xl p-3 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-semibold text-amber-950 dark:text-amber-200">Số dư ví thấp</span>
            <p className="text-amber-800 dark:text-amber-300 text-[11px] leading-relaxed">
              Số dư ({formatCurrencyVnd(displayBalance)}) dưới ngưỡng {formatCurrencyVnd(wallet.lowBalanceThresholdVnd)}. Có thể không mua được đơn mới. Nạp thêm tại SumiStore.
            </p>
          </div>
        </div>
      )}

      {/* Subtle business disclaimer (Replaces loud blue banner) */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Info className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal">
          Ví SumiStore là số dư nạp trước để mua hàng. Tiền khách thanh toán qua payOS không tự động chuyển vào ví này.
        </p>
      </div>
    </div>
  );
}
