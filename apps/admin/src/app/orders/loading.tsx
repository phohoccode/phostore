import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { OrdersLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function OrdersLoading() {
  return (
    <AdminShell
      title="Đơn hàng"
      subtitle="Quản lý và đối soát đơn hàng từ bot Telegram"
      isLoading={true}
    >
      <div className="space-y-6">
        <OrdersLoadingSkeleton rows={8} />
      </div>
    </AdminShell>
  );
}
