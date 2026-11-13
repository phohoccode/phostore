import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export default function CartLoading() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8 animate-pulse">
          {/* Breadcrumb & Title */}
          <div>
            <div className="h-4 w-32 rounded bg-slate-200 mb-3" />
            <div className="h-8 w-60 rounded-lg bg-slate-200" />
            <div className="mt-2 h-4 w-44 rounded bg-slate-200" />
          </div>

          {/* Grid Layout */}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left Items Skeleton */}
            <div className="lg:col-span-8 space-y-4">
              <div className="rounded-3xl border border-slate-200/90 bg-white p-6 space-y-6">
                {[1, 2].map((i) => (
                  <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="h-14 w-14 rounded-2xl bg-slate-200 shrink-0" />
                      <div className="space-y-2">
                        <div className="h-4 w-48 rounded bg-slate-200" />
                        <div className="h-3 w-28 rounded bg-slate-200" />
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="h-8 w-24 rounded-xl bg-slate-200" />
                      <div className="h-6 w-20 rounded bg-slate-200" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Summary Skeleton */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-3xl border border-slate-200/90 bg-white p-6 space-y-4">
                <div className="h-6 w-36 rounded bg-slate-200" />
                <div className="space-y-3 pt-2">
                  <div className="flex justify-between">
                    <div className="h-4 w-24 rounded bg-slate-200" />
                    <div className="h-4 w-12 rounded bg-slate-200" />
                  </div>
                  <div className="flex justify-between">
                    <div className="h-4 w-28 rounded bg-slate-200" />
                    <div className="h-4 w-16 rounded bg-slate-200" />
                  </div>
                  <div className="h-10 rounded-xl bg-slate-200 w-full mt-4" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
      <StorefrontFooter />
    </div>
  );
}
