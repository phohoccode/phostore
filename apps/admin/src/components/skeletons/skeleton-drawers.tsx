'use client';

import React from 'react';

export type DrawerSkeletonType =
  | 'order'
  | 'resolution'
  | 'customer'
  | 'fulfillment'
  | 'payment'
  | 'form';

export function DrawerHeaderSkeleton({ title }: { title?: string }) {
  return (
    <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/60 dark:bg-slate-800/50 shrink-0 animate-pulse">
      <div className="w-10 h-1 bg-slate-300 dark:bg-slate-600 rounded-none mx-auto mb-2.5 sm:hidden shrink-0" />
      <div className="flex items-center justify-between w-full">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            {title ? (
              <h3 className="text-base font-bold text-slate-800">{title}</h3>
            ) : (
              <div className="h-5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
            )}
            <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        </div>
        <div className="control-icon bg-slate-100 dark:bg-slate-800 shrink-0" />
      </div>
    </div>
  );
}

export function DrawerCardSkeleton({
  hasHeader = true,
  rows = 2,
  columns = 2,
}: {
  hasHeader?: boolean;
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none animate-pulse">
      {hasHeader && (
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
            <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="h-6 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
      )}
      <div
        className={`grid grid-cols-1 ${
          columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
        } gap-3 text-xs`}
      >
        {Array.from({ length: rows * columns }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DrawerTimelineSkeleton({ steps = 4 }: { steps?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded-none" />
        <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>
      <div>
        {Array.from({ length: steps }).map((_, i) => {
          const hasPrev = i > 0;
          const hasNext = i < steps - 1;
          return (
            <div key={i} className="relative flex items-stretch gap-2.5">
              <div className="relative w-4 shrink-0 flex justify-center">
                {hasPrev && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-[8px] w-0.5 bg-slate-200 dark:bg-slate-700"
                  />
                )}
                {hasNext && (
                  <span
                    aria-hidden="true"
                    className="absolute top-[8px] bottom-0 w-0.5 bg-slate-200 dark:bg-slate-700"
                  />
                )}
                <span className="relative z-10 mt-[1px] flex items-center justify-center w-3.5 h-3.5 rounded-none bg-white dark:bg-slate-900 shrink-0">
                  <span className="w-2.5 h-2.5 rounded-none bg-slate-200 dark:bg-slate-700" />
                </span>
              </div>
              <div className={`space-y-1.5 flex-1 ${hasNext ? 'pb-4' : ''}`}>
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  <div className="h-2.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </div>
                <div className="h-3 w-48 bg-slate-100 dark:bg-slate-800 rounded-none" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DrawerSummaryGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 text-xs">
      <div className="space-y-1.5">
        <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
        <div className="h-3.5 w-36 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>
      <div className="space-y-1.5">
        <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
        <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>
      <div className="space-y-1.5">
        <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
        <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>
      <div className="space-y-1.5">
        <div className="h-2.5 w-18 bg-slate-200 dark:bg-slate-700 rounded-none" />
        <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>
    </div>
  );
}

function OrderDrawerSkeletonBody() {
  return (
    <>
      <div className="rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
            <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
        </div>
        <DrawerSummaryGridSkeleton />
      </div>

      <div className="rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
          <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        </div>
      </div>

      <div className="rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
          <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        </div>
      </div>

      <DrawerTimelineSkeleton steps={4} />
    </>
  );
}

function ResolutionDrawerSkeletonBody() {
  return (
    <>
      <div className="rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-1.5">
            <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-36 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        </div>
      </div>

      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded-none pb-1" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {['Thanh toán', 'Mua nguồn', 'Giao hàng'].map((_, i) => (
            <div key={i} className="p-3 rounded-none bg-slate-50 dark:bg-slate-800/60 space-y-2">
              <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="skeleton-badge w-20 bg-slate-200 dark:bg-slate-700" />
              <div className="h-2.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
          ))}
        </div>
      </div>

      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
            <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        </div>
        <div className="p-3 rounded-none bg-slate-50 dark:bg-slate-800/60 border-l-2 border-slate-300 dark:border-slate-700 space-y-1.5">
          <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
      </div>

      <DrawerTimelineSkeleton steps={3} />
    </>
  );
}

function CustomerDrawerSkeletonBody() {
  return (
    <>
      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
          <div className="h-3.5 w-48 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs pt-1">
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-18 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        </div>
      </div>

      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
          <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          {['Tổng chi tiêu', 'Tổng đơn hàng', 'Đơn thành công'].map((_, i) => (
            <div key={i} className="p-3 rounded-none bg-slate-50 dark:bg-slate-800/60 space-y-2">
              <div className="h-2.5 w-18 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="h-5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="h-2 w-12 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
            <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="h-3 w-16 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between py-3">
              <div className="space-y-1">
                <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
                <div className="h-2.5 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
              </div>
              <div className="space-y-1 text-right">
                <div className="h-3.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none ml-auto" />
                <div className="skeleton-badge w-16 bg-slate-100 dark:bg-slate-800 ml-auto" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function FulfillmentDrawerSkeletonBody() {
  return (
    <>
      <div className="p-3.5 rounded-none bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
          <div className="h-3.5 w-52 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="h-3 w-4/5 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>

      <div className="rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3.5 bg-white/70 dark:bg-slate-900/70 shadow-none">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
            <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
        </div>
        <DrawerSummaryGridSkeleton />
      </div>

      <div className="rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 bg-white/70 dark:bg-slate-900/70 shadow-none">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
          <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
        </div>
      </div>

      <DrawerTimelineSkeleton steps={4} />
    </>
  );
}

function PaymentDrawerSkeletonBody() {
  return (
    <>
      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3.5">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
            <div className="h-3.5 w-44 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
        </div>
        <DrawerSummaryGridSkeleton />
      </div>

      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="w-4 h-4 rounded-none bg-slate-200 dark:bg-slate-700" />
          <div className="h-3.5 w-48 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between py-2.5">
            <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="flex items-center justify-between py-2.5">
            <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      </div>

      <DrawerTimelineSkeleton steps={4} />
    </>
  );
}

function FormDrawerSkeletonBody() {
  return (
    <>
      <div className="p-3.5 rounded-none bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="h-3 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
        </div>
        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="h-3 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-3.5 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-2.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
      </div>

      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="space-y-1.5">
          <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="form-field w-full bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="p-3 rounded-none bg-slate-50 dark:bg-slate-800/60 space-y-1">
            <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
          <div className="p-3 rounded-none bg-slate-50 dark:bg-slate-800/60 space-y-1">
            <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>
        </div>
      </div>

      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <div className="space-y-1.5">
          <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="form-field w-full bg-slate-100 dark:bg-slate-800" />
        </div>
        <div className="space-y-1.5">
          <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="form-textarea min-h-[160px] w-full bg-slate-100 dark:bg-slate-800" />
        </div>
      </div>

      <div className="p-3.5 rounded-none bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="space-y-1">
          <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-2.5 w-40 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="w-12 h-6 bg-slate-200 dark:bg-slate-700 rounded-none" />
      </div>
    </>
  );
}

export function DrawerDetailLoadingSkeleton({
  type = 'order',
  className = '',
}: {
  type?: DrawerSkeletonType;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label="Đang tải dữ liệu chi tiết"
      className={`space-y-5 animate-pulse ${className}`}
    >
      <span className="sr-only">Đang tải dữ liệu chi tiết...</span>

      {type === 'order' && <OrderDrawerSkeletonBody />}
      {type === 'resolution' && <ResolutionDrawerSkeletonBody />}
      {type === 'customer' && <CustomerDrawerSkeletonBody />}
      {type === 'fulfillment' && <FulfillmentDrawerSkeletonBody />}
      {type === 'payment' && <PaymentDrawerSkeletonBody />}
      {type === 'form' && <FormDrawerSkeletonBody />}
    </div>
  );
}
