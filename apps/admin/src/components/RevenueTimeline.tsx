'use client';

import { useEffect, useState } from 'react';
import type { OverviewTimelineRange } from '@sumistore/contracts';
import type { ChartDataPoint } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { revenueTimelineView } from '@/lib/revenue-timeline-view';
import { RevenueChart } from './RevenueChart';
import { ErrorState } from './ErrorState';
import { RevenueChartBodySkeleton } from './LoadingSkeleton';

export function RevenueTimeline() {
  const provider = useAdminDataProvider();
  const { handleAuthError } = useAdminAuth();
  const [range, setRange] = useState<OverviewTimelineRange>('today');
  const [channel, setChannel] = useState<'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN'>('ALL');
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<ChartDataPoint[] | null>(null);
  const [error, setError] = useState(false);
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
    <section className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Doanh thu & Lợi nhuận</h3>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            Doanh thu tính trên đơn thanh toán thành công, lãi gộp ước tính.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Kênh doanh thu"
            value={channel}
            onChange={(event) => setChannel(event.target.value as typeof channel)}
            className="h-8 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 font-medium focus:border-brand-500 focus:outline-hidden shadow-xs cursor-pointer"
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
            className="h-8 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 font-medium focus:border-brand-500 focus:outline-hidden shadow-xs cursor-pointer"
          >
            <option value="today">Hôm nay</option>
            <option value="last7days">7 ngày qua</option>
            <option value="last30days">30 ngày qua</option>
          </select>
        </div>
      </div>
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
    </section>
  );
}
