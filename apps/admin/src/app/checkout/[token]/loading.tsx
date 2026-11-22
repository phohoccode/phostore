import React from 'react';
import { CheckoutPaymentSkeleton } from '@/components/checkout/checkout-skeletons';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export default function CheckoutPaymentLoading() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1">
        <CheckoutPaymentSkeleton />
      </main>
      <StorefrontFooter />
    </div>
  );
}
