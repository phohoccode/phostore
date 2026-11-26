import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeaderSkeleton, WalletLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function WalletLoading() {
  return (
    <AdminShell title="Ví nhà cung cấp" isLoading={true}>
      <div className="space-y-6">
        <div>
          <PageHeaderSkeleton actionWidths={[]} />
          <div className="h-3.5 w-60 bg-slate-100 dark:bg-slate-800 rounded-none mt-1 animate-pulse" />
        </div>
        <WalletLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
