import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { OrdersLoadingSkeleton, PageHeaderSkeleton } from '@/components/LoadingSkeleton';

export default function OrdersLoading() {
  return (
    <AdminShell title="Đơn hàng" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton actionWidths={['w-24']} />
        <OrdersLoadingSkeleton rows={8} />
      </div>
    </AdminShell>
  );
}
