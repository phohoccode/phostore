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
    <div>
      {items.map((step, idx) => {
        const isDone = step.status === 'completed';
        const isFail = step.status === 'failed';
        const isCurr = step.status === 'current';
        const hasPrev = idx > 0;
        const hasNext = idx < items.length - 1;

        return (
          <div key={step.id ?? `${idx}-${step.time}`} className="relative flex items-stretch gap-2.5">
            {/* Fixed-width vertical rail column ensures every dot and line segment shares the exact same X axis */}
            <div className="relative w-4 shrink-0 flex justify-center">
              {hasPrev && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-[8px] w-0.5 bg-slate-200"
                />
              )}
              {hasNext && (
                <span
                  aria-hidden="true"
                  className="absolute top-[8px] bottom-0 w-0.5 bg-slate-200"
                />
              )}
              <span className="relative z-10 mt-[1px] flex items-center justify-center w-3.5 h-3.5 rounded-full bg-white shrink-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isDone
                      ? 'bg-emerald-500'
                      : isFail
                        ? 'bg-rose-500'
                        : isCurr
                          ? 'bg-amber-500 animate-pulse'
                          : 'bg-slate-300'
                  }`}
                />
              </span>
            </div>

            <div className={`flex-1 space-y-1 min-w-0 ${hasNext ? 'pb-4' : ''}`}>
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

