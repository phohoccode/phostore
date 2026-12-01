'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  X,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  Info,
  ArrowRight,
} from 'lucide-react';
import { useCustomerAnnouncements } from '@/lib/customer-announcements-context';
import { safeAnnouncementCtaUrl } from '@/lib/product-description';
import { useScrollLock } from '@/lib/scroll-lock';
import { Portal } from '../Portal';
import { MarkdownContent } from '../MarkdownContent';
import type { AnnouncementKind } from '@sumistore/contracts';
import { StatusBadge, inferBadgeToneFromClasses } from '@/components/Badge';

const MODAL_KIND_CONFIG: Record<
  AnnouncementKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    badgeClass: string;
    iconClass: string;
    headerBg: string;
  }
> = {
  IMPORTANT: {
    icon: AlertCircle,
    label: 'Thông báo quan trọng',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    iconClass: 'text-rose-600 dark:text-rose-400',
    headerBg: 'bg-rose-50/50 dark:bg-rose-950/30',
  },
  MAINTENANCE: {
    icon: AlertTriangle,
    label: 'Bảo trì hệ thống',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    iconClass: 'text-amber-600 dark:text-amber-400',
    headerBg: 'bg-amber-50/50 dark:bg-amber-950/30',
  },
  PROMOTION: {
    icon: Sparkles,
    label: 'Ưu đãi đặc biệt',
    badgeClass: 'bg-brand-50 text-brand-800 border-brand-200 dark:bg-brand-950/60 dark:text-brand-300 dark:border-brand-800',
    iconClass: 'text-brand-600 dark:text-brand-400',
    headerBg: 'bg-brand-50/50 dark:bg-brand-950/30',
  },
  INFO: {
    icon: Info,
    label: 'Thông báo từ PhoStore',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    iconClass: 'text-sky-600 dark:text-sky-400',
    headerBg: 'bg-sky-50/50 dark:bg-sky-950/30',
  },
};

export function AnnouncementModal() {
  const { modalAnnouncement, dismissModal } = useCustomerAnnouncements();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  // Lock background scroll when open
  useScrollLock(Boolean(modalAnnouncement));

  // Focus trap & focus return
  useEffect(() => {
    if (modalAnnouncement) {
      if (typeof document !== 'undefined') {
        previouslyFocusedRef.current = document.activeElement as HTMLElement;
      }

      // Focus first focusable element inside dialog
      const focusableElements = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusableElements && focusableElements.length > 0) {
        focusableElements[0]?.focus();
      }

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          dismissModal(modalAnnouncement.id, modalAnnouncement.revision);
          return;
        }

        // Tab trap
        if (e.key === 'Tab' && dialogRef.current) {
          const focusables = Array.from(
            dialogRef.current.querySelectorAll<HTMLElement>(
              'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => !el.hasAttribute('disabled'));

          if (focusables.length === 0) return;

          const first = focusables[0];
          const last = focusables[focusables.length - 1];

          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      };

      if (typeof window !== 'undefined') {
        window.addEventListener('keydown', handleKeyDown);
      }

      return () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('keydown', handleKeyDown);
        }
        previouslyFocusedRef.current?.focus();
      };
    }
  }, [modalAnnouncement, dismissModal]);

  if (!modalAnnouncement) {
    return null;
  }

  const kind = modalAnnouncement.kind;
  const config = MODAL_KIND_CONFIG[kind] || MODAL_KIND_CONFIG.INFO;
  const Icon = config.icon;

  const handleClose = () => {
    dismissModal(modalAnnouncement.id, modalAnnouncement.revision);
  };

  return (
    <Portal>
      <div
        role="presentation"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-hidden"
      >
        {/* Animated Backdrop */}
        <div
          role="presentation"
          onClick={handleClose}
          className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          aria-hidden="true"
        />

        {/* Constrained Dialog Surface: Stays within Viewport at all times */}
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="announcement-modal-title"
          aria-describedby="announcement-modal-body"
          className="relative z-10 w-full max-w-lg sm:max-w-xl max-h-[85vh] sm:max-h-[88vh] flex flex-col rounded-none sm:rounded-none border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden animate-dialog-modal focus:outline-none"
        >
          {/* Fixed Header Bar */}
          <div
            className={`shrink-0 px-5 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 ${config.headerBg}`}
          >
            <div className="flex items-center gap-2">
              <Icon className={`w-5 h-5 shrink-0 ${config.iconClass}`} />
              <StatusBadge
                tone={inferBadgeToneFromClasses(config.badgeClass)}
                className="uppercase tracking-wider"
              >
                {config.label}
              </StatusBadge>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="control-icon text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 justify-center"
              aria-label="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body Content Area: Handles long content without overflowing viewport */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6 min-h-0 space-y-3.5">
            <h3
              id="announcement-modal-title"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight leading-snug"
            >
              {modalAnnouncement.title}
            </h3>

            <div id="announcement-modal-body">
              <MarkdownContent content={modalAnnouncement.body} />
            </div>
          </div>

          {/* Fixed Footer Actions */}
          <div className="shrink-0 px-5 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              className="control px-4 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/70 hover:text-slate-900 dark:hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50 justify-center"
            >
              Đã hiểu
            </button>

            {(() => {
              const safeCtaUrl = safeAnnouncementCtaUrl(modalAnnouncement.ctaUrl);
              return modalAnnouncement.ctaLabel && safeCtaUrl ? (
                <Link
                  href={safeCtaUrl}
                  onClick={handleClose}
                  className="control inline-flex items-center gap-1.5 px-4 bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
                >
                  <span>{modalAnnouncement.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              ) : null;
            })()}
          </div>
        </div>
      </div>
    </Portal>
  );
}
