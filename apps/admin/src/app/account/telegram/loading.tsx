import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountTelegramSkeleton } from '@/components/customer-auth/account-skeletons';

export default function TelegramLoading() {
  return (
    <AccountShell
      title="Liên kết Telegram"
      description="Kết nối tài khoản Telegram để đồng bộ đơn hàng và nhận thông báo tự động."
    >
      <AccountTelegramSkeleton />
    </AccountShell>
  );
}
