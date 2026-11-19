'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Send, Store } from 'lucide-react';
import { StatusBadge } from '@/components/Badge';

interface CustomerHeaderProps {
  telegramBotUrl?: string;
}

export function CustomerHeader({ telegramBotUrl }: CustomerHeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 shadow-subtle px-4 sm:px-6 py-3.5 transition-all">
      <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
        {/* Brand Identity */}
        <div className="flex items-center gap-2.5">
          <Image
            src="/icons/icon-192x192.png"
            alt="PhoStore Logo"
            width={32}
            height={32}
            className="w-8 h-8 rounded-xl shadow-sm shadow-brand-500/20 object-contain"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-900 text-sm tracking-tight">
                PhoStore
              </span>
              <StatusBadge tone="brand" className="text-[10px] uppercase tracking-wider">
                Khách hàng
              </StatusBadge>
            </div>
            <p className="text-[10px] text-slate-400">
              Chi tiết đơn mua hàng
            </p>
          </div>
        </div>

        {/* Telegram Return Action */}
        <div>
          {telegramBotUrl ? (
            <a
              href={telegramBotUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors shadow-xs active:scale-95"
            >
              <Send className="w-3.5 h-3.5 text-sky-500" />
              <span>Về Telegram</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  if (window.history.length > 1) {
                    window.history.back();
                  } else {
                    window.location.href = 'https://t.me';
                  }
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors shadow-xs active:scale-95"
            >
              <Send className="w-3.5 h-3.5 text-sky-500" />
              <span>Về Telegram</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

