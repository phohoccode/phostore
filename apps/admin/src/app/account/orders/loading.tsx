import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { OrdersListSkeleton } from '@/components/customer-auth/account-skeletons';

export default function OrdersLoading() {
  return (
    <AccountShell
      title="Lịch sử đơn hàng"
      description="Quản lý và tra cứu toàn bộ đơn hàng hợp nhất giữa Website PhoStore và Telegram Bot."
    >
      <OrdersListSkeleton />
    </AccountShell>
  );
}
