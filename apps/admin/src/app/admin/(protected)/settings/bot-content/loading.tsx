import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeaderSkeleton, SettingsTabsSkeleton } from '@/components/LoadingSkeleton';
import { BotContentLoadingSkeleton } from '@/components/bot-content/BotContentLoadingSkeleton';

export default function BotContentLoading() {
  return (
    <AdminShell title="Nội dung Bot Telegram" isLoading={true}>
      <div className="max-w-6xl space-y-5 mx-auto">
        <PageHeaderSkeleton actionWidths={[]} />
        <SettingsTabsSkeleton activeTab="bot-content" />
        <BotContentLoadingSkeleton />
      </div>
    </AdminShell>
  );
}

