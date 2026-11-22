'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Bell,
  CheckCheck,
  ArrowRight,
  Info,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { useCustomerAnnouncements } from '@/lib/customer-announcements-context';
import type { AnnouncementDto, AnnouncementKind } from '@sumistore/contracts';
import { formatShortDateTimeVi } from '@/lib/formatters';
import { StatusBadge, inferBadgeToneFromClasses } from '@/components/Badge';
import { MarkdownContent } from '@/components/MarkdownContent';
import type { Components } from 'react-markdown';

const popoverMarkdownComponents: Components = {
  h1: ({ children }) => (
    <strong className="font-bold text-slate-800 dark:text-slate-200">{children} </strong>
  ),
  h2: ({ children }) => (
    <strong className="font-bold text-slate-800 dark:text-slate-200">{children} </strong>
  ),
  h3: ({ children }) => (
    <strong className="font-bold text-slate-800 dark:text-slate-200">{children} </strong>
  ),
  h4: ({ children }) => (
    <strong className="font-bold text-slate-800 dark:text-slate-200">{children} </strong>
  ),
  h5: ({ children }) => (
    <strong className="font-bold text-slate-800 dark:text-slate-200">{children} </strong>
  ),
  h6: ({ children }) => (
    <strong className="font-bold text-slate-800 dark:text-slate-200">{children} </strong>
  ),
  p: ({ children }) => <span>{children} </span>,
  ul: ({ children }) => <span>{children}</span>,
  ol: ({ children }) => <span>{children}</span>,
  li: ({ children }) => <span>• {children} </span>,
  blockquote: ({ children }) => <span className="italic">{children} </span>,
  a: ({ children }) => (
    <span className="font-medium text-brand-600 underline underline-offset-2 break-all">
      {children}
    </span>
  ),
  pre: ({ children }) => <span>{children}</span>,
  code: ({ children }) => (
    <code className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-[10px] font-mono text-slate-800 dark:text-slate-200">
      {children}
    </code>
  ),
};

const KIND_META: Record<
  AnnouncementKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    badgeClass: string;
  }
> = {
  INFO: {
    icon: Info,
    label: 'Thông tin',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  PROMOTION: {
    icon: Sparkles,
    label: 'Ưu đãi',
    badgeClass: 'bg-brand-50 text-brand-700 border-brand-200',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    label: 'Bảo trì',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  IMPORTANT: {
    icon: AlertCircle,
    label: 'Quan trọng',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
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
        className="relative flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
        aria-label={
          unreadCenterCount > 0 ? `Thông báo (${unreadCenterCount} chưa xem)` : 'Thông báo'
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Bell className="h-4 w-4" strokeWidth={1.8} />
        {unreadCenterCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white tabular-nums shadow-xs">
            {unreadCenterCount > 9 ? '9+' : unreadCenterCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div
          ref={dropdownRef}
          role="dialog"
          aria-label="Trung tâm thông báo"
          className="absolute right-0 top-full mt-2 w-80 sm:w-96 origin-top-right rounded-2xl border border-slate-200/90 bg-white shadow-elevated z-50 animate-in fade-in-50 zoom-in-95 duration-150 focus:outline-none overflow-hidden"
        >
          {/* Header */}
          <div className="p-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 text-sm">Thông báo</span>
              {unreadCenterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                  {unreadCenterCount} mới
                </span>
              )}
            </div>

            {unreadCenterCount > 0 && (
              <button
                type="button"
                onClick={markAllCenterRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:text-brand-800 transition-colors"
                title="Đánh dấu tất cả là đã xem"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Đã xem tất cả</span>
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div className="px-3 pt-2 pb-1 border-b border-slate-100 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                filter === 'ALL'
                  ? 'bg-slate-100 text-slate-900 font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Tất cả ({centerAnnouncements.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('UNREAD')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                filter === 'UNREAD'
                  ? 'bg-slate-100 text-slate-900 font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Chưa xem ({unreadCenterCount})
            </button>
          </div>

          {/* Content List */}
          <div className="max-h-[340px] overflow-y-auto overscroll-contain divide-y divide-slate-100 scrollbar-thin">
            {isLoading && centerAnnouncements.length === 0 ? (
              <div className="p-4 space-y-3">
                <div className="h-4 bg-slate-100 rounded animate-pulse w-3/4" />
                <div className="h-3 bg-slate-100 rounded animate-pulse w-full" />
                <div className="h-3 bg-slate-100 rounded animate-pulse w-1/2" />
              </div>
            ) : error ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs text-rose-600 font-medium">
                  Không thể tải danh sách thông báo
                </p>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
                >
                  Thử lại
                </button>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-xs font-medium text-slate-500">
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
                    }}
                    className={`p-3 transition-colors hover:bg-slate-50/80 cursor-pointer flex gap-2.5 items-start ${
                      !isRead ? 'bg-brand-50/20' : ''
                    }`}
                  >
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StatusBadge
                          tone={inferBadgeToneFromClasses(meta.badgeClass)}
                          className="text-[10px] uppercase tracking-wider"
                        >
                          {meta.label}
                        </StatusBadge>
                        <span className="text-[10px] text-slate-400">
                          {formatShortDateTimeVi(item.publishedAt || item.startsAt)}
                        </span>
                      </div>

                      <h4
                        className={`text-xs tracking-tight ${
                          !isRead ? 'font-bold text-slate-900' : 'font-medium text-slate-700'
                        }`}
                      >
                        {item.title}
                      </h4>

                      <div className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                        <MarkdownContent
                          content={item.body}
                          compact
                          components={popoverMarkdownComponents}
                          className="not-prose text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed inline"
                        />
                      </div>

                      {/* CTA link */}
                      {item.ctaLabel && item.ctaUrl && (
                        <div className="pt-1">
                          <Link
                            href={item.ctaUrl}
                            onClick={(e) => {
                              e.stopPropagation();
                              markCenterRead(item.id, item.revision);
                              setIsOpen(false);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-800 transition-colors"
                          >
                            <span>{item.ctaLabel}</span>
                            <ArrowRight className="w-3 h-3" />
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer View All Link */}
          <div className="p-2 border-t border-slate-100 bg-slate-50/50 text-center">
            <Link
              href="/announcements"
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <span>Xem tất cả thông báo</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
