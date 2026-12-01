'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Bell,
  CheckCheck,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  Sparkles,
  Info,
  AlertTriangle,
  Flame,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { MagicDotBackground } from '@/components/storefront/magic-dot-background';
import { AnnouncementsListSkeleton } from '@/components/announcements/announcements-skeleton';
import { AnnouncementInboxRow } from '@/components/announcements/announcement-inbox-row';
import { useCustomerAnnouncements } from '@/lib/customer-announcements-context';
import type { AnnouncementDto, AnnouncementKind } from '@sumistore/contracts';

const AnnouncementDetailDrawer = dynamic(
  () =>
    import('@/components/announcements/announcement-detail-drawer').then(
      (m) => m.AnnouncementDetailDrawer,
    ),
  { ssr: false },
);

type FilterTab = 'ALL' | 'UNREAD' | AnnouncementKind;

const FILTER_TABS: Array<{
  id: FilterTab;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'UNREAD', label: 'Chưa xem' },
  { id: 'PROMOTION', label: 'Ưu đãi', icon: Sparkles },
  { id: 'INFO', label: 'Thông tin', icon: Info },
  { id: 'MAINTENANCE', label: 'Bảo trì', icon: AlertTriangle },
  { id: 'IMPORTANT', label: 'Quan trọng', icon: Flame },
];

