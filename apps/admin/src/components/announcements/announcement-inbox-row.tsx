'use client';

import React from 'react';
import {
  Info,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  Check,
  ChevronRight,
  ArrowUpRight,
} from 'lucide-react';
import { StatusBadge, type BadgeTone } from '@/components/Badge';
import { MarkdownContent } from '@/components/MarkdownContent';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type { AnnouncementDto, AnnouncementKind } from '@sumistore/contracts';
import type { Components } from 'react-markdown';

const KIND_META: Record<
  AnnouncementKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    tone: BadgeTone;
    iconBoxClass: string;
  }
> = {
  INFO: {
    icon: Info,
    label: 'Thông tin',
    tone: 'info',
    iconBoxClass:
      'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border-sky-100 dark:border-sky-900/40',
  },
  PROMOTION: {
    icon: Sparkles,
    label: 'Ưu đãi',
    tone: 'brand',
    iconBoxClass:
      'bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 border-brand-100 dark:border-brand-900/40',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    label: 'Bảo trì',
    tone: 'warning',
    iconBoxClass:
      'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-900/40',
  },
  IMPORTANT: {
    icon: AlertCircle,
    label: 'Quan trọng',
    tone: 'danger',
    iconBoxClass:
      'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-900/40',
  },
};

// Compact inline markdown components for list preview (removes large headers and keeps text flow)
const rowMarkdownComponents: Components = {
  h1: ({ children }) => (
    <strong className="font-semibold text-slate-700 dark:text-slate-300">{children} </strong>
  ),
  h2: ({ children }) => (
    <strong className="font-semibold text-slate-700 dark:text-slate-300">{children} </strong>
  ),
  h3: ({ children }) => (
    <strong className="font-semibold text-slate-700 dark:text-slate-300">{children} </strong>
  ),
  h4: ({ children }) => (
    <strong className="font-semibold text-slate-700 dark:text-slate-300">{children} </strong>
  ),
  h5: ({ children }) => (
    <strong className="font-semibold text-slate-700 dark:text-slate-300">{children} </strong>
  ),
  h6: ({ children }) => (
    <strong className="font-semibold text-slate-700 dark:text-slate-300">{children} </strong>
  ),
  p: ({ children }) => <span>{children} </span>,
  ul: ({ children }) => <span>{children}</span>,
  ol: ({ children }) => <span>{children}</span>,
  li: ({ children }) => <span>• {children} </span>,
  blockquote: ({ children }) => <span className="italic">{children} </span>,
  a: ({ children }) => (
    <span className="font-medium text-brand-600 underline underline-offset-2">{children}</span>
  ),
  pre: ({ children }) => <span>{children}</span>,
  code: ({ children }) => (
    <code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-[11px] font-mono text-slate-800 dark:text-slate-200">
      {children}
    </code>
  ),
};

export interface AnnouncementInboxRowProps {
  item: AnnouncementDto;
  isRead: boolean;
  onClick: () => void;
}

export function AnnouncementInboxRow({ item, isRead, onClick }: AnnouncementInboxRowProps) {
  const meta = KIND_META[item.kind] || KIND_META.INFO;
  const KindIcon = meta.icon;
  const timeFormatted = formatShortDateTimeVi(item.publishedAt || item.startsAt);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      aria-label={`${item.title} - ${isRead ? 'Đã xem' : 'Chưa xem'}`}
      className={`w-full text-left py-3.5 sm:py-4 px-3.5 sm:px-5 flex items-start gap-3 sm:gap-4 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
        !isRead
          ? 'bg-brand-50/25 dark:bg-brand-950/20 hover:bg-brand-50/50 dark:hover:bg-brand-950/30'
          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
      }`}
    >
      {/* Category Icon */}
      <div
        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 border transition-transform group-hover:scale-105 ${meta.iconBoxClass}`}
      >
        <KindIcon className="w-4 h-4 sm:w-5 sm:h-5" />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 space-y-1">
        {/* Title & Category Row */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {!isRead && (
            <span
              className="w-2 h-2 rounded-full bg-brand-500 shrink-0"
              title="Thông báo mới chưa xem"
              aria-hidden="true"
            />
          )}

          <h3
            className={`text-sm sm:text-[15px] leading-snug tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-brand-700 dark:group-hover:text-brand-400 transition-colors line-clamp-1 ${
              !isRead ? 'font-bold' : 'font-medium text-slate-800 dark:text-slate-200'
            }`}
          >
            {item.title}
          </h3>

          <StatusBadge
            tone={meta.tone}
            className="text-[10px] uppercase tracking-wider shrink-0 ml-auto sm:ml-0"
          >
            {meta.label}
          </StatusBadge>

          {item.ctaLabel && (
            <span className="hidden md:inline-flex items-center gap-0.5 text-[11px] text-brand-600 dark:text-brand-400 font-medium shrink-0">
              <ArrowUpRight className="w-3 h-3" />
              <span>{item.ctaLabel}</span>
            </span>
          )}
        </div>

        {/* 1-2 lines Markdown preview (sanitized, headings stripped, clean inline) */}
        <div className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
          <MarkdownContent
            content={item.body}
            compact
            components={rowMarkdownComponents}
            className="not-prose text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed inline"
          />
        </div>

        {/* Mobile footer metadata: Date & Read Status */}
        <div className="flex items-center justify-between gap-2 pt-1 sm:hidden text-[11px]">
          <span className="text-slate-400 dark:text-slate-500 tabular-nums">{timeFormatted}</span>
          {!isRead ? (
            <span className="text-brand-600 dark:text-brand-400 font-semibold text-[10px] uppercase tracking-wider">
              Chưa xem
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-500">
              <Check className="w-3 h-3 text-slate-400" />
              <span>Đã xem</span>
            </span>
          )}
        </div>
      </div>

      {/* Desktop Right Column: Date, Read Status, and Chevron */}
      <div className="hidden sm:flex flex-col items-end gap-1 shrink-0 pt-0.5 pl-2">
        <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
          {timeFormatted}
        </span>

        <div className="flex items-center gap-1.5">
          {!isRead ? (
            <StatusBadge tone="brand" className="text-[10px] uppercase tracking-wider">
              Chưa xem
            </StatusBadge>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
              <Check className="w-3 h-3 text-slate-400" />
              <span>Đã xem</span>
            </span>
          )}

          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 dark:group-hover:text-slate-400 group-hover:translate-x-0.5 transition-all" />
        </div>
      </div>
    </div>
  );
}
