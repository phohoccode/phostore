import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export default function CartLoading() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
          {/* Flat Header Skeleton */}
          <div className="border-b border-slate-200/80 pb-5 space-y-3">
            <div className="h-4 w-32 rounded bg-slate-200 animate-pulse" />
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <div className="space-y-2">
                <div className="h-8 w-60 rounded-lg bg-slate-200 animate-pulse" />
                <div className="h-4 w-44 rounded bg-slate-200 animate-pulse" />
              </div>
              <div className="h-8 w-36 rounded-xl bg-slate-100 animate-pulse self-start sm:self-auto" />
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
                        <div className="h-10 w-10 rounded-xl bg-slate-200 shrink-0" />
                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="h-3.5 w-20 rounded bg-slate-200" />
                          <div className="h-5 w-48 sm:w-72 rounded bg-slate-200" />
                          <div className="h-3.5 w-32 rounded bg-slate-200" />
                        </div>
                      </div>
                      <div className="flex items-center gap-4 self-end sm:self-center shrink-0">
                        <div className="h-9 w-24 rounded-xl bg-slate-100" />
                        <div className="h-6 w-24 rounded bg-slate-200" />
                        <div className="h-8 w-8 rounded-lg bg-slate-100" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Summary Skeleton - Flat Column */}
            <div className="lg:col-span-4 space-y-5 lg:border-l lg:border-slate-200/80 lg:pl-8 animate-pulse">
              <div className="border-b border-slate-200/80 pb-3">
                <div className="h-5 w-36 rounded bg-slate-200" />
              </div>
              <div className="space-y-3 pt-1">
                <div className="flex justify-between">
                  <div className="h-4 w-28 rounded bg-slate-200" />
                  <div className="h-4 w-10 rounded bg-slate-200" />
                </div>
                <div className="flex justify-between">
                  <div className="h-4 w-24 rounded bg-slate-200" />
                  <div className="h-4 w-10 rounded bg-slate-200" />
                </div>
                <div className="flex justify-between">
                  <div className="h-4 w-32 rounded bg-slate-200" />
                  <div className="h-4 w-20 rounded bg-slate-200" />
                </div>
                <div className="pt-3 border-t border-slate-200/80 flex justify-between items-baseline">
                  <div className="h-5 w-36 rounded bg-slate-200" />
                  <div className="h-7 w-28 rounded bg-slate-200" />
                </div>
                <div className="h-11 rounded-xl bg-slate-200 w-full mt-4" />
                <div className="h-10 rounded-xl bg-slate-100 w-full" />
              </div>
            </div>
          </div>
        </div>
      </main>
      <StorefrontFooter />
    </div>
  );
}
