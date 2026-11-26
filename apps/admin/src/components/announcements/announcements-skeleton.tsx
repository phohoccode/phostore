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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-1">
          <div className="flex items-center gap-1.5 overflow-x-auto py-1">
            <div className="control-tab w-20 bg-slate-200 dark:bg-slate-800" />
            <div className="control-tab w-24 bg-slate-200/70 dark:bg-slate-800/70" />
            <div className="control-tab w-20 bg-slate-200/50 dark:bg-slate-800/50" />
            <div className="control-tab w-24 bg-slate-200/50 dark:bg-slate-800/50" />
          </div>

          <div className="control w-32 bg-slate-200/60 dark:bg-slate-800/60 self-start sm:self-auto" />
        </div>
      )}

      {/* 2. Flat Rows Container Skeleton */}
      <div className="rounded-none border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-2xs">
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
 * Full Page Skeleton for Next.js App Router loading.tsx
 */
export function AnnouncementsPageSkeleton() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 dark:text-slate-100 flex flex-col font-sans bg-surface-bg dark:bg-slate-950">
      {/* Header Mock */}
      <div className="h-16 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900" />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Breadcrumb & Title */}
        <div className="space-y-2">
          <div className="h-4 w-28 rounded-none bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-8 w-56 rounded-none bg-slate-200 dark:bg-slate-800 animate-pulse mt-2" />
          <div className="h-4 w-72 max-w-full rounded-none bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        </div>

        <AnnouncementsListSkeleton />
      </main>

      {/* Footer Mock */}
      <div className="h-40 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 mt-12" />
    </div>
  );
}
