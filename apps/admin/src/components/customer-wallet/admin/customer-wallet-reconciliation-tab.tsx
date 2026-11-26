'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Copy,
  Check,
  ChevronDown,
  Info,
  Scale,
  CreditCard,
  PlusCircle,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { StatusBadge } from '@/components/Badge';
import { ErrorState } from '@/components/ErrorState';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import type { WalletReconciliationData } from './customer-wallet-admin.types';

interface CustomerWalletReconciliationTabProps {
  data: unknown;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function CustomerWalletReconciliationTab({
  data,
  isLoading,
  error,
  onRefresh,
}: CustomerWalletReconciliationTabProps) {
  const copy = useAdminClipboard();
  const [copiedJson, setCopiedJson] = useState(false);

  // Cast safely
  const reconciliation =
    data && typeof data === 'object' ? (data as Partial<WalletReconciliationData>) : null;

  const hasData = Boolean(
    reconciliation &&
    typeof reconciliation.balanceMismatchCount === 'number' &&
    typeof reconciliation.debitMismatchCount === 'number' &&
    typeof reconciliation.topupMismatchCount === 'number' &&
    typeof reconciliation.refundMismatchCount === 'number' &&
    typeof reconciliation.topupsRequiringReviewCount === 'number',
  );

  const totalMismatches = hasData
    ? (reconciliation!.balanceMismatchCount || 0) +
      (reconciliation!.debitMismatchCount || 0) +
      (reconciliation!.topupMismatchCount || 0) +
      (reconciliation!.refundMismatchCount || 0) +
      (reconciliation!.topupsRequiringReviewCount || 0)
    : 0;

  const isHealthy = hasData && totalMismatches === 0;
  const hasIssues = hasData && totalMismatches > 0;

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return '--:--';
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'medium',
        timeStyle: 'medium',
      }).format(new Date(dateStr));
    } catch {
      return dateStr;
    }
  };

  const handleCopyJson = async () => {
    if (!data) return;
    const jsonStr = JSON.stringify(data, null, 2);
    const success = await copy(jsonStr);
    if (success) {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    }
  };

  const metricCards = [
    {
      id: 'balanceMismatch',
      title: 'Sai lệch số dư ví',
      count: reconciliation?.balanceMismatchCount ?? null,
      description: 'Số ví có số dư hiện tại lệch tổng biến động sổ cái',
      icon: Scale,
      isIssue: (reconciliation?.balanceMismatchCount ?? 0) > 0,
      severity: 'danger' as const,
    },
    {
      id: 'debitMismatch',
      title: 'Sai lệch ghi nợ',
      count: reconciliation?.debitMismatchCount ?? null,
      description: 'Đơn WALLET thanh toán thành công lệch bút toán nợ',
      icon: CreditCard,
      isIssue: (reconciliation?.debitMismatchCount ?? 0) > 0,
      severity: 'danger' as const,
    },
    {
      id: 'topupMismatch',
      title: 'Sai lệch nạp tiền',
      count: reconciliation?.topupMismatchCount ?? null,
      description: 'Giao dịch nạp payOS hoàn tất lệch bút toán có sổ cái',
      icon: PlusCircle,
      isIssue: (reconciliation?.topupMismatchCount ?? 0) > 0,
      severity: 'danger' as const,
    },
    {
      id: 'refundMismatch',
      title: 'Sai lệch hoàn tiền',
      count: reconciliation?.refundMismatchCount ?? null,
      description: 'Giao dịch hoàn tiền không khớp đơn hoặc bút toán ví',
      icon: RotateCcw,
      isIssue: (reconciliation?.refundMismatchCount ?? 0) > 0,
      severity: 'danger' as const,
    },
    {
      id: 'reviewCount',
      title: 'Yêu cầu cần rà soát',
      count: reconciliation?.topupsRequiringReviewCount ?? null,
      description: 'Giao dịch nạp có lý do đối soát hoặc cần can thiệp',
      icon: AlertCircle,
      isIssue: (reconciliation?.topupsRequiringReviewCount ?? 0) > 0,
      severity: 'warning' as const,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand-600 dark:text-brand-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Đối soát ví khách hàng
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kiểm tra tính nhất quán giữa số dư ví khả dụng và các bút toán sổ cái trong cơ sở dữ
            liệu.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          aria-label="Kiểm tra đối soát ngay"
          className="control inline-flex items-center justify-center gap-2 bg-brand-500 hover:bg-brand-600 px-4 text-xs font-semibold text-white shadow-2xs transition disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>{isLoading ? 'Đang kiểm tra...' : 'Kiểm tra đối soát'}</span>
        </button>
      </div>

      {/* Error state */}
      {error && (
        <ErrorState title="Không thể tải kết quả đối soát" message={error} onRetry={onRefresh} />
      )}

      {/* Loading Skeleton */}
      {isLoading && !data && !error && (
        <div className="space-y-6 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải kết quả đối soát">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 p-5">
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="h-11 w-11 shrink-0 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="min-w-0 space-y-1.5">
                <div className="h-4 w-48 max-w-full rounded-none bg-slate-200 dark:bg-slate-700" />
                <div className="h-3 w-80 max-w-full rounded-none bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>
            <div className="h-3 w-44 max-w-full rounded-none bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {metricCards.map((card) => (
              <div key={card.id} className="rounded-none border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="h-3.5 w-32 max-w-full rounded-none bg-slate-200 dark:bg-slate-700" />
                  <div className="h-7 w-7 shrink-0 rounded-none bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="my-3 h-8 w-8 rounded-none bg-slate-200 dark:bg-slate-700" />
                <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                <div className="mt-1 space-y-1">
                  <div className="h-3 w-full rounded-none bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 w-3/4 rounded-none bg-slate-100 dark:bg-slate-800" />
                </div>
              </div>
            ))}
          </div>
          <div className="control w-full rounded-none border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-5">
            <div className="h-3.5 w-56 max-w-full rounded-none bg-slate-200 dark:bg-slate-700" />
          </div>
        </div>
      )}

      {/* Overall Status Banner */}
      {!isLoading && !error && (
        <>
          {isHealthy && (
            <div className="rounded-none border-emerald-500 border border-slate-200/80 dark:border-slate-800 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-none bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      Không phát hiện sai lệch số dư
                    </h3>
                    <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                      Toàn bộ số dư ví khách hàng, bút toán ghi nợ thanh toán, giao dịch nạp tiền và
                      hoàn tiền đều khớp 100% với dữ liệu sổ cái.
                    </p>
                  </div>
                </div>
                {reconciliation?.checkedAt && (
                  <div className="text-right text-[11px] text-slate-500 dark:text-slate-400 font-medium self-end sm:self-center">
                    Lần kiểm tra gần nhất:{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {formatDateTime(reconciliation.checkedAt)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {hasIssues && (
            <div className="rounded-none border-l-4 border-amber-500 border border-slate-200/80 dark:border-slate-800 bg-amber-50/50 dark:bg-amber-950/20 p-5 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-none bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
                    <AlertTriangle className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                      Phát hiện {totalMismatches} vấn đề cần rà soát
                    </h3>
                    <p className="text-xs text-amber-800/90 dark:text-amber-300/80 mt-0.5">
                      Ghi nhận có sự bất đồng bộ giữa số dư ví và các bút toán liên quan. Vui lòng
                      rà soát chi tiết từng chỉ số bên dưới.
                    </p>
                  </div>
                </div>
                {reconciliation?.checkedAt && (
                  <div className="text-right text-[11px] text-slate-500 dark:text-slate-400 font-medium self-end sm:self-center">
                    Lần kiểm tra gần nhất:{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {formatDateTime(reconciliation.checkedAt)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {!hasData && (
            <div className="rounded-none border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-5 text-center space-y-2">
              <Info className="mx-auto h-8 w-8 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Chưa có dữ liệu đối soát
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Nhấn &quot;Kiểm tra đối soát&quot; để thực hiện rà soát tự động tính nhất quán số dư
                ví trong cơ sở dữ liệu.
              </p>
            </div>
          )}

          {/* 5 Metric Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {metricCards.map((card) => {
              const Icon = card.icon;
              const hasCount = card.count !== null;

              return (
                <div
                  key={card.id}
                  className={`rounded-none border p-4 shadow-2xs transition-colors flex flex-col justify-between ${
                    card.isIssue
                      ? card.severity === 'danger'
                        ? 'border-rose-300 dark:border-rose-900/60 bg-rose-50/30 dark:bg-rose-950/20'
                        : 'border-amber-300 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20'
                      : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 leading-snug">
                      {card.title}
                    </span>
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-none ${
                        card.isIssue
                          ? card.severity === 'danger'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                  </div>

                  <div className="my-3">
                    <span
                      className={`text-2xl font-extrabold tabular-nums tracking-tight ${
                        card.isIssue
                          ? card.severity === 'danger'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {hasCount ? card.count : '—'}
                    </span>
                  </div>

                  <div>
                    {hasCount && (
                      <StatusBadge
                        tone={card.isIssue ? card.severity : 'success'}
                        className="justify-center"
                      >
                        {card.isIssue ? 'Phát hiện sai lệch' : 'Khớp tuyệt đối'}
                      </StatusBadge>
                    )}
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Technical Details Collapsible */}
          <details className="group rounded-none border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden shadow-2xs">
            <summary className="control cursor-pointer px-5 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40 select-none transition">
              <div className="flex items-center gap-2">
                <span>Xem dữ liệu kỹ thuật (JSON đối soát chi tiết)</span>
              </div>
              <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
            </summary>

            <div className="p-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  Dữ liệu phản hồi gốc từ Fastify API V1 (`/admin/wallet-reconciliation`)
                </span>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="control-compact inline-flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                >
                  {copiedJson ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Sao chép JSON</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="rounded-none bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto max-h-80 border border-slate-800">
                {JSON.stringify(data ?? { status: 'NO_DATA' }, null, 2)}
              </pre>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
