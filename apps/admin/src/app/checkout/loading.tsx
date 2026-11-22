import React from 'react';
import { CheckoutFormSkeleton } from '@/components/checkout/checkout-skeletons';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export default function CheckoutLoading() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1">
        <CheckoutFormSkeleton />
      </main>
      <StorefrontFooter />
    </div>
  );
}