'use client';

import React from 'react';
import { formatDateTimeVi } from '@/lib/formatters';

export interface OperationalTimelineItem {
  id?: string;
  label: string;
  time: string;
  status: 'completed' | 'current' | 'failed' | 'pending';
  note?: string | null;
  actor?: string | null;
  referenceHash?: string | null;
}

interface OperationalTimelineProps {
  items: OperationalTimelineItem[];
  emptyMessage?: string;
  timezoneLabel?: string;
}

export function formatTimelineTimestamp(isoOrText: string): string {
  if (!isoOrText) return '—';
  const parsed = Date.parse(isoOrText);
  if (Number.isFinite(parsed)) {
    return formatDateTimeVi(isoOrText);
  }
  return isoOrText;
}

export function OperationalTimeline({
  items,
  emptyMessage = 'Chưa có sự kiện xử lý.',
}: OperationalTimelineProps) {
  if (items.length === 0) {
    return <p className="text-xs text-slate-500">{emptyMessage}</p>;
  }

  return (
    <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
      {items.map((step, idx) => {
        const isDone = step.status === 'completed';
        const isFail = step.status === 'failed';
        const isCurr = step.status === 'current';

        return (
          <div key={step.id ?? `${idx}-${step.time}`} className="relative flex items-start gap-3">
            <div
              className={`absolute -left-5 mt-1 w-2.5 h-2.5 rounded-full ring-4 ring-white shrink-0 ${
                isDone
                  ? 'bg-emerald-500'
                  : isFail
                    ? 'bg-rose-500'
                    : isCurr
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-slate-300'
              }`}
            />
            <div className="flex-1 space-y-1 min-w-0">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={`font-semibold ${
                    isDone
                      ? 'text-slate-800'
                      : isFail
                        ? 'text-rose-700 font-bold'
                        : isCurr
                          ? 'text-amber-800 font-bold'
                          : 'text-slate-500'
                  }`}
                >
                  {step.label}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                  {formatTimelineTimestamp(step.time)}
                </span>
              </div>

              {step.actor && (
                <p className="text-[11px] text-slate-500">
                  Người thực hiện: <span className="font-mono text-slate-700">{step.actor}</span>
                </p>
              )}

              {step.note && (
                <p
                  className={`text-[11px] p-1.5 rounded-lg border ${
                    isFail
                      ? 'bg-rose-50 text-rose-700 border-rose-200 font-medium'
                      : isCurr
                        ? 'bg-amber-50 text-amber-800 border-amber-200 font-medium'
                        : 'bg-slate-50 text-slate-600 border-slate-100'
                  }`}
                >
                  {step.note}
                </p>
              )}

              {step.referenceHash && (
                <p className="text-[10px] text-slate-400 font-mono truncate" title={step.referenceHash}>
                  Mã đối chiếu (hash): {step.referenceHash.slice(0, 16)}…
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

