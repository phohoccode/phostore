import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { HomePageSkeleton } from '@/components/storefront/catalog-skeletons';

export default function HomeLoading() {
  return (
    <div className="min-h-screen bg-[#F9FAF9] text-slate-900 flex flex-col font-sans">
      <CustomerHeader />
      <HomePageSkeleton />
      <StorefrontFooter />
    </div>
  );
}
