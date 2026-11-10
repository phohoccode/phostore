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
import { ChartDataPoint } from '@/types/dashboard-view';
import { formatCurrencyVnd } from '@/lib/formatters';

interface RevenueChartProps {
  data: ChartDataPoint[];
}

export function RevenueChart({ data }: RevenueChartProps) {
  // Avoid hydration mismatch by waiting for mount
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-400 bg-slate-50/50 rounded-xl">
        Đang dựng biểu đồ...
      </div>
    );
  }

  return (
    <div className="h-72 w-full pt-4">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
        >
          <defs>
            <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#35977D" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#35977D" stopOpacity={0.0} />
            </linearGradient>
            <linearGradient id="profitGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.2} />
              <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
          <XAxis
            dataKey="time"
            tickLine={false}
            axisLine={{ stroke: '#E2E8F0' }}
            tick={{
              fontSize: 11,
              fill: '#94A3B8',
              fontFamily: 'var(--font-be-vietnam-pro), "Be Vietnam Pro", sans-serif',
            }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{
              fontSize: 11,
              fill: '#94A3B8',
              fontFamily: 'var(--font-be-vietnam-pro), "Be Vietnam Pro", sans-serif',
            }}
            tickFormatter={(value) => `${(value / 1000000).toFixed(1)}M`}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (active && payload && payload.length) {
                const pData = payload[0].payload as ChartDataPoint;
                return (
                  <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-elevated text-xs space-y-1.5 font-sans">
                    <p className="font-semibold text-slate-700">Khung giờ: <span className="tabular-nums">{pData.time}</span></p>
                    <div className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-slate-500">
                        <span className="w-2 h-2 rounded-full bg-brand-500" />
                        Doanh thu:
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatCurrencyVnd(pData.revenue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-slate-500">
                        <span className="w-2 h-2 rounded-full bg-sky-500" />
                        Lợi nhuận gộp ước tính:
                      </span>
                      <span className="font-bold text-brand-700 tabular-nums">
                        {formatCurrencyVnd(pData.profit, 'Chưa xác định giá vốn')}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-400">
                      Đã thanh toán: <span className="tabular-nums font-semibold text-slate-600">{pData.orders}</span> đơn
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

