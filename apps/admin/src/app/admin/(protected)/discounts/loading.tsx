import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeaderSkeleton, DiscountsLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function DiscountsLoading() {
  return (
    <AdminShell title="Mã giảm giá" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton actionWidths={['w-24', 'w-32']} />
        <DiscountsLoadingSkeleton rows={8} />
      </div>
    </AdminShell>
  );
}
