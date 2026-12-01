import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { DashboardLoadingSkeleton, PageHeaderSkeleton } from '@/components/LoadingSkeleton';

export default function AdminLoading() {
  return (
    <AdminShell title="Tổng quan" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton hasBadge actionWidths={['w-32', 'w-24']} />
        <DashboardLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
