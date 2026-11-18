'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Bell,
  CheckCheck,
  Check,
  ArrowRight,
  Info,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  Filter,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { MarkdownContent } from '@/components/MarkdownContent';
import { AnnouncementsListSkeleton } from '@/components/announcements/announcements-skeleton';
import { useCustomerAnnouncements } from '@/lib/customer-announcements-context';
import type { AnnouncementKind } from '@sumistore/contracts';
import { formatShortDateTimeVi } from '@/lib/formatters';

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
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  PROMOTION: {
    icon: Sparkles,
    label: 'Ưu đãi',
    badgeClass: 'bg-brand-50 text-brand-800 border-brand-200',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    label: 'Bảo trì',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  IMPORTANT: {
    icon: AlertCircle,
    label: 'Quan trọng',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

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

  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [kindFilter, setKindFilter] = useState<string>('ALL');
  const [isFilterLoading, setIsFilterLoading] = useState(false);
  const filterLoadingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (filterLoadingTimer.current) clearTimeout(filterLoadingTimer.current);
    };
  }, []);

  const showFilterSkeleton = () => {
    if (filterLoadingTimer.current) clearTimeout(filterLoadingTimer.current);
    setIsFilterLoading(true);
    filterLoadingTimer.current = setTimeout(() => setIsFilterLoading(false), 280);
  };

  const handleRefresh = async () => {
    showFilterSkeleton();
    await refresh();
  };

  const filteredItems = useMemo(() => {
    return allAnnouncements.filter((item) => {
      if (readFilter === 'UNREAD' && isCenterItemRead(item.id, item.revision)) {
        return false;
      }
      if (kindFilter !== 'ALL' && item.kind !== kindFilter) {
        return false;
      }
      return true;
    });
  }, [allAnnouncements, readFilter, kindFilter, isCenterItemRead]);

  return (
    <div className="relative z-10 min-h-screen text-slate-900 flex flex-col font-sans bg-surface-bg">
      <CustomerHeader />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Page Title & Breadcrumb */}
        <div className="space-y-2">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link href="/" className="hover:text-slate-800 transition">
              Trang chủ
            </Link>
            <span className="text-slate-300">/</span>
            <span className="text-brand-600 font-semibold">Thông báo</span>
          </nav>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Thông báo từ PhoStore
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Cập nhật thông tin vận hành, nâng cấp hệ thống và ưu đãi mua hàng
              </p>
            </div>

            {unreadCenterCount > 0 && (
              <button
                type="button"
                onClick={markAllCenterRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs self-start sm:self-auto"
              >
                <CheckCheck className="w-4 h-4 text-brand-600" />
                <span>Đánh dấu tất cả đã xem</span>
              </button>
            )}
          </div>
        </div>

        {/* Flat UI Filter Toolbar (Matching Orders & Account pages) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-1">
          {/* Segmented Pill Tabs */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
            <button
              type="button"
              onClick={() => {
                setReadFilter('ALL');
                showFilterSkeleton();
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                readFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({allAnnouncements.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setReadFilter('UNREAD');
                showFilterSkeleton();
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                readFilter === 'UNREAD'
                  ? 'bg-white text-slate-900 shadow-2xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chưa xem ({unreadCenterCount})
            </button>
          </div>

          {/* Kind Filter Dropdown */}
          <div className="flex items-center gap-2">
            <div className="relative">
              <select
                value={kindFilter}
                aria-label="Lọc theo phân loại thông báo"
                onChange={(e) => {
                  setKindFilter(e.target.value);
                  showFilterSkeleton();
                }}
                className="h-8 bg-white border border-slate-200 rounded-xl pl-8 pr-7 text-xs text-slate-700 font-medium focus:outline-none focus:border-brand-500 shadow-2xs transition-colors cursor-pointer appearance-none"
              >
                <option value="ALL">Tất cả phân loại</option>
                <option value="INFO">Thông tin</option>
                <option value="PROMOTION">Ưu đãi</option>
                <option value="MAINTENANCE">Bảo trì</option>
                <option value="IMPORTANT">Quan trọng</option>
              </select>
              <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[10px]">
                ▼
              </div>
            </div>
          </div>
        </div>

        {/* Section List Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-500">
              Danh sách thông báo hệ thống
              {!isLoading && !isFilterLoading && (
                <span className="ml-1 font-normal text-slate-400">
                  ({filteredItems.length} thông báo)
                </span>
              )}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isLoading || isFilterLoading}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-50 transition"
            title="Làm mới danh sách"
          >
            <RotateCcw className={`h-3 w-3 ${isLoading || isFilterLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>

        {/* Announcement cards */}
        {isLoading || isFilterLoading ? (
          <AnnouncementsListSkeleton showToolbar={false} />
        ) : error ? (
          <div className="my-6 flex flex-col items-center justify-center border-l-2 border-rose-500 bg-rose-50/50 p-6 text-center">
            <AlertCircle className="h-8 w-8 text-rose-500" />
            <h4 className="mt-2 text-sm font-bold text-rose-800">Không thể tải danh sách thông báo</h4>
            <p className="mt-1 text-xs text-rose-600 max-w-md">{error}</p>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-rose-700 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 sm:py-20 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-3">
              <Bell className="w-6 h-6 text-slate-400" />
            </div>
            <h3 className="text-base font-bold text-slate-800">Không có thông báo nào</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 leading-relaxed">
              {readFilter === 'UNREAD'
                ? 'Bạn đã đọc toàn bộ thông báo.'
                : 'Hiện tại chưa có thông báo mới nào từ hệ thống.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.map((item) => {
              const isRead = isCenterItemRead(item.id, item.revision);
              const meta = KIND_META[item.kind] || KIND_META.INFO;
              const Icon = meta.icon;

              return (
                <article
                  key={item.id}
                  onClick={() => {
                    if (!isRead) markCenterRead(item.id, item.revision);
                  }}
                  className={`rounded-2xl border p-4 sm:p-5 shadow-2xs transition-colors group cursor-pointer ${
                    !isRead
                      ? 'border-brand-200 bg-brand-50/25 hover:bg-brand-50/50'
                      : 'border-slate-200/90 bg-white hover:border-brand-200'
                  }`}
                >
                  <div className="space-y-2.5">
                    {/* Header info: Kind badge + Unread dot + Published date */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        {!isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-brand-500 shrink-0"
                            title="Chưa xem"
                          />
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md border ${meta.badgeClass}`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{meta.label}</span>
                        </span>
                        <span className="text-xs text-slate-400">
                          {formatShortDateTimeVi(item.publishedAt || item.startsAt)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {!isRead ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-200">
                            Chưa xem
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <Check className="w-3.5 h-3.5 text-slate-400" />
                            <span>Đã xem</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Title */}
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight group-hover:text-brand-700 transition-colors">
                      {item.title}
                    </h2>

                    {/* Body rendered with Markdown support */}
                    <div className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      <MarkdownContent content={item.body} />
                    </div>

                    {/* CTA Link if configured */}
                    {item.ctaLabel && item.ctaUrl && (
                      <div className="pt-1.5 flex items-center justify-start">
                        <Link
                          href={item.ctaUrl}
                          onClick={(e) => {
                            e.stopPropagation();
                            markCenterRead(item.id, item.revision);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition-all shadow-2xs active:scale-95"
                        >
                          <span>{item.ctaLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <StorefrontFooter />
    </div>
  );
}
