'use client';

import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountSecurity } from '@/components/customer-auth/account-security';

export default function SecurityPage() {
  return (
    <AccountShell
      title="Bảo mật & Đăng nhập"
      description="Quản lý mật khẩu, kiểm tra trạng thái phiên và đăng xuất an toàn."
    >
      <AccountSecurity />
    </AccountShell>
  );
}
