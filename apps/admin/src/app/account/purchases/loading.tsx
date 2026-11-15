import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { OrdersListSkeleton } from '@/components/customer-auth/account-skeletons';

export default function PurchasesLoading() {
  return (
    <AccountShell
      title="Đơn hàng & Bản quyền"
      description="Đang chuyển hướng sang trang quản lý đơn hàng & bản quyền..."
    >
      <OrdersListSkeleton />
    </AccountShell>
  );
}
