'use client';

import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { TelegramLinkCard } from '@/components/customer-auth/telegram-link-card';

export default function TelegramPage() {
  return (
    <AccountShell
      title="Liên kết Telegram"
      description="Kết nối định danh Telegram Bot và quản lý trạng thái OIDC an toàn."
    >
      <TelegramLinkCard />
    </AccountShell>
  );
}
