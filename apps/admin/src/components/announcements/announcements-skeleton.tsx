'use client';

import React from 'react';

/**
 * AnnouncementsListSkeleton
 * Matches the Linear Inbox flat rows layout.
 */
export function AnnouncementsListSkeleton({ showToolbar = true }: { showToolbar?: boolean }) {
  return (
    <div
      className="space-y-4 animate-pulse"
      aria-busy="true"
      aria-label="Đang tải danh sách thông báo"
    >
      {/* 1. Flat Filter Toolbar Skeleton */}
      {showToolbar && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none border-b border-slate-200/80 dark:border-slate-800">
          <div className="control-tab w-20 border-b-2 border-brand-500 bg-brand-50/50 dark:bg-brand-950/30 shrink-0" />
          <div className="control-tab w-24 bg-slate-200/60 dark:bg-slate-800/60 shrink-0" />
          <div className="control-tab w-20 bg-slate-200/40 dark:bg-slate-800/40 shrink-0" />
          <div className="control-tab w-24 bg-slate-200/40 dark:bg-slate-800/40 shrink-0" />
        </div>
      )}

      {/* 2. Flat Rows Container Skeleton */}
      <div className="rounded-none border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="py-3.5 sm:py-4 px-3.5 sm:px-5 flex items-start gap-3 sm:gap-4"
          >
            {/* Category Icon Skeleton */}
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-none bg-slate-200 dark:bg-slate-800 shrink-0" />

            {/* Main Content Skeleton */}
            <div className="flex-1 space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <div className="h-4 w-40 sm:w-60 rounded-none bg-slate-200 dark:bg-slate-700" />
                <div className="skeleton-badge w-16 bg-slate-200/60 dark:bg-slate-800" />
              </div>

              <div className="space-y-1.5 pt-0.5">
                <div className="h-3.5 w-full rounded-none bg-slate-100 dark:bg-slate-800" />
                <div className="h-3.5 w-4/5 rounded-none bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>

            {/* Right Meta Column Skeleton */}
            <div className="hidden sm:flex flex-col items-end gap-1.5 shrink-0 pt-0.5">
              <div className="h-3 w-16 rounded-none bg-slate-200/70 dark:bg-slate-800" />
              <div className="skeleton-badge w-14 bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Full Page Content Skeleton for Next.js App Router loading.tsx (`max-w-7xl` matching `announcements/page.tsx`)
 */
export function AnnouncementsPageSkeleton({ includeShell = true }: { includeShell?: boolean }) {
  const content = (
    <div className="relative z-[1] max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      {/* Breadcrumb & Title */}
      <div className="space-y-4">
        <div className="h-4 w-28 rounded-none bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-1 animate-pulse">
          <div className="space-y-2">
            <div className="h-8 w-44 rounded-none bg-slate-200 dark:bg-slate-800" />
            <div className="h-4 w-72 max-w-full rounded-none bg-slate-200/70 dark:bg-slate-800/70" />
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <div className="control w-36 bg-slate-200/70 dark:bg-slate-800" />
            <div className="control w-24 bg-slate-200/70 dark:bg-slate-800" />
          </div>
        </div>
      </div>

      <AnnouncementsListSkeleton />
    </div>
  );

  if (!includeShell) {
    return content;
  }

  return (
    <div className="relative z-10 min-h-screen text-slate-900 dark:text-slate-100 flex flex-col font-sans bg-surface-bg dark:bg-slate-950">
      <div className="h-16 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900" />
      <main className="flex-1 w-full">{content}</main>
      <div className="h-40 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 mt-12" />
    </div>
  );
}
