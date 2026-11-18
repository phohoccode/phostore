'use client';

import React, { useState, useMemo } from 'react';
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
} from 'lucide-react';
import { CustomerHeader } from '@/components/customer-auth/customer-header';
import { StorefrontFooter } from '@/components/storefront/storefront-footer';
import { MarkdownContent } from '@/components/MarkdownContent';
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

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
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

        {/* Filter Toolbar */}
        <div className="p-3 sm:p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setReadFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                readFilter === 'ALL'
                  ? 'bg-brand-50 text-brand-800 border border-brand-200 font-bold'
                  : 'text-slate-600 hover:bg-slate-50 border border-transparent'
              }`}
            >
              Tất cả ({allAnnouncements.length})
            </button>
            <button
              type="button"
              onClick={() => setReadFilter('UNREAD')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                readFilter === 'UNREAD'
                  ? 'bg-brand-50 text-brand-800 border border-brand-200 font-bold'
                  : 'text-slate-600 hover:bg-slate-50 border border-transparent'
              }`}
            >
              Chưa xem ({unreadCenterCount})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={kindFilter}
              aria-label="Lọc theo loại thông báo"
              onChange={(e) => setKindFilter(e.target.value)}
              className="h-8 bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer"
            >
              <option value="ALL">Tất cả phân loại</option>
              <option value="INFO">Thông tin</option>
              <option value="PROMOTION">Ưu đãi</option>
              <option value="MAINTENANCE">Bảo trì</option>
              <option value="IMPORTANT">Quan trọng</option>
            </select>
          </div>
        </div>

        {/* Content Section */}
        {isLoading && allAnnouncements.length === 0 ? (
          <div className="p-8 space-y-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <div className="h-5 bg-slate-100 rounded animate-pulse w-1/3" />
            <div className="h-4 bg-slate-100 rounded animate-pulse w-full" />
            <div className="h-4 bg-slate-100 rounded animate-pulse w-2/3" />
          </div>
        ) : error ? (
          <div className="p-8 text-center space-y-3 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <p className="text-sm font-semibold text-rose-600">
              Không thể tải danh sách thông báo
            </p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-2 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
              <Bell className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">Không có thông báo nào</h3>
            <p className="text-xs text-slate-500">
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
                  className={`p-5 rounded-2xl border transition-all duration-150 ${
                    !isRead
                      ? 'bg-white border-brand-200 shadow-sm'
                      : 'bg-white border-slate-200/90 shadow-2xs'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Header info */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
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
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
                            <span>Chưa xem</span>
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
                    <h2 className="text-base font-bold text-slate-900 tracking-tight">
                      {item.title}
                    </h2>

                    {/* Body rendered with Markdown support */}
                    <div className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      <MarkdownContent content={item.body} />
                    </div>

                    {/* Placements & CTA */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span>Vị trí:</span>
                        {item.placements.map((p) => (
                          <span
                            key={p}
                            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium"
                          >
                            {p === 'BAR' ? 'Thanh Bar' : p === 'CENTER' ? 'Trung tâm' : 'Hộp thoại'}
                          </span>
                        ))}
                      </div>

                      {item.ctaLabel && item.ctaUrl && (
                        <Link
                          href={item.ctaUrl}
                          onClick={(e) => {
                            e.stopPropagation();
                            markCenterRead(item.id, item.revision);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition-colors shadow-2xs active:scale-95"
                        >
                          <span>{item.ctaLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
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
