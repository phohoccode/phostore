import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import {
  CustomerWalletsLoadingSkeleton,
  PageHeaderSkeleton,
} from '@/components/LoadingSkeleton';

export default function CustomerWalletsLoading() {
  return (
    <AdminShell
      title="Ví khách hàng"
      subtitle="Quản lý yêu cầu nạp tiền, giao dịch, đối soát và hoàn tiền ví."
      isLoading={true}
    >
      <div className="space-y-6">
        <PageHeaderSkeleton actionWidths={[]} />
        <CustomerWalletsLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
