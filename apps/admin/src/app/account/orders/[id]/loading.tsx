import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { OrderDetailSkeleton } from '@/components/customer-auth/account-skeletons';

export default function OrderDetailLoading() {
  return (
    <AccountShell
      title="Chi tiết đơn hàng"
      description="Xem chi tiết thanh toán, tiến trình xử lý và tài liệu bàn giao sản phẩm."
    >
      <OrderDetailSkeleton />
    </AccountShell>
  );
}
