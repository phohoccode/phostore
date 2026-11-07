'use client';

import React from 'react';
import Link from 'next/link';
import { Settings, Bot } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { BotContentManager } from '@/components/bot-content/BotContentManager';

export default function BotContentPage() {
  return (
    <AdminShell
      title="Nội dung Bot Telegram"
      subtitle="Quản lý câu chữ, thông báo và mô tả menu lệnh Telegram Bot"
    >
      <div className="max-w-6xl space-y-6 mx-auto">
        {/* Settings Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-1">
          <Link
            href="/settings"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-500 hover:text-slate-800 transition-colors"
          >
            <Settings className="w-4 h-4" />
            <span>Tham số Hệ thống</span>
          </Link>

          <div className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold border-b-2 border-brand-500 text-brand-600 -mb-1">
            <Bot className="w-4 h-4" />
            <span>Nội dung Bot Telegram</span>
          </div>
        </div>

        <BotContentManager />
      </div>
    </AdminShell>
  );
}

