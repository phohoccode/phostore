import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { FulfillmentLoadingSkeleton, PageHeaderSkeleton } from '@/components/LoadingSkeleton';

export default function FulfillmentLoading() {
  return (
    <AdminShell title="Vận hành" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton actionWidths={['w-24']} />
        <FulfillmentLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
