'use client';

import React from 'react';

export function CustomerOrderSkeleton() {
  return (
    <div className="space-y-4 sm:space-y-5 animate-pulse" aria-busy="true" aria-label="Đang tải thông tin đơn hàng">
      {/* Banner Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="space-y-1.5">
            <div className="h-5 w-36 bg-slate-200 rounded-md" />
            <div className="h-3.5 w-44 bg-slate-100 rounded-md" />
          </div>
          <div className="h-6 w-24 bg-slate-200 rounded-full" />
        </div>

        {/* 3 Step Track Skeleton */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="flex flex-col items-center space-y-1.5">
            <div className="w-7 h-7 rounded-full bg-slate-200" />
            <div className="h-3 w-16 bg-slate-200 rounded" />
          </div>
          <div className="flex flex-col items-center space-y-1.5">
            <div className="w-7 h-7 rounded-full bg-slate-200" />
            <div className="h-3 w-20 bg-slate-200 rounded" />
          </div>
          <div className="flex flex-col items-center space-y-1.5">
            <div className="w-7 h-7 rounded-full bg-slate-200" />
            <div className="h-3 w-14 bg-slate-200 rounded" />
          </div>
        </div>

        <div className="h-10 bg-slate-50 border border-slate-100 rounded-xl" />
      </div>

      {/* ZIP Delivery Card Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <div className="h-4 w-36 bg-slate-200 rounded" />
          <div className="h-4 w-16 bg-slate-100 rounded" />
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-200 shrink-0" />
            <div className="space-y-1.5">
              <div className="h-4 w-40 bg-slate-200 rounded" />
              <div className="h-3 w-56 bg-slate-100 rounded" />
            </div>
          </div>
        </div>
        <div className="h-11 bg-slate-200 rounded-xl" />
      </div>

      {/* Order Summary Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-4">
        <div className="h-4 w-36 bg-slate-200 rounded pb-1" />
        <div className="space-y-2">
          <div className="h-4 w-full bg-slate-200 rounded" />
          <div className="h-4 w-3/4 bg-slate-200 rounded" />
          <div className="h-3 w-40 bg-slate-100 rounded" />
        </div>
        <div className="h-14 bg-slate-50 rounded-xl border border-slate-100" />
      </div>

      {/* Product Info Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-3">
        <div className="h-4 w-44 bg-slate-200 rounded pb-1" />
        <div className="h-12 bg-slate-50 rounded-xl border border-slate-100" />
        <div className="h-12 bg-slate-50 rounded-xl border border-slate-100" />
      </div>
    </div>
  );
}

