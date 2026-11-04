import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { FulfillmentLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function FulfillmentLoading() {
  return (
    <AdminShell
      title="Mua hàng SumiStore & Giao tin Bot"
      subtitle="Quản lý chu trình mua sỉ đối tác và gửi mã thẻ qua Telegram"
      isLoading={true}
    >
      <div className="space-y-6">
        <FulfillmentLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
