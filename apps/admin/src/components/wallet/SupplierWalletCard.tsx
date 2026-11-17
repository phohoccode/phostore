'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Wallet,
  RotateCcw,
  Clock,
  ExternalLink,
  AlertTriangle,
  AlertCircle,
  ShieldAlert,
  Coins,
  Timer,
} from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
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

  const isCanboso = viewModel.supplierId === 'canboso';
  const titleId = `wallet-card-title-${viewModel.supplierId}`;

  // At most 1 line status / warning directly below the balance
  const alertLine = (() => {
    if (viewModel.isAuthError) {
      return {
        icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-600" />,
        text: 'Lỗi xác thực API Key trên máy chủ (HTTP 503)',
        tone: 'danger',
      };
    }
    if (viewModel.isRateLimited) {
      return {
        icon: <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600" />,
        text: 'Giới hạn tần suất truy vấn (HTTP 429)',
        tone: 'warning',
      };
    }
    if (viewModel.threshold?.isBelowThreshold) {
      return {
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />,
        text: `Dưới ngưỡng an toàn ${viewModel.threshold.formattedThreshold}`,
        tone: 'warning',
      };
    }
    if (viewModel.errorMessage) {
      return {
        icon: <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />,
        text: viewModel.errorMessage,
        tone: 'warning',
      };
    }
    if (viewModel.isStale) {
      return {
        icon: <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400" />,
        text: 'Dữ liệu snapshot lịch sử',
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
      className={`rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs flex flex-col justify-between space-y-4 h-full transition-all ${className}`}
    >
      {/* 1. COMPACT HEADER */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200/60 flex items-center justify-center text-slate-600 shrink-0">
            {isCanboso ? <Coins className="w-4 h-4" /> : <Wallet className="w-4 h-4" />}
          </div>
          <h3 id={titleId} className="text-sm font-semibold text-slate-900 truncate">
            {viewModel.supplierName}
          </h3>
        </div>

        <StatusBadge
          tone={viewModel.statusTone}
          dot
          title={viewModel.statusDescription || viewModel.statusLabel}
        >
          {viewModel.statusLabel}
        </StatusBadge>
      </div>

      {/* 2. PRIMARY BALANCE FOCUS */}
      <div className="space-y-1">
        <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
          {viewModel.primaryAmountLabel}
        </span>
        <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums break-words">
          {viewModel.primaryAmountFormatted !== null ? (
            viewModel.primaryAmountFormatted
          ) : (
            <span className="text-slate-400 text-xl sm:text-2xl font-medium">Chưa có dữ liệu</span>
          )}
        </div>

        {/* At most 1 line status / warning directly below balance with fixed min-height for alignment */}
        <div className="min-h-[20px] flex items-center">
          {alertLine && (
            <p
              className={`text-xs flex items-center gap-1.5 ${
                alertLine.tone === 'danger'
                  ? 'text-rose-700 font-medium'
                  : alertLine.tone === 'warning'
                    ? 'text-amber-700 font-medium'
                    : 'text-slate-500'
              }`}
            >
              {alertLine.icon}
              <span className="truncate">{alertLine.text}</span>
            </p>
          )}
        </div>
      </div>

      {/* 3. COMPACT SUB-SECTION (Capabilities / Actions) */}
      <div className="min-h-[28px] flex items-center justify-between gap-3 text-xs pt-0.5">
        {viewModel.supplierId === 'sumistore' ? (
          <>
            {viewModel.threshold ? (
              <span className="text-[11px] text-slate-500">
                <span className="text-slate-400">Ngưỡng cảnh báo:</span>{' '}
                <span className="font-semibold text-slate-700 tabular-nums">
                  {viewModel.threshold.formattedThreshold}
                </span>
              </span>
            ) : (
              <span />
            )}
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 text-xs text-slate-500 min-w-0 flex-wrap">
              {viewModel.threshold && (
                <span className="text-[11px] text-slate-500 shrink-0">
                  <span className="text-slate-400">Ngưỡng:</span>{' '}
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {viewModel.threshold.formattedThreshold}
                  </span>
                </span>
              )}
              <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
                {viewModel.threshold && <span className="text-slate-300">•</span>}
                <span className="text-slate-400 shrink-0">Tài sản:</span>
                {viewModel.assets && viewModel.assets.length > 0 ? (
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    {viewModel.assets.map((asset, idx) => (
                      <span key={asset.key} className="inline-flex items-center gap-1">
                        {idx > 0 && <span className="text-slate-300">•</span>}
                        <span className="text-slate-400">{asset.label}:</span>{' '}
                        <span className="font-semibold text-slate-700 tabular-nums">
                          {asset.displayValue}
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-400 font-medium">Chưa có chi tiết</span>
                )}
              </div>
            </div>

            {viewModel.supplierSubtitle ? (
              <span className="text-[11px] text-slate-400 font-medium shrink-0">
                {viewModel.supplierSubtitle}
              </span>
            ) : null}
          </>
        )}
      </div>

      {/* 4. LIGHT DIVIDER & COMPACT FOOTER */}
      <div className="border-t border-slate-100 pt-3 mt-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="text-slate-400 flex flex-wrap items-center gap-1">
          <span>Cập nhật lần cuối:</span>
          <span className="font-medium text-slate-600 tabular-nums">
            {viewModel.fetchedAtFormatted || 'Chưa có dữ liệu'}
          </span>
          {viewModel.lastAttemptAtFormatted &&
            viewModel.lastAttemptAtFormatted !== viewModel.fetchedAtFormatted && (
              <span className="text-slate-400 text-[11px]">
                (Thử: {viewModel.lastAttemptAtFormatted})
              </span>
            )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={!canRefresh}
          aria-label={`Kiểm tra số dư ${viewModel.supplierName}`}
          className="inline-flex min-h-[32px] items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed self-end sm:self-auto shrink-0"
        >
          {isRefreshing ? (
            <>
              <RotateCcw className="w-3.5 h-3.5 animate-spin text-brand-600" />
              <span>Đang kiểm tra...</span>
            </>
          ) : cooldownRemaining > 0 ? (
            <>
              <Timer className="w-3.5 h-3.5 text-amber-500" />
              <span>Chờ {cooldownRemaining}s</span>
            </>
          ) : (
            <>
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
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

export function SupplierWalletCardSkeleton({ isCanboso = false }: { isCanboso?: boolean } = {}) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4 h-full flex flex-col justify-between animate-pulse">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-200 shrink-0" />
          <div className="h-4 w-24 bg-slate-200 rounded" />
        </div>
        <div className="h-5 w-20 bg-slate-200 rounded-full" />
      </div>

      <div className="space-y-1.5 py-1">
        <div className="h-3 w-28 bg-slate-200 rounded" />
        <div className="h-8 w-44 bg-slate-200 rounded-lg" />
      </div>

      <div className="h-4 w-48 bg-slate-100 rounded" />

      <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
        <div className="h-3 w-36 bg-slate-100 rounded" />
        <div className="h-8 w-24 bg-slate-200 rounded-lg" />
      </div>
    </div>
  );
}
