'use client';

import React, { useEffect, useState } from 'react';
import { Clock, RefreshCw } from 'lucide-react';

function formatCountdown(remainingMs: number): { hours: string; minutes: string; seconds: string } {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    hours: pad(hours),
    minutes: pad(minutes),
    seconds: pad(seconds),
  };
}

export function MaintenanceCountdown({
  expectedEndAt,
  formattedTargetTime,
}: {
  expectedEndAt: string | null;
  formattedTargetTime: string | null;
}) {
  const [remainingMs, setRemainingMs] = useState<number | null>(() => {
    if (!expectedEndAt) return null;
    const target = Date.parse(expectedEndAt);
    return Number.isFinite(target) ? target - Date.now() : null;
  });

  useEffect(() => {
    if (!expectedEndAt) {
      setRemainingMs(null);
      return;
    }
    const target = Date.parse(expectedEndAt);
    if (!Number.isFinite(target)) {
      setRemainingMs(null);
      return;
    }
    const update = () => setRemainingMs(target - Date.now());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expectedEndAt]);

  return (
    <div className="space-y-4">
      {expectedEndAt && formattedTargetTime && (
        <div className="rounded-none border border-slate-200 bg-slate-50/80 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Clock className="w-4 h-4 text-brand-600 shrink-0" />
              <span>Thời gian dự kiến hoạt động trở lại</span>
            </span>
            <span className="font-bold text-slate-900 tabular-nums">{formattedTargetTime}</span>
          </div>

          {remainingMs !== null && remainingMs > 0 ? (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {(() => {
                const parts = formatCountdown(remainingMs);
                return [
                  { label: 'Giờ', value: parts.hours },
                  { label: 'Phút', value: parts.minutes },
                  { label: 'Giây', value: parts.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="rounded-none border border-slate-200 bg-white py-2 px-3 text-center"
                  >
                    <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums leading-tight">
                      {unit.value}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium">{unit.label}</div>
                  </div>
                ));
              })()}
            </div>
          ) : (
            <p className="text-xs text-slate-600 leading-relaxed">
              Hệ thống đang hoàn tất bước kiểm tra cuối cùng trước khi mở lại. Quý khách vui lòng
              nhấn <strong>Tải lại trang</strong> sau ít phút.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="control px-4 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Tải lại trang</span>
        </button>
      </div>
    </div>
  );
}
