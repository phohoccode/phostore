import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeaderSkeleton, WalletLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function WalletLoading() {
  return (
    <AdminShell title="Ví đối tác" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton actionWidths={['w-36']} />
        <WalletLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
