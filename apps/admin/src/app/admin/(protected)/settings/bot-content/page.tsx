'use client';

import React from 'react';
import Link from 'next/link';
import { Sliders, Bot } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { BotContentManager } from '@/components/bot-content/BotContentManager';

export default function BotContentPage() {
  return (
    <AdminShell title="Nội dung Bot Telegram">
      <div className="max-w-6xl space-y-5 mx-auto">
        <PageHeader
          title="Nội dung Bot Telegram"
          subtitle="Quản lý mô tả lệnh và các mẫu tin nhắn phản hồi của Bot Telegram"
        />

        {/* Settings Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
          <Link
            href="/admin/settings"
            className="control-tab inline-flex items-center gap-2 px-4 text-xs font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-900 transition-colors -mb-px dark:text-slate-400 dark:hover:text-slate-100"
          >
            <Sliders className="w-4 h-4" />
            <span>Tham số Hệ thống</span>
          </Link>

          <div className="control-tab inline-flex items-center gap-2 px-4 text-xs font-semibold border-b-2 border-brand-500 text-brand-700 -mb-px dark:text-brand-400">
            <Bot className="w-4 h-4" />
            <span>Nội dung Bot Telegram</span>
          </div>
        </div>

        <BotContentManager />
      </div>
    </AdminShell>
  );
}
