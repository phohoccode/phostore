'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Smartphone,
  Monitor,
  Info,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  Bell,
} from 'lucide-react';
import type { AnnouncementKind, AnnouncementPlacement } from '@sumistore/contracts';
import { Portal } from '../Portal';
import { MarkdownContent } from '../MarkdownContent';
import { useScrollLock } from '@/lib/scroll-lock';

interface AnnouncementPreviewDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  body: string;
  kind: AnnouncementKind;
  placements: AnnouncementPlacement[];
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}

const KIND_META: Record<
  AnnouncementKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    barContainer: string;
    barIcon: string;
    barBadge: string;
    modalHeader: string;
    modalBadge: string;
    modalIcon: string;
    centerBadge: string;
  }
> = {
  INFO: {
    icon: Info,
    label: 'Thông tin',
    barContainer: 'bg-slate-50 border-b border-slate-200/90 text-slate-800',
    barIcon: 'text-sky-600',
    barBadge: 'bg-sky-100 text-sky-800 border-sky-200',
    modalHeader: 'bg-sky-50/60',
    modalBadge: 'bg-sky-50 text-sky-800 border-sky-200',
    modalIcon: 'text-sky-600',
    centerBadge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  PROMOTION: {
    icon: Sparkles,
    label: 'Ưu đãi',
    barContainer: 'bg-brand-50/60 border-b border-brand-200/80 text-brand-950',
    barIcon: 'text-brand-600',
    barBadge: 'bg-brand-100 text-brand-800 border-brand-200',
    modalHeader: 'bg-brand-50/60',
    modalBadge: 'bg-brand-50 text-brand-800 border-brand-200',
    modalIcon: 'text-brand-600',
    centerBadge: 'bg-brand-50 text-brand-700 border-brand-200',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    label: 'Bảo trì',
    barContainer: 'bg-amber-50/80 border-b border-amber-200 text-amber-950',
    barIcon: 'text-amber-600',
    barBadge: 'bg-amber-100 text-amber-900 border-amber-300',
    modalHeader: 'bg-amber-50/60',
    modalBadge: 'bg-amber-50 text-amber-900 border-amber-200',
    modalIcon: 'text-amber-600',
    centerBadge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  IMPORTANT: {
    icon: AlertCircle,
    label: 'Quan trọng',
    barContainer: 'bg-rose-50/80 border-b border-rose-200 text-rose-950',
    barIcon: 'text-rose-600',
    barBadge: 'bg-rose-100 text-rose-900 border-rose-300',
    modalHeader: 'bg-rose-50/60',
    modalBadge: 'bg-rose-50 text-rose-800 border-rose-200',
    modalIcon: 'text-rose-600',
    centerBadge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export function AnnouncementPreviewDialog({
  isOpen,
  onClose,
  title,
  body,
  kind,
  placements,
  ctaLabel,
  ctaUrl,
}: AnnouncementPreviewDialogProps) {
  const [device, setDevice] = useState<'DESKTOP' | 'MOBILE'>('DESKTOP');
  const [activeTab, setActiveTab] = useState<AnnouncementPlacement>(() => {
    return placements[0] || 'BAR';
  });

  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const meta = KIND_META[kind] || KIND_META.INFO;
  const Icon = meta.icon;

  const displayTitle = title.trim() || 'Tiêu đề thông báo mẫu';
  const displayBody =
    body.trim() ||
    'Nội dung chi tiết thông báo hiển thị cho khách hàng trên website PhoStore.';

  return (
    <Portal>
      <div
        role="presentation"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      >
        {/* Animated Backdrop */}
        <div
          role="presentation"
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
        />

        {/* Animated Main Dialog Container */}
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem trước trực quan thông báo"
          className="relative z-10 w-full max-w-4xl rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden animate-dialog-modal"
        >
          {/* Top Control Bar */}
          <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Xem trước trực quan thông báo
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mô phỏng trải nghiệm thực tế của khách hàng trên Desktop và Mobile
              </p>
            </div>

            <div className="flex items-center gap-2">
              {/* Device Switcher */}
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setDevice('DESKTOP')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    device === 'DESKTOP'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Máy tính</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDevice('MOBILE')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    device === 'MOBILE'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Di động</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                aria-label="Đóng xem trước"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Placement Tabs */}
          <div className="px-5 py-2.5 bg-white/70 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 mr-2">Vị trí:</span>
            {(['BAR', 'CENTER', 'MODAL'] as const).map((p) => {
              const isConfigured = placements.includes(p);
              const label =
                p === 'BAR'
                  ? 'Thanh Bar (Header)'
                  : p === 'CENTER'
                    ? 'Trung tâm thông báo (Chuông)'
                    : 'Hộp thoại (Popup Modal)';

              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setActiveTab(p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                    activeTab === p
                      ? 'bg-brand-500 text-white shadow-2xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{label}</span>
                  {isConfigured && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        activeTab === p ? 'bg-white' : 'bg-brand-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Viewport Simulation Frame */}
          <div className="flex-1 p-4 sm:p-6 overflow-y-auto flex items-center justify-center">
            <div
              className={`transition-all duration-200 mx-auto ${
                device === 'MOBILE'
                  ? 'w-[375px] min-h-[500px] border-4 border-slate-700 rounded-3xl bg-surface-bg shadow-xl overflow-hidden'
                  : 'w-full max-w-3xl min-h-[420px] rounded-2xl border border-slate-200 bg-surface-bg shadow-md overflow-hidden'
              }`}
            >
              {/* Simulated Browser Header */}
              <div className="px-4 py-2 bg-slate-200/70 dark:bg-slate-800 border-b border-slate-300/80 dark:border-slate-700 flex items-center gap-2 text-[10px] text-slate-500">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400 inline-block" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
                <span className="ml-2 px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[9px] flex-1 truncate">
                  https://phostore.vn
                </span>
              </div>

              {/* Simulated Content Area */}
              <div className="p-4 space-y-4">
                {/* TAB 1: Announcement Bar Simulation with Marquee */}
                {activeTab === 'BAR' && (
                  <div className="space-y-3">
                    <div
                      className={`rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2.5 sm:gap-3 overflow-hidden ${meta.barContainer}`}
                    >
                      {/* Left Badge */}
                      <div className="flex items-center gap-1.5 shrink-0 z-10">
                        <Icon className={`w-4 h-4 shrink-0 ${meta.barIcon}`} />
                        <span
                          className={`text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded border shadow-2xs ${meta.barBadge}`}
                        >
                          {meta.label}
                        </span>
                      </div>

                      {/* Smooth Marquee Track */}
                      <div
                        className="relative flex-1 overflow-hidden min-w-0 [mask-image:linear-gradient(to_right,transparent_0%,black_1.5rem,black_calc(100%-1.5rem),transparent_100%)]"
                        title="Di chuột để tạm dừng cuộn"
                      >
                        <div className="animate-marquee-bar py-0.5">
                          <div className="flex shrink-0 items-center gap-8 pr-8 text-xs">
                            <span className="font-semibold text-slate-800">{displayTitle}</span>
                            <span className="text-slate-600">— {displayBody}</span>
                            {ctaLabel && (
                              <span className="inline-flex items-center gap-1 font-semibold text-brand-700 underline underline-offset-2">
                                <span>{ctaLabel}</span>
                                <ArrowRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div
                            className="flex shrink-0 items-center gap-8 pr-8 text-xs"
                            aria-hidden="true"
                          >
                            <span className="font-semibold text-slate-800">{displayTitle}</span>
                            <span className="text-slate-600">— {displayBody}</span>
                            {ctaLabel && (
                              <span className="inline-flex items-center gap-1 font-semibold text-brand-700 underline underline-offset-2">
                                <span>{ctaLabel}</span>
                                <ArrowRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right Actions */}
                      <div className="flex items-center gap-1.5 shrink-0 z-10">
                        {ctaLabel && (
                          <span className="hidden sm:inline-flex items-center gap-1 font-semibold text-xs text-brand-700 underline underline-offset-2">
                            <span>{ctaLabel}</span>
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        )}
                        <button
                          type="button"
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Header mock */}
                    <div className="h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-between px-4">
                      <span className="font-extrabold text-sm text-slate-800">PhoStore</span>
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-slate-100" />
                        <span className="w-6 h-6 rounded-lg bg-slate-100" />
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: Notification Center Simulation */}
                {activeTab === 'CENTER' && (
                  <div className="space-y-3">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-md p-4 max-w-sm mx-auto">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <Bell className="w-4 h-4 text-slate-700" />
                          <span className="text-xs font-bold text-slate-900">Thông báo (Mới)</span>
                        </div>
                        <span className="text-[10px] text-brand-600 font-semibold">Đã xem tất cả</span>
                      </div>

                      <div className="py-3 flex gap-2.5 items-start bg-brand-50/20 rounded-xl p-2 mt-2">
                        <span className="w-2 h-2 rounded-full bg-brand-500 mt-1.5 shrink-0" />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[8px] uppercase font-bold tracking-wider px-1 py-0.2 rounded border ${meta.centerBadge}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[9px] text-slate-400">Vừa xong</span>
                          </div>
                          <h4 className="text-xs font-bold text-slate-900">{displayTitle}</h4>
                          <p className="text-[11px] text-slate-600 line-clamp-2">{displayBody}</p>
                          {ctaLabel && (
                            <div className="pt-1">
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600">
                                <span>{ctaLabel}</span>
                                <ArrowRight className="w-3 h-3" />
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: Announcement Modal Simulation */}
                {activeTab === 'MODAL' && (
                  <div className="relative rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden max-w-md mx-auto max-h-[360px] flex flex-col">
                    <div
                      className={`px-4 py-3 border-b border-slate-100 flex items-center justify-between shrink-0 ${meta.modalHeader}`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon className={`w-4 h-4 ${meta.modalIcon}`} />
                        <span
                          className={`text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded border ${meta.modalBadge}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <button type="button" className="text-slate-400 hover:text-slate-600">
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 sm:p-5 space-y-2 flex-1 overflow-y-auto min-h-0">
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {displayTitle}
                      </h3>
                      <div className="text-xs text-slate-600 leading-relaxed">
                        <MarkdownContent content={displayBody} compact />
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      >
                        Đã hiểu
                      </button>
                      {ctaLabel && (
                        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-semibold shadow-2xs">
                          <span>{ctaLabel}</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
