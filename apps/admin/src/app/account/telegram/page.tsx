import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { TelegramLinkCard } from '@/components/customer-auth/telegram-link-card';

export default function TelegramPage() {
  return (
    <AccountShell
      title="Liên kết Telegram"
      description="Kết nối tài khoản Telegram để đồng bộ đơn hàng và nhận thông báo tự động."
    >
      <TelegramLinkCard />
    </AccountShell>
  );
}
