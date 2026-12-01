import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { OrdersListSkeleton } from '@/components/customer-auth/account-skeletons';

export default function OrdersLoading() {
  return (
    <AccountShell
      title="Đơn hàng của bạn"
      description="Quản lý, tra cứu đơn hàng và tải xuống sản phẩm số đã mua."
    >
      <OrdersListSkeleton />
    </AccountShell>
  );
}
