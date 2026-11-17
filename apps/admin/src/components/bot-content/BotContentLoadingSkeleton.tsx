'use client';

import React from 'react';

export function BotContentLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Đang tải cấu hình nội dung bot">
      {/* Sync Card Skeleton */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 dark:bg-slate-900 dark:border-slate-800">
        <div className="space-y-2 flex-1 min-w-0">
          <div className="h-5 w-48 max-w-full bg-slate-200 dark:bg-slate-700 rounded-md" />
          <div className="h-3.5 w-80 max-w-full bg-slate-100 dark:bg-slate-800 rounded" />
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="h-5 w-24 bg-slate-100 dark:bg-slate-800 rounded-full" />
            <div className="h-4 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
          </div>
        </div>
        <div className="h-10 w-36 bg-slate-200 dark:bg-slate-700 rounded-xl shrink-0" />
      </div>

      {/* Tabs Skeleton */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-9 w-32 sm:w-36 bg-slate-200 dark:bg-slate-700 rounded-t-xl shrink-0" />
          <div className="h-9 w-36 sm:w-44 bg-slate-100 dark:bg-slate-800 rounded-t-xl shrink-0" />
        </div>
        <div className="w-7 h-7 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shrink-0" />
      </div>

      {/* Section Info Header Card Skeleton (matches BotCommandsSection header) */}
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle space-y-1.5 dark:bg-slate-900 dark:border-slate-800">
          <div className="h-4 w-56 bg-slate-200 dark:bg-slate-700 rounded" />
          <div className="h-3 w-72 max-w-full bg-slate-100 dark:bg-slate-800 rounded" />
        </div>

        {/* Fields List Skeleton */}
        <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle divide-y divide-slate-100 overflow-hidden dark:bg-slate-900 dark:border-slate-800 dark:divide-slate-800">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="w-full md:w-56 shrink-0 space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-24 bg-slate-200 dark:bg-slate-700 rounded-lg" />
                  <div className="h-5 w-16 bg-slate-100 dark:bg-slate-800 rounded-full" />
                </div>
              </div>
              <div className="flex-1 h-9 bg-slate-50 border border-slate-200/80 rounded-xl dark:bg-slate-800 dark:border-slate-700" />
              <div className="flex items-center gap-2 shrink-0">
                <div className="h-8 w-20 bg-slate-100 dark:bg-slate-800 rounded-lg" />
                <div className="h-8 w-8 bg-slate-100 dark:bg-slate-800 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
