import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountSecuritySkeleton } from '@/components/customer-auth/account-skeletons';

export default function SecurityLoading() {
  return (
    <AccountShell
      title="Bảo mật & Đăng nhập"
      description="Quản lý mật khẩu, kiểm tra trạng thái phiên và đăng xuất an toàn."
    >
      <AccountSecuritySkeleton />
    </AccountShell>
  );
}
