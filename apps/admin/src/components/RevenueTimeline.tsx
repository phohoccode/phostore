'use client';

import { useEffect, useState } from 'react';
import type { OverviewTimelineRange } from '@sumistore/contracts';
import type { ChartDataPoint } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { revenueTimelineView, summarizeRevenueTimeline } from '@/lib/revenue-timeline-view';
import { formatCurrencyVnd } from '@/lib/formatters';
import { RevenueChart } from './RevenueChart';
import { ErrorState } from './ErrorState';
import { RevenueChartBodySkeleton } from './LoadingSkeleton';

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
    <section className="rounded-none bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none p-4 sm:p-5 flex flex-col justify-between">
      <div className="space-y-3">
        {/* Header & Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Doanh thu & Lợi nhuận
            </h3>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Biểu đồ trực quan theo khung thời gian và kênh bán
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <select
              aria-label="Kênh doanh thu"
              value={channel}
              onChange={(event) => setChannel(event.target.value as typeof channel)}
              className="form-field-compact border border-slate-200 dark:border-slate-700 px-2.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 font-medium shadow-xs cursor-pointer"
            >
              <option value="ALL">Tất cả kênh</option>
              <option value="TELEGRAM_QR">Telegram QR</option>
              <option value="TELEGRAM_STARS">Telegram Stars</option>
              <option value="WEBSITE">Website</option>
              <option value="UNKNOWN">Kênh chưa xác định</option>
            </select>
            <select
              aria-label="Khoảng thời gian doanh thu"
              value={range}
              onChange={(event) => setRange(event.target.value as OverviewTimelineRange)}
              className="form-field-compact border border-slate-200 dark:border-slate-700 px-2.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 font-medium shadow-xs cursor-pointer"
            >
              <option value="today">Hôm nay</option>
              <option value="last7days">7 ngày qua</option>
              <option value="last30days">30 ngày qua</option>
            </select>
          </div>
        </div>

        {/* Compact Financial Stats Strip */}
        {(totalRevenue !== undefined || totalCost !== undefined || totalProfit !== undefined) && (
          <div className="grid grid-cols-3 gap-2 p-2.5 rounded-none bg-slate-50/70 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs">
            <div className="min-w-0">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                Tổng thu khách
              </span>
              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate block">
                {formatCurrencyVnd(totalRevenue)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                Giá vốn ước tính
              </span>
              <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate block">
                {formatCurrencyVnd(totalCost, 'Chưa rõ')}
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-emerald-800 dark:text-emerald-400 block truncate">
                  Lãi gộp
                </span>
                {totalProfit !== null &&
                  totalProfit !== undefined &&
                  totalRevenue !== undefined &&
                  totalRevenue > 0 && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {Math.round((totalProfit / totalRevenue) * 100)}%
                    </span>
                  )}
              </div>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums truncate block">
                {formatCurrencyVnd(totalProfit, 'Chưa rõ')}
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
