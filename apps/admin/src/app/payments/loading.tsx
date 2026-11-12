import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeaderSkeleton, PaymentsLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function PaymentsLoading() {
  return (
    <AdminShell title="Thanh toán" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton actionWidths={['w-24']} />
        <PaymentsLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
