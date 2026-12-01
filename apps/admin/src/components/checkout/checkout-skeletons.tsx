import React from 'react';

export function CartSkeleton() {
  return (
    <div
      className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans"
      role="status"
      aria-busy="true"
      aria-label="Đang tải giỏ hàng"
    >
      {/* Flat Header Skeleton */}
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <div className="h-4 w-32 rounded-none bg-slate-200 animate-pulse" />
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div className="space-y-2">
            <div className="h-8 w-60 rounded-none bg-slate-200 animate-pulse" />
            <div className="h-4 w-44 rounded-none bg-slate-200 animate-pulse" />
          </div>
          <div className="control w-36 bg-slate-100 animate-pulse self-start sm:self-auto" />
        </div>
      </div>

      {/* Grid Layout: Strictly Flat */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left Items Skeleton - Flat List */}
        <div className="lg:col-span-8 space-y-6">
          <div className="divide-y divide-slate-200/80 animate-pulse">
            {[1, 2].map((i) => (
              <div key={i} className="py-5 first:pt-0 last:pb-0 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 flex-1 min-w-0">
                    <div className="h-10 w-10 rounded-none bg-slate-200 shrink-0" />
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="h-3.5 w-20 rounded-none bg-slate-200" />
                      <div className="h-5 w-48 max-w-full sm:w-72 rounded-none bg-slate-200" />
                      <div className="h-3.5 w-32 rounded-none bg-slate-200" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                    <div className="flex shrink-0 items-center rounded-[var(--control-radius)] bg-slate-100 ring-1 ring-inset ring-slate-200">
                      <div className="control-icon-compact" />
                      <div className="w-8" />
                      <div className="control-icon-compact" />
                    </div>
                    <div className="h-6 w-24 min-w-0 rounded-none bg-slate-200" />
                    <div className="control-icon-compact bg-slate-100" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Summary Skeleton - Flat Column */}
        <div className="lg:col-span-4 space-y-5 lg:border-l lg:border-slate-200/80 lg:pl-8 animate-pulse">
          <div className="border-b border-slate-200/80 pb-3">
            <div className="h-5 w-36 rounded-none bg-slate-200" />
          </div>
          <div className="space-y-3 pt-1">
            <div className="flex justify-between">
              <div className="h-4 w-28 rounded-none bg-slate-200" />
              <div className="h-4 w-10 rounded-none bg-slate-200" />
            </div>
            <div className="flex justify-between">
              <div className="h-4 w-24 rounded-none bg-slate-200" />
              <div className="h-4 w-10 rounded-none bg-slate-200" />
            </div>
            <div className="flex justify-between">
              <div className="h-4 w-32 rounded-none bg-slate-200" />
              <div className="h-4 w-20 rounded-none bg-slate-200" />
            </div>
            <div className="pt-3 border-t border-slate-200/80 flex justify-between items-baseline">
              <div className="h-5 w-36 rounded-none bg-slate-200" />
              <div className="h-7 w-28 rounded-none bg-slate-200" />
            </div>
            <div className="control-large bg-slate-200 w-full mt-4" />
            <div className="control-large bg-slate-100 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CheckoutFormSkeleton() {
  return (
    <div
      className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải thông tin thanh toán"
    >
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <div className="h-4 w-40 rounded-none bg-slate-200" />
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="space-y-2">
            <div className="h-8 w-64 max-w-full rounded-none bg-slate-200" />
            <div className="h-4 w-48 rounded-none bg-slate-100" />
          </div>
          <div className="skeleton-badge w-36 bg-slate-100" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 divide-y divide-slate-200/80">
          <div className="pb-6 space-y-4">
            <div className="h-4 w-36 rounded-none bg-slate-200" />
            <div className="flex items-start gap-4">
              <div className="h-14 w-14 shrink-0 rounded-none bg-slate-100" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="skeleton-badge w-24 bg-slate-100" />
                <div className="h-5 w-56 max-w-full rounded-none bg-slate-200" />
                <div className="h-4 w-40 max-w-full rounded-none bg-slate-100" />
              </div>
            </div>
          </div>
          <div className="py-6 space-y-3">
            <div className="h-4 w-36 rounded-none bg-slate-200" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 rounded-none bg-slate-100" />
                <div className="h-4 w-44 rounded-none bg-slate-200" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 rounded-none bg-slate-100" />
                <div className="h-4 w-32 rounded-none bg-slate-200" />
              </div>
            </div>
            <div className="h-3 w-full max-w-md rounded-none bg-slate-100 pt-1" />
          </div>
          <div className="pt-6 space-y-3">
            <div className="h-4 w-40 rounded-none bg-slate-200" />
            {[0, 1].map((option) => (
              <div
                key={option}
                className="flex items-start gap-3.5 rounded-none border border-slate-200 bg-white p-3.5"
              >
                <div className="h-[var(--form-choice-size)] w-[var(--form-choice-size)] mt-1 shrink-0 rounded-none bg-slate-200" />
                <div className="space-y-2">
                  <div className="h-4 w-28 rounded-none bg-slate-200" />
                  <div className="h-3 w-36 rounded-none bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-5 space-y-5 lg:border-l lg:border-slate-200/80 lg:pl-8">
          <div className="border-b border-slate-200/80 pb-3">
            <div className="h-5 w-36 rounded-none bg-slate-200" />
          </div>
          <div className="flex items-center gap-2">
            <div className="form-field flex-1 bg-slate-100" />
            <div className="control w-24 bg-slate-100" />
          </div>
          <div className="space-y-3 pt-2">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center justify-between">
                <div className="h-4 w-28 rounded-none bg-slate-100" />
                <div className="h-4 w-16 rounded-none bg-slate-200" />
              </div>
            ))}
            <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between gap-2">
              <div className="space-y-1">
                <div className="h-4 w-36 rounded-none bg-slate-200" />
                <div className="h-3 w-44 rounded-none bg-slate-100" />
              </div>
              <div className="h-7 w-28 rounded-none bg-slate-200" />
            </div>
          </div>
          <div className="control-large w-full bg-slate-200" />
        </div>
      </div>
    </div>
  );
}

export function CheckoutPaymentSkeleton() {
  return (
    <div
      className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans"
      role="status"
      aria-busy="true"
      aria-label="Đang tải mã thanh toán"
    >
      {/* Breadcrumb Skeleton */}
      <div className="flex items-center gap-2">
        <div className="h-3.5 w-16 rounded-none bg-slate-200 animate-pulse" />
        <span className="text-slate-300">/</span>
        <div className="h-3.5 w-16 rounded-none bg-slate-200 animate-pulse" />
        <span className="text-slate-300">/</span>
        <div className="h-3.5 w-32 rounded-none bg-slate-200 animate-pulse" />
      </div>

      {/* Title Skeleton */}
      <div className="space-y-2 border-b border-slate-100 pb-5">
        <div className="h-8 w-64 rounded-none bg-slate-200 animate-pulse" />
        <div className="h-4 w-48 rounded-none bg-slate-100 animate-pulse" />
      </div>

      {/* Split Layout Skeleton - Flat */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        <div className="md:col-span-5 space-y-4 flex flex-col items-center">
          <div className="w-56 max-w-full aspect-square rounded-none bg-slate-200 animate-pulse" />
          <div className="h-4 w-40 rounded-none bg-slate-200 animate-pulse" />
          <div className="control w-full bg-slate-100 animate-pulse" />
        </div>
        <div className="md:col-span-7 space-y-4 md:border-l md:border-slate-200/80 md:pl-8">
          <div className="h-4 w-40 rounded-none bg-slate-200 animate-pulse" />
          <div className="h-6 w-64 max-w-full rounded-none bg-slate-200 animate-pulse" />
          <div className="h-20 w-full rounded-none bg-slate-100 animate-pulse" />
          <div className="h-20 w-full rounded-none bg-slate-100 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
