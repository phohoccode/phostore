import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { ProductDetailSkeleton } from '@/components/storefront/catalog-skeletons';

export default function ProductDetailLoading() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans bg-white">
      <CustomerHeader />

      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 sm:py-8">
          <ProductDetailSkeleton />
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
