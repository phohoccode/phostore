'use client';

import React from 'react';
import { Send, AlertCircle, RefreshCw, X, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { ModalDialog } from '@/components/ModalDialog';
import { DEFAULT_TELEGRAM_SUPPORT_URL } from '@/lib/checkout-client';

export interface SupplierBalanceNoticeProps {
  code?: string | null;
  message?: string | null;
  supportUrl?: string | null;
  mode?: 'inline' | 'modal';
  isOpen?: boolean;
  onClose?: () => void;
  onRetry?: () => void;
  isRetrying?: boolean;
  backHref?: string;
  backLabel?: string;
  className?: string;
}

export function isSupplierBalanceCode(code?: string | null): boolean {
  return (
    code === 'SUPPLIER_BALANCE_INSUFFICIENT' ||
    code === 'SUPPLIER_BALANCE_UNAVAILABLE'
  );
}

export function SupplierBalanceNotice({
  code,
  message,
  supportUrl,
  mode = 'inline',
  isOpen = true,
  onClose,
  onRetry,
  isRetrying = false,
  backHref,
  backLabel = 'Quay lại',
  className = '',
}: SupplierBalanceNoticeProps) {
  if (!code || !isSupplierBalanceCode(code)) return null;

  const isInsufficient = code === 'SUPPLIER_BALANCE_INSUFFICIENT';
  const effectiveSupportUrl = supportUrl || DEFAULT_TELEGRAM_SUPPORT_URL;

  const title = isInsufficient
    ? 'Sản phẩm tạm thời chưa thể thanh toán'
    : 'Chưa thể kiểm tra khả năng cung cấp';

  const defaultDescription = isInsufficient
    ? 'Hệ thống hiện chưa thể xử lý đơn hàng này. Vui lòng liên hệ hỗ trợ để được kiểm tra và hướng dẫn.'
    : 'Chưa thể kiểm tra khả năng cung cấp. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.';

  const description = message || defaultDescription;

  // Actions cluster
  const renderActions = (isModalLayout = false) => (
    <div
      className={`flex flex-wrap items-center gap-2.5 pt-2 ${
        isModalLayout ? 'justify-end w-full' : ''
      }`}
    >
      {/* Primary Action: Telegram Support link */}
      <a
        href={effectiveSupportUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
      >
        <Send className="h-3.5 w-3.5 shrink-0" />
        <span>Liên hệ Telegram</span>
      </a>

      {/* Retry Action (Available when onRetry provided, particularly for UNAVAILABLE) */}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={isRetrying}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-slate-500 ${isRetrying ? 'animate-spin' : ''}`}
          />
          <span>{isRetrying ? 'Đang thử lại...' : 'Thử lại'}</span>
        </button>
      )}

      {/* Back Link if requested */}
      {backHref && (
        <Link
          href={backHref}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{backLabel}</span>
        </Link>
      )}

      {/* Close button in modal or dismissible inline */}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
        >
          Đóng
        </button>
      )}
    </div>
  );

  // Modal mode
  if (mode === 'modal') {
    if (!isOpen) return null;

    return (
      <ModalDialog
        label={title}
        onClose={onClose || (() => {})}
      >
        <div className="flex h-full overflow-y-auto bg-slate-900/60 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="balance-notice-modal-title"
            aria-describedby="balance-notice-modal-desc"
            className="m-auto w-full max-w-md shrink-0 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <h3
                  id="balance-notice-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  {title}
                </h3>
              </div>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                  aria-label="Đóng"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <p
              id="balance-notice-modal-desc"
              className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed"
            >
              {description}
            </p>

            {renderActions(true)}
          </div>
        </div>
      </ModalDialog>
    );
  }

  // Inline mode (default)
  return (
    <div
      role="alert"
      className={`rounded-xl border ${
        isInsufficient
          ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
          : 'border-slate-200 bg-slate-50/90 text-slate-800 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200'
      } p-3.5 sm:p-4 text-xs space-y-2 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
          <AlertCircle
            className={`h-4 w-4 shrink-0 ${
              isInsufficient ? 'text-amber-600' : 'text-slate-500'
            }`}
          />
          <span className="text-xs sm:text-sm">{title}</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:text-slate-600 transition"
            aria-label="Đóng"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <p className="text-[11px] sm:text-xs leading-relaxed text-slate-600 dark:text-slate-400">
        {description}
      </p>

      {renderActions(false)}
    </div>
  );
}
