import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { ProductDetailSkeleton } from '@/components/storefront/catalog-skeletons';

export default function ProductDetailLoading() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="flex-1 py-8 sm:py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <ProductDetailSkeleton />
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
