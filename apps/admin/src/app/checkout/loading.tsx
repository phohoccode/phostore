import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export default function CheckoutLoading() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8 animate-pulse">
          {/* Breadcrumb & Title */}
          <div>
            <div className="h-4 w-36 rounded bg-slate-200 mb-3" />
            <div className="h-8 w-64 rounded-lg bg-slate-200" />
            <div className="mt-2 h-4 w-52 rounded bg-slate-200" />
          </div>

          {/* Grid Layout */}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Left Column Skeleton */}
            <div className="lg:col-span-7 space-y-6">
              <div className="rounded-3xl border border-slate-200/90 bg-white p-6 space-y-4">
                <div className="h-4 w-32 rounded bg-slate-200" />
                <div className="flex gap-4">
                  <div className="h-16 w-16 rounded-2xl bg-slate-200 shrink-0" />
                  <div className="space-y-2 flex-1">
                    <div className="h-5 w-48 rounded bg-slate-200" />
                    <div className="h-4 w-32 rounded bg-slate-200" />
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200/90 bg-white p-6 space-y-4">
                <div className="h-5 w-40 rounded bg-slate-200" />
                <div className="grid grid-cols-2 gap-4">
                  <div className="h-14 rounded-xl bg-slate-200" />
                  <div className="h-14 rounded-xl bg-slate-200" />
                </div>
              </div>
            </div>

            {/* Right Column Skeleton */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl border border-slate-200/90 bg-white p-6 space-y-4">
                <div className="h-6 w-36 rounded bg-slate-200" />
                <div className="space-y-3 pt-2">
                  <div className="flex justify-between">
                    <div className="h-4 w-28 rounded bg-slate-200" />
                    <div className="h-4 w-16 rounded bg-slate-200" />
                  </div>
                  <div className="flex justify-between">
                    <div className="h-4 w-24 rounded bg-slate-200" />
                    <div className="h-4 w-12 rounded bg-slate-200" />
                  </div>
                  <div className="h-12 rounded-xl bg-slate-200 w-full mt-4" />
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
