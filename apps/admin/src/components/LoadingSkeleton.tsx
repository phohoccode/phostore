'use client';

import React from 'react';

export function LoadingSkeletonCard() {
  return (
    <div className="rounded-2xl p-5 border border-slate-200/80 bg-white shadow-subtle animate-pulse">
      <div className="flex justify-between items-start">
        <div className="space-y-2.5">
          <div className="h-3.5 w-24 bg-slate-200 rounded-md" />
          <div className="h-7 w-36 bg-slate-200 rounded-lg" />
        </div>
        <div className="w-10 h-10 rounded-xl bg-slate-100" />
      </div>
      <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between">
        <div className="h-3 w-28 bg-slate-100 rounded" />
        <div className="h-3 w-16 bg-slate-100 rounded" />
      </div>
    </div>
  );
}

export function LoadingSkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden p-4 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
        <div className="h-9 w-48 bg-slate-100 rounded-xl animate-pulse" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between py-2.5 border-b border-slate-50 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-slate-100" />
            <div className="space-y-1.5">
              <div className="h-4 w-44 bg-slate-200 rounded" />
              <div className="h-3 w-28 bg-slate-100 rounded" />
            </div>
          </div>
          <div className="h-6 w-24 bg-slate-100 rounded-full" />
          <div className="h-4 w-20 bg-slate-200 rounded" />
          <div className="h-8 w-16 bg-slate-100 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

