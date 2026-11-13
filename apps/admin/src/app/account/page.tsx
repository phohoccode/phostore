'use client';

import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountOverview } from '@/components/customer-auth/account-overview';

export default function AccountPage() {
  return (
    <AccountShell
      title="Tổng quan tài khoản"
      description="Xem thông tin danh tính, email và các phương thức đăng nhập đã liên kết."
    >
      <AccountOverview />
    </AccountShell>
  );
}
