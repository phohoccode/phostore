import React from 'react';

/**
 * Dedicated loading boundary for /maintenance so Next.js App Router NEVER falls back
 * to the root app/loading.tsx (HomeLoading with CustomerHeader + HomePageSkeleton + Footer).
 */
export default function MaintenanceLoading() {
  return (
    <div className="min-h-screen bg-surface-bg text-slate-900 flex items-center justify-center px-4 sm:px-6 py-10 font-sans">
      <div className="w-full max-w-2xl rounded-none border border-slate-200/90 bg-white p-6 sm:p-8 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="h-9 w-36 bg-slate-100 animate-pulse" />
          <div className="h-6 w-28 bg-amber-100/70 animate-pulse" />
        </div>
        <div className="h-8 w-3/4 bg-slate-100 animate-pulse" />
        <div className="space-y-2">
          <div className="h-4 w-full bg-slate-100 animate-pulse" />
          <div className="h-4 w-5/6 bg-slate-100 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
