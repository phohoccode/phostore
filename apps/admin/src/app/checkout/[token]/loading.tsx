import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export default function CheckoutPaymentLoading() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-8 animate-pulse">
          {/* Breadcrumb & Title */}
          <div>
            <div className="h-4 w-40 rounded bg-slate-200 mb-3" />
            <div className="h-8 w-64 rounded-lg bg-slate-200" />
            <div className="mt-2 h-4 w-48 rounded bg-slate-200" />
          </div>

          {/* Main Card Skeleton */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-10">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
              {/* QR Box Skeleton */}
              <div className="md:col-span-5 flex flex-col items-center space-y-4">
                <div className="h-64 w-64 rounded-2xl bg-slate-200" />
                <div className="h-8 w-44 rounded-xl bg-slate-200" />
              </div>

              {/* Details Skeleton */}
              <div className="md:col-span-7 space-y-5">
                <div className="h-5 w-48 rounded bg-slate-200" />
                <div className="h-8 w-60 rounded bg-slate-200" />
                <div className="h-40 rounded-2xl bg-slate-200" />
              </div>
            </div>
          </div>
        </div>
      </main>
      <StorefrontFooter />
    </div>
  );
}