export default function AnnouncementsPage() {
  const {
    allAnnouncements,
    unreadCenterCount,
    isCenterItemRead,
    markCenterRead,
    markAllCenterRead,
    isLoading,
    error,
    refresh,
  } = useCustomerAnnouncements();

  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementDto | null>(null);
  const [isFilterLoading, setIsFilterLoading] = useState(false);
  const filterLoadingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (filterLoadingTimer.current) clearTimeout(filterLoadingTimer.current);
    };
  }, []);

  // Quick subtle transition when switching tabs
  const handleTabChange = (tab: FilterTab) => {
    if (tab === activeFilter) return;
    if (filterLoadingTimer.current) clearTimeout(filterLoadingTimer.current);
    setIsFilterLoading(true);
    setActiveFilter(tab);
    filterLoadingTimer.current = setTimeout(() => setIsFilterLoading(false), 180);
  };

  const handleRefresh = async () => {
    if (filterLoadingTimer.current) clearTimeout(filterLoadingTimer.current);
    setIsFilterLoading(true);
    await refresh();
    setIsFilterLoading(false);
  };

  // Calculate counts per tab
  const tabCounts = useMemo(() => {
    const counts: Record<FilterTab, number> = {
      ALL: allAnnouncements.length,
      UNREAD: unreadCenterCount,
      PROMOTION: 0,
      INFO: 0,
      MAINTENANCE: 0,
      IMPORTANT: 0,
    };

    allAnnouncements.forEach((item) => {
      if (item.kind in counts) {
        counts[item.kind] = (counts[item.kind] || 0) + 1;
      }
    });

    return counts;
  }, [allAnnouncements, unreadCenterCount]);

  // Filtered items
  const filteredItems = useMemo(() => {
    return allAnnouncements.filter((item) => {
      if (activeFilter === 'ALL') return true;
      if (activeFilter === 'UNREAD') {
        return !isCenterItemRead(item.id, item.revision);
      }
      return item.kind === activeFilter;
    });
  }, [allAnnouncements, activeFilter, isCenterItemRead]);

  // Handle row click: open drawer and mark read
  const handleRowClick = (item: AnnouncementDto) => {
    setSelectedAnnouncement(item);
    if (!isCenterItemRead(item.id, item.revision)) {
      markCenterRead(item.id, item.revision);
    }
  };

  return (
    <div className="relative z-10 min-h-screen text-slate-900 dark:text-slate-100 flex flex-col font-sans bg-surface-bg dark:bg-slate-950">
      <CustomerHeader />

      <main className="relative overflow-hidden flex-1 w-full">
        <MagicDotBackground preset="compact" surface="auto" />
        <div className="relative z-[1] max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200 transition-colors">
            Trang chủ
          </Link>
          <span className="text-slate-300 dark:text-slate-700">/</span>
          <span className="text-brand-600 dark:text-brand-400 font-semibold">Thông báo</span>
        </nav>

        {/* Page Header (Strict Flat UI, Linear Inbox Mindset) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
              Thông báo
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Cập nhật mới nhất từ PhoStore ·{' '}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {allAnnouncements.length} thông báo
              </span>
            </p>
          </div>

          {/* Header Action Buttons */}
          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            {unreadCenterCount > 0 && (
              <button
                type="button"
                onClick={markAllCenterRead}
                className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                title="Đánh dấu tất cả thông báo là đã xem"
              >
                <CheckCheck className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                <span>Đã xem tất cả ({unreadCenterCount})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isLoading || isFilterLoading}
              className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              title="Làm mới danh sách thông báo"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${
                  isLoading || isFilterLoading ? 'animate-spin' : ''
                }`}
              />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        {/* Filter Tabs (Horizontal, Linear Inbox style with subtle active indicator) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none border-b border-slate-200/80 dark:border-slate-800">
          {FILTER_TABS.map((tab) => {
            const count = tabCounts[tab.id];
            const isActive = activeFilter === tab.id;
            const Icon = tab.icon;

            // Only show category tabs that have items > 0 or ALL / UNREAD
            if (tab.id !== 'ALL' && tab.id !== 'UNREAD' && count === 0) {
              return null;
            }

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`control-tab min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold transition-all border-b-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  isActive
                    ? 'border-brand-500 text-brand-700 dark:text-brand-300 bg-brand-50/50 dark:bg-brand-950/30 font-bold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100/60 dark:hover:bg-slate-800/40'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5" />}
                <span>{tab.label}</span>
                {count > 0 && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded-none text-[10px] font-bold tabular-nums ${
                      isActive
                        ? 'bg-brand-500 text-white'
                        : tab.id === 'UNREAD'
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Notification Inbox List Area */}
        {isLoading || isFilterLoading ? (
          <AnnouncementsListSkeleton showToolbar={false} />
        ) : error ? (
          <div className="my-6 rounded-none border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 p-6 text-center space-y-3">
            <AlertCircle className="h-8 w-8 text-rose-500 mx-auto" />
            <h3 className="text-sm font-bold text-rose-800 dark:text-rose-300">
              Không thể tải danh sách thông báo
            </h3>
            <p className="text-xs text-rose-600 dark:text-rose-400 max-w-md mx-auto">
              {error === 'ANNOUNCEMENTS_UNAVAILABLE'
                ? 'Không thể tải danh sách thông báo lúc này. Vui lòng thử lại sau giây lát.'
                : error}
            </p>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              className="control inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 px-4 text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 sm:py-20 text-center rounded-none border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="w-12 h-12 rounded-none bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400 mb-3">
              <Bell className="w-6 h-6 text-slate-400 dark:text-slate-500" />
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              {activeFilter === 'UNREAD' ? 'Bạn đã xem hết thông báo mới' : 'Không có thông báo nào'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1 leading-relaxed">
              {activeFilter === 'UNREAD'
                ? 'Không còn thông báo chưa đọc nào. Bạn có thể chuyển sang mục "Tất cả" để xem lại các thông báo trước.'
                : 'Hiện tại chưa có thông báo mới nào thuộc danh mục này từ hệ thống.'}
            </p>
            {activeFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => handleTabChange('ALL')}
                className="control mt-4 px-3.5 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors justify-center"
              >
                Xem tất cả thông báo
              </button>
            )}
          </div>
        ) : (
          /* Strict Flat UI: Single Container with Dividers (Linear Inbox) */
          <div className="rounded-none border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {filteredItems.map((item) => {
              const isRead = isCenterItemRead(item.id, item.revision);

              return (
                <AnnouncementInboxRow
                  key={item.id}
                  item={item}
                  isRead={isRead}
                  onClick={() => handleRowClick(item)}
                />
              );
            })}
          </div>
        )}
        </div>
      </main>

      {/* Slide-over Detail Drawer / Sheet */}
      {selectedAnnouncement && (
        <AnnouncementDetailDrawer
          announcement={selectedAnnouncement}
          isOpen={Boolean(selectedAnnouncement)}
          onClose={() => setSelectedAnnouncement(null)}
          isRead={isCenterItemRead(selectedAnnouncement.id, selectedAnnouncement.revision)}
          onMarkRead={markCenterRead}
        />
      )}

      <StorefrontFooter />
    </div>
  );
}
