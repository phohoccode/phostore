import React from 'react';
import { CartSkeleton } from '@/components/checkout/checkout-skeletons';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';

export default function CartLoading() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <main className="flex-1">
        <CartSkeleton />
      </main>
      <StorefrontFooter />
    </div>
  );
}
