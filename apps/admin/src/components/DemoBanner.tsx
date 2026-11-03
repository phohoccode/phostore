'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface DemoBannerProps {
  className?: string;
}

export function DemoBanner({ className = '' }: DemoBannerProps) {
  return (
    <aside
      aria-label="Thông báo chế độ kiểm thử"
      className={`bg-amber-50/95 border-b border-amber-200/90 px-4 py-1.5 text-xs text-amber-900 ${className}`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold bg-amber-600 text-white px-2 py-0.5 rounded-full text-[10px] uppercase tracking-wide">
            <AlertTriangle className="w-3 h-3" />
            Kiểm thử
          </span>
          <span className="text-amber-900 text-xs font-medium">
            Hệ thống thanh toán PayOS và cổng đối tác SumiStore đang hoạt động ở chế độ thử nghiệm (Sandbox).
          </span>
        </div>
        <span className="text-[11px] text-amber-800/80 font-medium hidden sm:inline">
          Chưa bật thanh toán thật
        </span>
      </div>
    </aside>
  );
}
