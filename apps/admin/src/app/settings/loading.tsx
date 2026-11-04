import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { SettingsLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function SettingsLoading() {
  return (
    <AdminShell
      title="Cài đặt Hệ thống"
      subtitle="Tham số vận hành và cờ kiểm soát hoạt động hệ thống"
      isLoading={true}
    >
      <div className="max-w-4xl space-y-6">
        <SettingsLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
