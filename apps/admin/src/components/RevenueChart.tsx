'use client';

import React, { useState, useEffect } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { ChartDataPoint } from '@/types/dashboard-view';
import { formatCurrencyVnd } from '@/lib/formatters';
import { RevenueChartBodySkeleton } from './LoadingSkeleton';
import { useTheme } from '@/lib/theme-context';

interface RevenueChartProps {
  data: ChartDataPoint[];
}

export function RevenueChart({ data }: RevenueChartProps) {
  // Avoid hydration mismatch by waiting for mount
  const [mounted, setMounted] = useState(false);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <RevenueChartBodySkeleton />;
  }

  const isAllZero =
    data.length === 0 ||
    data.every((d) => (d.revenue ?? 0) === 0 && (d.profit ?? 0) === 0);

  if (isAllZero) {
    return (
      <div className="min-h-[200px] h-[200px] w-full flex flex-col items-center justify-center text-center px-4 py-4 text-slate-400 dark:text-slate-500">
        <TrendingUp className="w-7 h-7 stroke-1 text-slate-300 dark:text-slate-600 mb-1.5 shrink-0" />
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Chưa có phát sinh doanh thu trong khung giờ này
        </p>
        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-xs">
          Biểu đồ sẽ tự động hiển thị khi có đơn thanh toán thành công theo bộ lọc đã chọn.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-[200px] h-[200px] w-full pt-3">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
        >
          <defs>
            <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#35977D" stopOpacity={isDark ? 0.4 : 0.25} />
              <stop offset="95%" stopColor="#35977D" stopOpacity={0.0} />
            </linearGradient>
            <linearGradient id="profitGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0EA5E9" stopOpacity={isDark ? 0.35 : 0.2} />
              <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke={isDark ? '#334155' : '#F1F5F9'}
          />
          <XAxis
            dataKey="time"
            tickLine={false}
            axisLine={{ stroke: isDark ? '#334155' : '#E2E8F0' }}
            tick={{
              fontSize: 11,
              fill: isDark ? '#94A3B8' : '#94A3B8',
              fontFamily: 'var(--font-be-vietnam-pro), "Be Vietnam Pro", sans-serif',
            }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            domain={[0, 'auto']}
            tick={{
              fontSize: 11,
              fill: isDark ? '#94A3B8' : '#94A3B8',
              fontFamily: 'var(--font-be-vietnam-pro), "Be Vietnam Pro", sans-serif',
            }}
            tickFormatter={(value) => {
              if (value === 0) return '0 ₫';
              if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
              if (value >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
              return `${value}`;
            }}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (active && payload && payload.length) {
                const pData = payload[0].payload as ChartDataPoint;
                return (
                  <div className="bg-white dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-none p-3 text-xs space-y-1.5 font-sans shadow-none">
                    <p className="font-semibold text-slate-700 dark:text-slate-200">
                      Khung giờ: <span className="tabular-nums">{pData.time}</span>
                    </p>
                    <div className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <span className="w-2 h-2 rounded-none bg-brand-500" />
                        Doanh thu:
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatCurrencyVnd(pData.revenue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                        <span className="w-2 h-2 rounded-none bg-sky-500" />
                        Lợi nhuận gộp ước tính:
                      </span>
                      <span className="font-bold text-brand-700 dark:text-brand-400 tabular-nums">
                        {formatCurrencyVnd(pData.profit, 'Chưa xác định giá vốn')}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-700 text-[11px] text-slate-400 dark:text-slate-500">
                      Đã thanh toán:{' '}
                      <span className="tabular-nums font-semibold text-slate-600 dark:text-slate-300">
                        {pData.orders}
                      </span>{' '}
                      đơn
                    </div>
                  </div>
                );
              }
              return null;
            }}
          />
          <Area
            type="monotone"
            dataKey="revenue"
            name="Doanh thu"
            stroke="#35977D"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#revenueGradient)"
          />
          <Area
            type="monotone"
            dataKey="profit"
            name="Lợi nhuận gộp ước tính"
            stroke="#0EA5E9"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#profitGradient)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
