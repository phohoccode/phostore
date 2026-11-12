import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { DashboardLoadingSkeleton, PageHeaderSkeleton } from '@/components/LoadingSkeleton';

export default function DashboardLoading() {
  return (
    <AdminShell title="Tổng quan" isLoading={true}>
      <div className="space-y-6">
        <PageHeaderSkeleton actionWidths={['w-24']} />
        <DashboardLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
