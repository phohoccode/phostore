'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Bell,
  CheckCheck,
  ArrowRight,
  Info,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  X,
} from 'lucide-react';
import { useCustomerAnnouncements } from '@/lib/customer-announcements-context';
import type { AnnouncementDto, AnnouncementKind } from '@sumistore/contracts';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type { Components } from 'react-markdown';

const MarkdownContent = dynamic(
  () => import('@/components/MarkdownContent').then((m) => m.MarkdownContent),
  { ssr: false },
);

const AnnouncementDetailDrawer = dynamic(
  () => import('./announcement-detail-drawer').then((m) => m.AnnouncementDetailDrawer),
  { ssr: false },
);

const popoverMarkdownComponents: Components = {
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
    <span className="font-medium text-brand-600 dark:text-brand-400 underline underline-offset-2 break-all">
      {children}
    </span>
  ),
  pre: ({ children }) => <span>{children}</span>,
  code: ({ children }) => (
    <code className="rounded-none bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-[10px] font-mono text-slate-800 dark:text-slate-200">
      {children}
    </code>
  ),
};

const KIND_META: Record<
  AnnouncementKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    iconBoxClass: string;
  }
> = {
  INFO: {
    icon: Info,
    label: 'Thông tin',
    iconBoxClass:
      'bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border-sky-100 dark:border-sky-900/40',
  },
  PROMOTION: {
    icon: Sparkles,
    label: 'Ưu đãi',
    iconBoxClass:
      'bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-400 border-brand-100 dark:border-brand-900/40',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    label: 'Bảo trì',
    iconBoxClass:
      'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-900/40',
  },
  IMPORTANT: {
    icon: AlertCircle,
    label: 'Quan trọng',
    iconBoxClass:
      'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-900/40',
  },
};

