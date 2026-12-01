import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { CatalogPageSkeleton } from '@/components/storefront/catalog-skeletons';

export default function ProductsLoading() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans">
      <CustomerHeader />

      <main className="relative overflow-hidden flex-1 py-8 sm:py-12 bg-surface-bg">
        <div className="relative z-[1] mx-auto max-w-7xl px-4 sm:px-6">
          <CatalogPageSkeleton />
        </div>
      </main>

      <StorefrontFooter />
    </div>
  );
}
