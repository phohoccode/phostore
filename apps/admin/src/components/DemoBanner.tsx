'use client';

import React from 'react';
import { ShieldAlert, Sparkles, Server, AlertTriangle } from 'lucide-react';
import { useAdminAuth } from '@/lib/auth-context';

interface DemoBannerProps {
  className?: string;
}

export function DemoBanner({ className = '' }: DemoBannerProps) {
  const { dataMode, setDataMode } = useAdminAuth();

  if (dataMode === 'LOCAL_REAL_READ') {
    return (
      <aside
        aria-label="Thông báo chế độ kết nối dữ liệu thật cục bộ"
        className={`bg-blue-50/90 border-b border-blue-200/80 px-4 py-1.5 text-xs text-blue-900 ${className}`}
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-semibold bg-blue-600 text-white px-2 py-0.5 rounded-full text-[10px] tracking-wide uppercase">
              <Server className="w-3 h-3" />
              Local Read-Only
            </span>
            <span className="font-medium text-blue-900">
              Đang kết nối API Cục bộ (:3001)
            </span>
            <span className="hidden sm:inline text-blue-700/80">
              — Dữ liệu đọc trực tiếp từ backend local. Không có giao dịch tài chính thật.
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setDataMode('DEMO')}
              className="text-blue-700 hover:text-blue-900 underline font-medium"
            >
              Chuyển sang Demo
            </button>
            <span className="inline-flex items-center gap-1 bg-white/80 px-2 py-0.5 rounded border border-blue-200 text-blue-800">
              Chế độ Đọc An toàn
            </span>
          </div>
        </div>
      </aside>
    );
  }

  if (dataMode === 'TEST_WORKFLOW') {
    return (
      <aside
        aria-label="Thông báo chế độ thử nghiệm Sandbox"
        className={`bg-amber-50/90 border-b border-amber-200/80 px-4 py-1.5 text-xs text-amber-900 ${className}`}
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-semibold bg-amber-500 text-white px-2 py-0.5 rounded-full text-[10px] tracking-wide uppercase">
              <AlertTriangle className="w-3 h-3" />
              Test Workflow
            </span>
            <span className="font-medium text-amber-900">
              Thử nghiệm Sandbox Nội bộ
            </span>
            <span className="hidden sm:inline text-amber-800/80">
              — Bị chặn thương mại: PLATFORM_COMPLIANCE_BLOCKED (chính sách Telegram Stars).
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setDataMode('DEMO')}
              className="text-amber-800 hover:text-amber-950 underline font-medium"
            >
              Chuyển sang Demo
            </button>
            <span className="inline-flex items-center gap-1 bg-white/80 px-2 py-0.5 rounded border border-amber-200 text-amber-800">
              PURCHASE_LIVE_DISABLED
            </span>
          </div>
        </div>
      </aside>
    );
  }

  // Default DEMO mode
  return (
    <aside
      aria-label="Thông báo chế độ thử nghiệm"
      className={`bg-brand-50/80 border-b border-brand-200/80 px-4 py-1.5 text-xs text-brand-900 ${className}`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-semibold bg-brand-500 text-white px-2 py-0.5 rounded-full text-[10px] tracking-wide uppercase">
            <Sparkles className="w-3 h-3" />
            Chế độ Demo (P06)
          </span>
          <span className="font-medium text-brand-800">
            Dữ liệu minh họa (Mock Data)
          </span>
          <span className="hidden sm:inline text-brand-700/80">
            — Không kết nối bot live, không thanh toán hoặc trừ tiền thật.
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-brand-700">
          <button
            type="button"
            onClick={() => setDataMode('LOCAL_REAL_READ')}
            className="text-brand-700 hover:text-brand-900 underline font-medium"
          >
            Thử kết nối API thật
          </button>
          <span className="inline-flex items-center gap-1 bg-white/70 px-2 py-0.5 rounded border border-brand-200">
            <ShieldAlert className="w-3 h-3 text-amber-600" />
            payOS & SumiStore: Mock Fixtures
          </span>
        </div>
      </div>
    </aside>
  );
}
