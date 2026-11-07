'use client';

import { useEffect, useState } from 'react';
import type { OverviewTimelineRange } from '@sumistore/contracts';
import type { ChartDataPoint } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { revenueTimelineView } from '@/lib/revenue-timeline-view';
import { RevenueChart } from './RevenueChart';
import { ErrorState } from './ErrorState';

export function RevenueTimeline() {
  const provider = useAdminDataProvider();
  const { handleAuthError } = useAdminAuth();
  const [range, setRange] = useState<OverviewTimelineRange>('today');
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<ChartDataPoint[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(false);
    provider
      .getRevenueTimeline(range, { signal: controller.signal })
      .then((dto) => {
        if (!controller.signal.aborted) setData(revenueTimelineView(dto));
      })
      .catch((err) => {
        if (!controller.signal.aborted && !handleAuthError(err)) setError(true);
      });
    return () => controller.abort();
  }, [provider, handleAuthError, range, retry]);
  return (
    <section className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-800">Biểu đồ doanh thu</h3>
        <select
          aria-label="Khoảng thời gian doanh thu"
          value={range}
          onChange={(event) => setRange(event.target.value as OverviewTimelineRange)}
          className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
        >
          <option value="today">Hôm nay</option>
          <option value="last7days">7 ngày</option>
          <option value="last30days">30 ngày</option>
        </select>
      </div>
      <p className="text-xs text-slate-500 mt-2">
        Doanh thu được tính khi thanh toán thành công, chưa trừ tiền hoàn trả. Lợi
        nhuận gộp là số liệu ước tính.
      </p>
      {error ? (
        <ErrorState
          title="Không thể tải biểu đồ doanh thu"
          onRetry={() => setRetry((value) => value + 1)}
        />
      ) : data ? (
        <RevenueChart data={data} />
      ) : (
        <div className="h-72 flex items-center justify-center text-xs text-slate-400" role="status">
          Đang tải doanh thu...
        </div>
      )}
    </section>
  );
}
