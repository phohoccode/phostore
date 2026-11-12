import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import {
  PageHeaderSkeleton,
  SettingsLoadingSkeleton,
  SettingsTabsSkeleton,
} from '@/components/LoadingSkeleton';

export default function SettingsLoading() {
  return (
    <AdminShell title="Cài đặt Hệ thống" isLoading={true}>
      <div className="max-w-6xl space-y-5 mx-auto">
        <PageHeaderSkeleton hasBadge actionWidths={['w-24']} />
        <SettingsTabsSkeleton activeTab="system" />
        <SettingsLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
