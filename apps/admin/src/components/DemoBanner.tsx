'use client';

import React from 'react';
import { AlertCircle, ShieldAlert, Sparkles } from 'lucide-react';

interface DemoBannerProps {
  className?: string;
}

export function DemoBanner({ className = '' }: DemoBannerProps) {
  return (
    <aside 
      aria-label="Thông báo chế độ thử nghiệm"
      className={`bg-brand-50/80 border-b border-brand-200/80 px-4 py-2 text-xs text-brand-900 ${className}`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold bg-brand-500 text-white px-2 py-0.5 rounded-full text-[10px] tracking-wide uppercase">
            <Sparkles className="w-3 h-3" />
            Giai đoạn P01 UI Shell
          </span>
          <span className="font-medium text-brand-800">
            Dữ liệu minh họa (Mock Data)
          </span>
          <span className="hidden sm:inline text-brand-700/80">
            — Không kết nối bot live, không thanh toán hoặc trừ tiền thật. Toàn bộ hành động chỉ thay đổi giao diện thử nghiệm.
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-brand-700">
          <span className="inline-flex items-center gap-1 bg-white/70 px-2 py-0.5 rounded border border-brand-200">
            <ShieldAlert className="w-3 h-3 text-amber-600" />
            payOS & SumiStore API: Mock Mode
          </span>
        </div>
      </div>
    </aside>
  );
}

