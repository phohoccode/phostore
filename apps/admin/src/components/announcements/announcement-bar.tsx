'use client';

import React from 'react';
import Link from 'next/link';
import { Info, Sparkles, AlertTriangle, AlertCircle, X, ArrowRight } from 'lucide-react';
import { useCustomerAnnouncements } from '@/lib/customer-announcements-context';
import type { AnnouncementKind } from '@sumistore/contracts';

const KIND_CONFIG: Record<
  AnnouncementKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    containerClass: string;
    iconClass: string;
    badgeText: string;
    badgeClass: string;
  }
> = {
  INFO: {
    icon: Info,
    containerClass: 'bg-slate-50 border-b border-slate-200/90 text-slate-800',
    iconClass: 'text-sky-600',
    badgeText: 'Thông tin',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  PROMOTION: {
    icon: Sparkles,
    containerClass: 'bg-brand-50/60 border-b border-brand-200/80 text-brand-950',
    iconClass: 'text-brand-600',
    badgeText: 'Ưu đãi',
    badgeClass: 'bg-brand-100 text-brand-800 border-brand-200',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    containerClass: 'bg-amber-50/80 border-b border-amber-200 text-amber-950',
    iconClass: 'text-amber-600',
    badgeText: 'Bảo trì',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  IMPORTANT: {
    icon: AlertCircle,
    containerClass: 'bg-rose-50/80 border-b border-rose-200 text-rose-950',
    iconClass: 'text-rose-600',
    badgeText: 'Quan trọng',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

export function AnnouncementBar() {
  const { activeBarAnnouncement, dismissBar } = useCustomerAnnouncements();

  if (!activeBarAnnouncement) {
    return null;
  }

  const kind = activeBarAnnouncement.kind;
  const config = KIND_CONFIG[kind] || KIND_CONFIG.INFO;
  const Icon = config.icon;

  return (
    <div
      role="region"
      aria-label="Thanh thông báo nổi bật"
      className={`relative w-full px-3 sm:px-4 py-2 sm:py-2.5 transition-all text-xs sm:text-sm font-medium overflow-hidden ${config.containerClass}`}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2.5 sm:gap-3">
        {/* Fixed Left Badge */}
        <div className="items-center gap-1.5 shrink-0 z-10 sm:flex hidden">
          <Icon className={`w-4 h-4 shrink-0 ${config.iconClass}`} />
          <span
            className={`text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded border shadow-2xs ${config.badgeClass}`}
          >
            {config.badgeText}
          </span>
        </div>

        {/* Marquee Center Track: Smooth Right-to-Left Scroll */}
        <div
          className="relative flex-1 overflow-hidden min-w-0 [mask-image:linear-gradient(to_right,transparent_0%,black_1.5rem,black_calc(100%-1.5rem),transparent_100%)]"
          title="Di chuột để tạm dừng cuộn"
        >
          <div className="animate-marquee-bar py-0.5">
            <div className="flex shrink-0 items-center gap-8 pr-8">
              <span className="font-semibold text-slate-800">{activeBarAnnouncement.title}</span>
              {activeBarAnnouncement.body && (
                <span className="text-slate-600">— {activeBarAnnouncement.body}</span>
              )}
              {activeBarAnnouncement.ctaLabel && activeBarAnnouncement.ctaUrl && (
                <Link
                  href={activeBarAnnouncement.ctaUrl}
                  className="inline-flex items-center gap-1 font-semibold text-xs text-brand-700 hover:text-brand-900 underline underline-offset-2 transition-colors"
                >
                  <span>{activeBarAnnouncement.ctaLabel}</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-8 pr-8" aria-hidden="true">
              <span className="font-semibold text-slate-800">{activeBarAnnouncement.title}</span>
              {activeBarAnnouncement.body && (
                <span className="text-slate-600">— {activeBarAnnouncement.body}</span>
              )}
              {activeBarAnnouncement.ctaLabel && activeBarAnnouncement.ctaUrl && (
                <span className="inline-flex items-center gap-1 font-semibold text-xs text-brand-700 underline underline-offset-2">
                  <span>{activeBarAnnouncement.ctaLabel}</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Fixed Right Actions: CTA Link & Close Button */}
        <div className="flex items-center gap-2 shrink-0 z-10">
          {activeBarAnnouncement.ctaLabel && activeBarAnnouncement.ctaUrl && (
            <Link
              href={activeBarAnnouncement.ctaUrl}
              className="hidden sm:inline-flex items-center gap-1 font-semibold text-xs text-brand-700 hover:text-brand-900 underline underline-offset-2 transition-colors px-2 py-0.5 rounded-lg hover:bg-black/5"
            >
              <span>{activeBarAnnouncement.ctaLabel}</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )}

          <button
            type="button"
            onClick={() => dismissBar(activeBarAnnouncement.id, activeBarAnnouncement.revision)}
            className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-black/5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label="Đóng thông báo này"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
