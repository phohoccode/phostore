'use client';

import React from 'react';

/**
 * AnnouncementsListSkeleton
 * Matches the announcement cards and optional filter toolbar.
 */
export function AnnouncementsListSkeleton({ showToolbar = true }: { showToolbar?: boolean }) {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Đang tải danh sách thông báo">
      {/* 1. Flat Filter Toolbar Skeleton */}
      {showToolbar && <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-1">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
          <div className="h-7 w-20 rounded-lg bg-slate-200" />
          <div className="h-7 w-24 rounded-lg bg-slate-200/60" />
        </div>

        <div className="h-8 w-36 rounded-xl border border-slate-200 bg-white" />
      </div>

      {/* 2. Flat List Header */}
      <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
        <div className="h-4 w-44 rounded bg-slate-200" />
        <div className="h-4 w-16 rounded bg-slate-200" />
      </div>

      </>}
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
            {/* Meta Row: Badge + Date + Status */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-5 w-20 rounded-full bg-slate-200" />
                <div className="h-4 w-28 rounded bg-slate-200/80" />
              </div>
              <div className="h-5 w-16 rounded-full bg-slate-200" />
            </div>

            {/* Title */}
            <div className="h-5 w-3/4 rounded-md bg-slate-200" />

            {/* Body Lines */}
            <div className="space-y-2 pt-1">
              <div className="h-3.5 w-full rounded bg-slate-200/80" />
              <div className="h-3.5 w-5/6 rounded bg-slate-200/80" />
              <div className="h-3.5 w-2/3 rounded bg-slate-200/60" />
            </div>

            {/* CTA button placeholder */}
            <div className="pt-1">
              <div className="h-7 w-28 rounded-xl bg-slate-200/70" />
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
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans bg-surface-bg">
      {/* Header Mock */}
      <div className="h-16 border-b border-slate-200/80 bg-white" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Breadcrumb & Title */}
        <div className="space-y-2">
          <div className="h-4 w-32 rounded bg-slate-200 animate-pulse" />
          <div className="h-8 w-64 rounded-lg bg-slate-200 animate-pulse mt-2" />
          <div className="h-4 w-96 max-w-full rounded bg-slate-200/70 animate-pulse" />
        </div>

        <AnnouncementsListSkeleton />
      </main>

      {/* Footer Mock */}
      <div className="h-40 border-t border-slate-200/80 bg-white mt-12" />
    </div>
  );
}
