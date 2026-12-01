'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { OverviewTimelineRange } from '@sumistore/contracts';
import type { ChartDataPoint } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { revenueTimelineView, summarizeRevenueTimeline } from '@/lib/revenue-timeline-view';
import { formatCurrencyVnd } from '@/lib/formatters';
import { ErrorState } from './ErrorState';
import { CssCountUp } from './CssCountUp';
import { RevenueChartBodySkeleton } from './LoadingSkeleton';

const RevenueChart = dynamic(
  () => import('./RevenueChart').then((m) => m.RevenueChart),
  { ssr: false, loading: () => <RevenueChartBodySkeleton /> },
);

export interface RevenueTimelineProps {
  revenueVnd?: number;
  supplierCostVnd?: number | null;
  grossProfitVnd?: number | null;
}

export function RevenueTimeline({
  revenueVnd,
  supplierCostVnd,
  grossProfitVnd,
}: RevenueTimelineProps = {}) {
  const provider = useAdminDataProvider();
  const { handleAuthError } = useAdminAuth();
  const [range, setRange] = useState<OverviewTimelineRange>('today');
  const [channel, setChannel] = useState<
    'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN'
  >('ALL');
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<ChartDataPoint[] | null>(null);
  const [error, setError] = useState(false);
  const timelineSummary = data ? summarizeRevenueTimeline(data) : null;
  const totalRevenue = timelineSummary ? timelineSummary.revenue : revenueVnd;
  const totalCost = timelineSummary ? timelineSummary.cost : supplierCostVnd;
  const totalProfit = timelineSummary ? timelineSummary.profit : grossProfitVnd;

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(false);
    provider
      .getRevenueTimeline(
        range,
        channel === 'ALL' ? { signal: controller.signal } : { channel },
        channel === 'ALL' ? undefined : { signal: controller.signal },
      )
      .then((dto) => {
        if (!controller.signal.aborted) setData(revenueTimelineView(dto));
      })
      .catch((err) => {
        if (!controller.signal.aborted && !handleAuthError(err)) setError(true);
      });
    return () => controller.abort();
  }, [provider, handleAuthError, range, channel, retry]);

  return (
    <section className="rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none p-4 sm:p-5 flex flex-col justify-between">
      <div className="space-y-3">
        {/* Header & Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#E2E8F0] dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Doanh thu & Lợi nhuận
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Biểu đồ trực quan theo khung thời gian và kênh bán
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Kênh doanh thu"
              value={channel}
              onChange={(event) => setChannel(event.target.value as typeof channel)}
              className="inline-flex items-center h-8 rounded-none border border-[#E2E8F0] dark:border-slate-700 px-2.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 font-medium leading-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
            >
              <option value="ALL">Tất cả kênh</option>
              <option value="TELEGRAM_QR">Telegram Bot</option>
              <option value="TELEGRAM_STARS">Telegram Stars</option>
              <option value="WEBSITE">Website</option>
              <option value="UNKNOWN">Kênh chưa xác định</option>
            </select>
            <select
              aria-label="Khoảng thời gian doanh thu"
              value={range}
              onChange={(event) => setRange(event.target.value as OverviewTimelineRange)}
              className="inline-flex items-center h-8 rounded-none border border-[#E2E8F0] dark:border-slate-700 px-2.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 font-medium leading-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
            >
              <option value="today">Hôm nay</option>
              <option value="last7days">7 ngày qua</option>
              <option value="last30days">30 ngày qua</option>
            </select>
          </div>
        </div>

        {/* 3-Column Financial Stats Strip */}
        {(totalRevenue !== undefined || totalCost !== undefined || totalProfit !== undefined) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0] dark:divide-slate-800 py-2 sm:py-2.5 border-b border-[#E2E8F0] dark:border-slate-800 text-xs">
            <div className="min-w-0 py-2 sm:py-0 sm:pr-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                Tổng thu khách
              </span>
              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate block mt-0.5">
                <CssCountUp
                  key={`rev-${range}-${channel}-${totalRevenue ?? 'none'}`}
                  value={formatCurrencyVnd(totalRevenue)}
                />
              </span>
            </div>
            <div className="min-w-0 py-2 sm:py-0 sm:px-3">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                Giá vốn ước tính
              </span>
              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate block mt-0.5">
                <CssCountUp
                  key={`cost-${range}-${channel}-${totalCost ?? 'none'}`}
                  value={formatCurrencyVnd(totalCost, 'Chưa rõ')}
                  delayMs={40}
                />
              </span>
            </div>
            <div className="min-w-0 pt-2 sm:pt-0 sm:pl-3">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-emerald-800 dark:text-emerald-400 block truncate">
                  Lãi gộp
                </span>
                {totalProfit !== null &&
                  totalProfit !== undefined &&
                  totalRevenue !== undefined &&
                  totalRevenue > 0 && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      <CssCountUp
                        key={`margin-${range}-${channel}-${totalProfit}`}
                        value={`${Math.round((totalProfit / totalRevenue) * 100)}%`}
                        delayMs={80}
                      />
                    </span>
                  )}
              </div>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums truncate block mt-0.5">
                <CssCountUp
                  key={`profit-${range}-${channel}-${totalProfit ?? 'none'}`}
                  value={formatCurrencyVnd(totalProfit, 'Chưa rõ')}
                  delayMs={80}
                />
              </span>
            </div>
          </div>
        )}

        {/* Chart or Skeleton or Error */}
        {error ? (
          <ErrorState
            title="Không thể tải biểu đồ doanh thu"
            onRetry={() => setRetry((value) => value + 1)}
          />
        ) : data ? (
          <RevenueChart data={data} />
        ) : (
          <RevenueChartBodySkeleton />
        )}
      </div>

      <p className="text-[10px] text-slate-400 dark:text-slate-500 pt-2 text-right sm:text-left">
        * Doanh thu tính trên đơn thanh toán thành công; giá vốn ước tính khi đặt đơn.
      </p>
    </section>
  );
}
