import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountOverviewSkeleton } from '@/components/customer-auth/account-skeletons';

export default function AccountLoading() {
  return (
    <AccountShell
      title="Tổng quan tài khoản"
      description="Xem thông tin danh tính, email và các phương thức đăng nhập đã liên kết."
    >
      <AccountOverviewSkeleton />
    </AccountShell>
  );
}
