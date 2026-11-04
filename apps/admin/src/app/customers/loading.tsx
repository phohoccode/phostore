import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { CustomersLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function CustomersLoading() {
  return (
    <AdminShell
      title="Khách hàng"
      subtitle="Danh sách khách hàng tương tác qua bot Telegram"
      isLoading={true}
    >
      <div className="space-y-6">
        <CustomersLoadingSkeleton rows={8} />
      </div>
    </AdminShell>
  );
}
