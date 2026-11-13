import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountSettingsSkeleton } from '@/components/customer-auth/account-skeletons';

export default function SettingsLoading() {
  return (
    <AccountShell
      title="Cài đặt tài khoản"
      description="Quản lý thông tin hồ sơ định danh, ngày khởi tạo và cấu hình tài khoản."
    >
      <AccountSettingsSkeleton />
    </AccountShell>
  );
}