export function NotificationCenterPopover() {
  const {
    centerAnnouncements,
    unreadCenterCount,
    isCenterItemRead,
    markCenterRead,
    markAllCenterRead,
    isLoading,
    error,
    refresh,
  } = useCustomerAnnouncements();

  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementDto | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on outside click and Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredItems = useMemo(() => {
    if (filter === 'UNREAD') {
      return centerAnnouncements.filter((item) => !isCenterItemRead(item.id, item.revision));
    }
    return centerAnnouncements;
  }, [centerAnnouncements, filter, isCenterItemRead]);

  return (
    <div className="relative inline-block text-left">
      {/* Trigger Bell Button */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="control-icon relative border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
        aria-label={
          unreadCenterCount > 0 ? `Thông báo (${unreadCenterCount} chưa xem)` : 'Thông báo'
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Bell className="h-4 w-4" strokeWidth={1.8} />
        {unreadCenterCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-none bg-rose-500 px-1 text-[9px] font-bold text-white tabular-nums">
            {unreadCenterCount > 9 ? '9+' : unreadCenterCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown - Compact Modern Flat UI */}
      {isOpen && (
        <div
          ref={dropdownRef}
          role="dialog"
          aria-label="Trung tâm thông báo"
          className="absolute right-0 top-full mt-2 w-[calc(100vw-24px)] sm:w-[380px] max-w-[380px] origin-top-right rounded-none border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 z-50 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none overflow-hidden"
        >
          {/* Header: Title, Unread Count, Mark All Read & Close */}
          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-800/40">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">Thông báo</span>
              {unreadCenterCount > 0 && (
                <span className="inline-flex items-center h-5 px-1.5 rounded-none bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold leading-none tabular-nums">
                  {unreadCenterCount} mới
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {unreadCenterCount > 0 && (
                <button
                  type="button"
                  onClick={markAllCenterRead}
                  className="control items-center gap-1 px-2 text-[11px] font-medium text-brand-600 dark:text-brand-400 hover:text-brand-800 dark:hover:text-brand-300 transition-colors"
                  title="Đánh dấu tất cả là đã xem"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Đã xem tất cả</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="control-icon text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors justify-center"
                aria-label="Đóng popover thông báo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Underline Filter Tabs (Minimalist, No Pill) */}
          <div className="px-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`control-tab text-xs font-semibold transition-colors border-b-2 ${
                filter === 'ALL'
                  ? 'border-brand-500 text-brand-600 dark:text-brand-400 font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Tất cả ({centerAnnouncements.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('UNREAD')}
              className={`control-tab text-xs font-semibold transition-colors border-b-2 ${
                filter === 'UNREAD'
                  ? 'border-brand-500 text-brand-600 dark:text-brand-400 font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Chưa đọc ({unreadCenterCount})
            </button>
          </div>

          {/* Content List: Compact Flat Rows with Internal Scroll */}
          <div className="max-h-[360px] overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800 scrollbar-thin">
            {isLoading && centerAnnouncements.length === 0 ? (
              <div className="p-4 space-y-3">
                <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded-none animate-pulse w-3/4" />
                <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded-none animate-pulse w-full" />
                <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded-none animate-pulse w-1/2" />
              </div>
            ) : error ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                  Không thể tải danh sách thông báo
                </p>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="control-compact px-2.5 text-xs border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold justify-center"
                >
                  Thử lại
                </button>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {filter === 'UNREAD' ? 'Bạn đã xem hết thông báo mới' : 'Chưa có thông báo nào'}
                </p>
              </div>
            ) : (
              filteredItems.map((item) => {
                const isRead = isCenterItemRead(item.id, item.revision);
                const meta = KIND_META[item.kind] || KIND_META.INFO;
                const Icon = meta.icon;

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (!isRead) markCenterRead(item.id, item.revision);
                      setSelectedAnnouncement(item);
                    }}
                    className={`p-3 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer flex gap-3 items-start ${
                      !isRead ? 'bg-brand-50/25 dark:bg-brand-950/20' : ''
                    }`}
                  >
                    {/* Subtle Category Icon Box (No uppercase text badge) */}
                    <div
                      className={`w-8 h-8 rounded-none flex items-center justify-center shrink-0 border mt-0.5 ${meta.iconBoxClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    {/* Middle Content */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 justify-between">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {!isRead && (
                            <span className="w-1.5 h-1.5 rounded-none bg-brand-500 shrink-0" />
                          )}
                          <h4
                            className={`text-xs tracking-tight line-clamp-2 leading-snug ${
                              !isRead
                                ? 'font-bold text-slate-900 dark:text-slate-100'
                                : 'font-medium text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {item.title}
                          </h4>
                        </div>
                      </div>

                      {/* 2-line Markdown summary preview */}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        <MarkdownContent
                          content={item.body}
                          compact
                          components={popoverMarkdownComponents}
                          className="not-prose text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed inline"
                        />
                      </div>

                      {/* Timestamp & CTA indicator */}
                      <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 pt-0.5 tabular-nums">
                        <span>{formatShortDateTimeVi(item.publishedAt || item.startsAt)}</span>
                        {item.ctaLabel && (
                          <span className="text-brand-600 dark:text-brand-400 font-semibold flex items-center gap-0.5">
                            <span>{item.ctaLabel}</span>
                            <ArrowRight className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Minimalist Footer: View All Link */}
          <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-center">
            <Link
              href="/announcements"
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center justify-center gap-1.5 w-full py-1 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <span>Xem tất cả thông báo</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
            </Link>
          </div>
        </div>
      )}

      {/* Slide-over Detail Drawer (Opens when any notification is clicked) */}
      {selectedAnnouncement && (
        <AnnouncementDetailDrawer
          announcement={selectedAnnouncement}
          isOpen={Boolean(selectedAnnouncement)}
          onClose={() => setSelectedAnnouncement(null)}
          isRead={isCenterItemRead(selectedAnnouncement.id, selectedAnnouncement.revision)}
          onMarkRead={markCenterRead}
        />
      )}
    </div>
  );
}
