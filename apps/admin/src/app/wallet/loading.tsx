import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { WalletLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function WalletLoading() {
  return (
    <AdminShell
      title="Ví Nhà Cung Cấp"
      subtitle="Số dư tài khoản ví đối tác SumiStore"
      isLoading={true}
    >
      <div className="space-y-6">
        <WalletLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
