import React from 'react';
import { CustomerHeader } from '@/components/customer/CustomerHeader';
import { CustomerOrderSkeleton } from '@/components/customer/CustomerOrderSkeleton';

export default function CustomerOrderLoading() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased text-slate-800">
      <CustomerHeader />
      <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
        <CustomerOrderSkeleton />
      </main>
    </div>
  );
}

