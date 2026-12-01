import React from 'react';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { CustomerOrderSkeleton } from '@/components/customer/CustomerOrderSkeleton';

export default function CustomerOrderLoading() {
  return (
    <div className="relative z-10 min-h-screen flex flex-col antialiased text-slate-800">
      <CustomerHeader />
      <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:py-8 sm:px-6 space-y-4">
        <div className="rounded-none border border-slate-200/90 bg-white p-5 sm:p-7 space-y-6">
          <CustomerOrderSkeleton />
        </div>
      </main>
    </div>
  );
}
