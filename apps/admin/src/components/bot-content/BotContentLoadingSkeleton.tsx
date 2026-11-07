'use client';

import React from 'react';

export function BotContentLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Đang tải cấu hình nội dung bot">
      {/* Sync Card Skeleton */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <div className="h-5 w-48 bg-slate-200 rounded-md" />
          <div className="h-3.5 w-80 bg-slate-100 rounded" />
          <div className="flex items-center gap-2 pt-1">
            <div className="h-5 w-24 bg-slate-100 rounded-full" />
            <div className="h-4 w-32 bg-slate-100 rounded" />
          </div>
        </div>
        <div className="h-10 w-36 bg-slate-200 rounded-xl shrink-0" />
      </div>

      {/* Tabs Skeleton */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <div className="h-9 w-32 bg-slate-200 rounded-xl" />
        <div className="h-9 w-36 bg-slate-100 rounded-xl" />
      </div>

      {/* Fields List Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle divide-y divide-slate-100 overflow-hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="h-4 w-40 bg-slate-200 rounded" />
                <div className="h-3 w-56 bg-slate-100 rounded" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-6 w-20 bg-slate-100 rounded-full" />
                <div className="h-7 w-16 bg-slate-100 rounded-lg" />
              </div>
            </div>
            <div className="h-12 w-full bg-slate-50 border border-slate-100 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

