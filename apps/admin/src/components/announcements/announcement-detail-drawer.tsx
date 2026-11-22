'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import {
  X,
  ArrowRight,
  Info,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  Check,
  Calendar,
} from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useScrollLock } from '@/lib/scroll-lock';
import { MarkdownContent } from '@/components/MarkdownContent';
import { StatusBadge, type BadgeTone } from '@/components/Badge';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type { AnnouncementDto, AnnouncementKind } from '@sumistore/contracts';

const KIND_META: Record<
  AnnouncementKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    tone: BadgeTone;
  }
> = {
  INFO: {
    icon: Info,
    label: 'Thông tin',
    tone: 'info',
  },
  PROMOTION: {
    icon: Sparkles,
    label: 'Ưu đãi',
    tone: 'brand',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    label: 'Bảo trì',
    tone: 'warning',
  },
  IMPORTANT: {
    icon: AlertCircle,
    label: 'Quan trọng',
    tone: 'danger',
  },
};

export interface AnnouncementDetailDrawerProps {
  announcement: AnnouncementDto | null;
  isOpen: boolean;
  onClose: () => void;
  isRead: boolean;
  onMarkRead?: (id: string, revision: number) => void;
}

export function AnnouncementDetailDrawer({
  announcement,
  isOpen,
  onClose,
  isRead,
  onMarkRead,
}: AnnouncementDetailDrawerProps) {
  useScrollLock(isOpen);

  // Mark as read when drawer is opened
  useEffect(() => {
    if (isOpen && announcement && !isRead && onMarkRead) {
      onMarkRead(announcement.id, announcement.revision);
    }
  }, [isOpen, announcement, isRead, onMarkRead]);

  // Handle Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    if (isOpen && typeof window !== 'undefined') {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen || !announcement) return null;

  const meta = KIND_META[announcement.kind] || KIND_META.INFO;
  const KindIcon = meta.icon;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={announcement.title || 'Chi tiết thông báo'}
      >
        {/* Backdrop */}
        <div
          role="presentation"
          className="fixed inset-0 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        {/* Slide-over surface (bottom sheet on mobile, slide from right on tablet/desktop) */}
        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-lg lg:max-w-xl max-h-[92vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl flex flex-col border-t border-slate-200 dark:border-slate-800 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-800 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2 sm:hidden shrink-0" />

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge
                    tone={meta.tone}
                    icon={<KindIcon className="w-3.5 h-3.5" />}
                    className="text-xs uppercase tracking-wider"
                  >
                    {meta.label}
                  </StatusBadge>

                  <div className="flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{formatShortDateTimeVi(announcement.publishedAt || announcement.startsAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3.5 h-3.5" />
                    <span>Đã xem</span>
                  </span>

                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    aria-label="Đóng chi tiết thông báo"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Title in Header */}
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight leading-snug mt-3">
                {announcement.title}
              </h2>
            </div>

            {/* Scrollable Markdown Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
              <div className="text-slate-600 dark:text-slate-300 text-xs sm:text-sm leading-relaxed">
                <MarkdownContent content={announcement.body} />
              </div>
            </div>

            {/* Sticky Actions Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
              {announcement.ctaLabel && announcement.ctaUrl ? (
                <Link
                  href={announcement.ctaUrl}
                  onClick={onClose}
                  prefetch={false}
                  target={announcement.ctaUrl.startsWith('http') ? '_blank' : undefined}
                  rel={announcement.ctaUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 active:scale-98 text-white font-semibold text-xs sm:text-sm transition-all shadow-2xs"
                >
                  <span>{announcement.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
