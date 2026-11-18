'use client';

import React, { useEffect } from 'react';
import { X, AlertCircle, AlertTriangle, CheckCircle, Info, Archive, Send } from 'lucide-react';
import { Portal } from './Portal';
import { useScrollLock } from '@/lib/scroll-lock';

export type AdminDialogSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';

export interface AdminDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: AdminDialogSize;
  ariaLabel?: string;
  showCloseButton?: boolean;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  className?: string;
  contentClassName?: string;
}

const SIZE_CLASSES: Record<AdminDialogSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  '2xl': 'max-w-4xl',
  full: 'max-w-[95vw] sm:max-w-6xl',
};

/**
 * Shared, accessible, animated Dialog component for Admin interfaces.
 * Features:
 * - Rendered in Portal at document root.
 * - Smooth backdrop fade-in (`animate-dialog-backdrop`).
 * - Smooth modal scale & zoom-in animation (`animate-dialog-modal`).
 * - Background scroll lock via `useScrollLock`.
 * - Escape key listener with clean event teardown.
 * - Respects `prefers-reduced-motion`.
 */
export function AdminDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  ariaLabel,
  showCloseButton = true,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  className = '',
  contentClassName = '',
}: AdminDialogProps) {
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen || !closeOnEscape || typeof window === 'undefined') return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [isOpen, closeOnEscape, onClose]);

  if (!isOpen) return null;

  const accessibleLabel =
    ariaLabel || (typeof title === 'string' ? title : 'Hộp thoại quản trị');

  return (
    <Portal>
      <div
        role="presentation"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      >
        {/* Animated Backdrop */}
        <div
          role="presentation"
          onClick={closeOnBackdropClick ? onClose : undefined}
          className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
        />

        {/* Animated Modal Container */}
        <div
          role="dialog"
          aria-modal="true"
          aria-label={accessibleLabel}
          className={`relative z-10 w-full ${SIZE_CLASSES[size]} rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-dialog-modal flex flex-col max-h-[92vh] ${className}`}
        >
          {/* Header if title or close button provided */}
          {(title || showCloseButton) && (
            <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-900">
              <div className="min-w-0 flex-1">
                {title && (
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {subtitle}
                  </p>
                )}
              </div>

              {showCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors shrink-0 -mr-1"
                  aria-label="Đóng hộp thoại"
                >
                  <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              )}
            </div>
          )}

          {/* Modal Body */}
          <div className={`flex-1 overflow-y-auto p-5 sm:p-6 ${contentClassName}`}>
            {children}
          </div>

          {/* Modal Footer if provided */}
          {footer && (
            <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-end gap-2.5 shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}

export type AdminConfirmIntent = 'danger' | 'brand' | 'warning' | 'info';

export interface AdminConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  intent?: AdminConfirmIntent;
  icon?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  isLoading?: boolean;
  details?: React.ReactNode;
}

const INTENT_CONFIG: Record<
  AdminConfirmIntent,
  {
    iconBg: string;
    iconColor: string;
    defaultIcon: React.ComponentType<{ className?: string }>;
    buttonClass: string;
  }
> = {
  danger: {
    iconBg: 'bg-rose-50 dark:bg-rose-950/40',
    iconColor: 'text-rose-600 dark:text-rose-400',
    defaultIcon: Archive,
    buttonClass: 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs focus-visible:ring-rose-500',
  },
  brand: {
    iconBg: 'bg-brand-50 dark:bg-brand-950/40',
    iconColor: 'text-brand-600 dark:text-brand-400',
    defaultIcon: Send,
    buttonClass: 'bg-brand-500 hover:bg-brand-600 text-white shadow-xs focus-visible:ring-brand-500',
  },
  warning: {
    iconBg: 'bg-amber-50 dark:bg-amber-950/40',
    iconColor: 'text-amber-600 dark:text-amber-400',
    defaultIcon: AlertTriangle,
    buttonClass: 'bg-amber-600 hover:bg-amber-700 text-white shadow-xs focus-visible:ring-amber-500',
  },
  info: {
    iconBg: 'bg-sky-50 dark:bg-sky-950/40',
    iconColor: 'text-sky-600 dark:text-sky-400',
    defaultIcon: Info,
    buttonClass: 'bg-sky-600 hover:bg-sky-700 text-white shadow-xs focus-visible:ring-sky-500',
  },
};

/**
 * Standard confirmation dialog for Admin actions (e.g. archiving, publishing, deleting).
 * Features smooth open/close animations, customizable intent, loading state, and detail block.
 */
export function AdminConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  intent = 'brand',
  icon,
  confirmText = 'Xác nhận',
  cancelText = 'Hủy bỏ',
  isLoading = false,
  details,
}: AdminConfirmDialogProps) {
  const config = INTENT_CONFIG[intent];
  const DefaultIconComponent = config.defaultIcon;

  return (
    <AdminDialog
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      ariaLabel={title}
      showCloseButton={false}
      closeOnBackdropClick={!isLoading}
      closeOnEscape={!isLoading}
      contentClassName="p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`w-11 h-11 rounded-2xl ${config.iconBg} ${config.iconColor} flex items-center justify-center shrink-0 shadow-2xs`}
        >
          {icon || <DefaultIconComponent className="w-5 h-5" />}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
            {title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            {description}
          </p>
        </div>
      </div>

      {details && <div className="text-xs">{details}</div>}

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          onClick={onClose}
          disabled={isLoading}
          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          {cancelText}
        </button>
        <button
          type="button"
          onClick={() => void onConfirm()}
          disabled={isLoading}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 inline-flex items-center gap-1.5 ${config.buttonClass}`}
        >
          {isLoading ? 'Đang xử lý...' : confirmText}
        </button>
      </div>
    </AdminDialog>
  );
}
