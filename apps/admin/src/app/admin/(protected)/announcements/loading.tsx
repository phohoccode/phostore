import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeaderSkeleton, AnnouncementsAdminLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function AnnouncementsAdminLoading() {
  return (
    <AdminShell title="Thông báo" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton actionWidths={['w-24', 'w-36']} />
        <AnnouncementsAdminLoadingSkeleton rows={8} />
      </div>
    </AdminShell>
  );
}
