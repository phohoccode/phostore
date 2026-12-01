import React from 'react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { AnnouncementsPageSkeleton } from '@/components/announcements/announcements-skeleton';

export default function AnnouncementsLoading() {
  return (
    <div className="relative z-10 min-h-screen text-slate-900 dark:text-slate-100 flex flex-col font-sans bg-surface-bg dark:bg-slate-950">
      <CustomerHeader />
      <main className="relative overflow-hidden flex-1 w-full">
        <AnnouncementsPageSkeleton includeShell={false} />
      </main>
      <StorefrontFooter />
    </div>
  );
}
