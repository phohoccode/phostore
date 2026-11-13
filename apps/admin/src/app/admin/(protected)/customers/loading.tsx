import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import {
  CustomersLoadingSkeleton,
  CustomersSearchBarSkeleton,
  PageHeaderSkeleton,
} from '@/components/LoadingSkeleton';

export default function CustomersLoading() {
  return (
    <AdminShell title="Khách hàng" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton actionWidths={['w-24']} />
        <CustomersSearchBarSkeleton />
        <CustomersLoadingSkeleton rows={8} />
      </div>
    </AdminShell>
  );
}
