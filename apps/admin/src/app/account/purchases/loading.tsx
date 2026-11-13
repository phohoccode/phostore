import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { PurchasesSkeleton } from '@/components/customer-auth/account-skeletons';

export default function PurchasesLoading() {
  return (
    <AccountShell
      title="Sản phẩm đã mua"
      description="Quản lý và tải lại toàn bộ tài nguyên, thông tin bản quyền đã được bàn giao thành công."
    >
      <PurchasesSkeleton />
    </AccountShell>
  );
}
