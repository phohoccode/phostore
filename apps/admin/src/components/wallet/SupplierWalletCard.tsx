'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Wallet,
  RotateCcw,
  Clock,
  AlertCircle,
  ShieldAlert,
  Timer,
} from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { CssCountUp } from '@/components/CssCountUp';
import type { SupplierWalletViewModel } from '@/lib/supplier-wallet';

export interface SupplierWalletCardProps {
  viewModel: SupplierWalletViewModel;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  className?: string;
}

export function SupplierWalletCard({
  viewModel,
  isRefreshing = false,
  onRefresh,
  className = '',
}: SupplierWalletCardProps) {
  const [cooldownRemaining, setCooldownRemaining] = useState<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (!viewModel.refreshAvailableAt) {
      setCooldownRemaining(0);
      return;
    }

    const targetTime = Date.parse(viewModel.refreshAvailableAt);
    if (!Number.isFinite(targetTime)) {
      setCooldownRemaining(0);
      return;
    }

    const updateCooldown = () => {
      const remainingMs = targetTime - Date.now();
      const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
      setCooldownRemaining(remainingSec);
      if (remainingSec <= 0 && timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };

    updateCooldown();
    if (targetTime > Date.now()) {
      timerRef.current = setInterval(updateCooldown, 1000);
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [viewModel.refreshAvailableAt]);

  const canRefresh =
    viewModel.configured &&
    !isRefreshing &&
    cooldownRemaining <= 0 &&
    typeof onRefresh === 'function';

  const titleId = `wallet-card-title-${viewModel.supplierId}`;

  // Keep the full warning readable at narrow card widths.
  const alertLine = (() => {
    if (viewModel.isAuthError) {
      return {
        icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />,
        text: 'Không thể xác thực kết nối nguồn.',
        tone: 'danger',
      };
    }
    if (viewModel.isRateLimited) {
      return {
        icon: <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />,
        text: 'Nguồn đang giới hạn truy cập.',
        tone: 'warning',
      };
    }
    if (viewModel.errorMessage) {
      return {
        icon: <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />,
        text: viewModel.errorMessage,
        tone: 'warning',
      };
    }
    if (viewModel.isStale) {
      return {
        icon: <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />,
        text: 'Số dư đang chờ cập nhật.',
        tone: 'neutral',
      };
    }
    return null;
  })();

  return (
    <section
      role="region"
      aria-labelledby={titleId}
      aria-busy={isRefreshing}
      className={`min-w-0 rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-5 shadow-none flex flex-col justify-between space-y-4 h-full transition-all ${className}`}
    >
      {/* 1. COMPACT HEADER */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-none bg-slate-100 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-400 shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <h3 id={titleId} className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {viewModel.supplierName}
          </h3>
        </div>

        <StatusBadge
          tone={viewModel.statusTone}
          title={viewModel.statusDescription || viewModel.statusLabel}
        >
          {viewModel.statusLabel}
        </StatusBadge>
      </div>

      {/* 2. PRIMARY BALANCE FOCUS */}
      <div className="space-y-1">
        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
          {viewModel.primaryAmountLabel}
        </span>
        <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight tabular-nums break-words">
          {viewModel.primaryAmountFormatted !== null ? (
            <CssCountUp value={viewModel.primaryAmountFormatted} />
          ) : (
            <span className="text-slate-400 dark:text-slate-500 text-xl sm:text-2xl font-medium">Chưa có dữ liệu</span>
          )}
        </div>

        {/* Preserve alignment while allowing the full warning to wrap. */}
        <div className="min-h-[20px] min-w-0 flex items-center" aria-live="polite">
          {alertLine && (
            <p
              className={`min-w-0 text-xs flex items-start gap-1.5 ${
                alertLine.tone === 'danger'
                  ? 'text-rose-700 dark:text-rose-400 font-medium'
                  : alertLine.tone === 'warning'
                    ? 'text-amber-700 dark:text-amber-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {alertLine.icon}
              <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{alertLine.text}</span>
            </p>
          )}
        </div>
      </div>

      {/* 4. LIGHT DIVIDER & COMPACT FOOTER */}
      <div className="border-t border-slate-100 dark:border-slate-800 pt-3 mt-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="text-slate-400 dark:text-slate-500 flex flex-wrap items-center gap-1">
          <span>Cập nhật:</span>
          <span className="font-medium text-slate-600 dark:text-slate-400 tabular-nums">
            {viewModel.fetchedAtFormatted || 'Chưa có dữ liệu'}
          </span>

        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={!canRefresh}
          aria-label={`Kiểm tra số dư ${viewModel.supplierName}`}
          className="control-compact inline-flex items-center justify-center gap-1.5 px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed self-end sm:self-auto shrink-0"
        >
          {isRefreshing ? (
            <>
              <RotateCcw className="w-3.5 h-3.5 animate-spin text-brand-600 dark:text-brand-400" />
              <span>Đang kiểm tra...</span>
            </>
          ) : cooldownRemaining > 0 ? (
            <>
              <Timer className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
              <span>Chờ {cooldownRemaining}s</span>
            </>
          ) : (
            <>
              <RotateCcw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Kiểm tra số dư</span>
            </>
          )}
        </button>
      </div>

      {/* Accessibility live region */}
      <div aria-live="polite" className="sr-only">
        {isRefreshing
          ? `Đang kiểm tra số dư ${viewModel.supplierName}`
          : viewModel.primaryAmountFormatted
            ? `Số dư ${viewModel.supplierName} là ${viewModel.primaryAmountFormatted}`
            : `${viewModel.supplierName} chưa có dữ liệu`}
      </div>
    </section>
  );
}

export function SupplierWalletCardSkeleton() {
  return (
    <div className="rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-5 shadow-none space-y-4 h-full flex flex-col justify-between animate-pulse">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-none bg-slate-200 dark:bg-slate-800 shrink-0" />
          <div className="h-4 w-24 bg-slate-200 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="h-5 w-20 bg-slate-200 dark:bg-slate-800 rounded-none" />
      </div>

      <div className="space-y-1.5 py-1">
        <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded-none" />
        <div className="h-8 w-44 bg-slate-200 dark:bg-slate-800 rounded-none" />
      </div>

      <div className="h-4 w-48 bg-slate-100 dark:bg-slate-800/60 rounded-none" />

      <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center justify-between">
        <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800/60 rounded-none" />
        <div className="h-8 w-24 bg-slate-200 dark:bg-slate-800 rounded-none" />
      </div>
    </div>
  );
}
