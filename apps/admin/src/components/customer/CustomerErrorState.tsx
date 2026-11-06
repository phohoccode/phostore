'use client';

import React from 'react';
import { AlertTriangle, Clock, RefreshCw, Send, ShieldAlert } from 'lucide-react';
import { CUSTOMER_ERROR_MESSAGES } from '@/lib/customer/formatters';

interface CustomerErrorStateProps {
  code?: string;
  customTitle?: string;
  customDescription?: string;
  onRetry?: () => void;
  telegramBotUrl?: string;
}

export function CustomerErrorState({
  code = 'NOT_FOUND',
  customTitle,
  customDescription,
  onRetry,
  telegramBotUrl,
}: CustomerErrorStateProps) {
  const info = CUSTOMER_ERROR_MESSAGES[code] || CUSTOMER_ERROR_MESSAGES.NOT_FOUND;
  const title = customTitle || info.title;
  const description = customDescription || info.description;

  const isExpired = code === 'LINK_EXPIRED' || code === 'UNAUTHORIZED';

  const handleReturnTelegram = () => {
    if (typeof window !== 'undefined') {
      if (telegramBotUrl) {
        window.location.href = telegramBotUrl;
      } else if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = 'https://t.me';
      }
    }
  };

  return (
    <div className="max-w-md mx-auto my-auto p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 shadow-subtle text-center space-y-4">
      {/* Icon */}
      <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center">
        {isExpired ? (
          <Clock className="w-7 h-7 text-amber-500" />
        ) : code === 'FORBIDDEN' || code === 'UNAUTHORIZED' ? (
          <ShieldAlert className="w-7 h-7 text-rose-500" />
        ) : (
          <AlertTriangle className="w-7 h-7 text-slate-500" />
        )}
      </div>

      {/* Content */}
      <div className="space-y-2">
        <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
          {title}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-sm mx-auto">
          {description}
        </p>
      </div>

      {/* Actions */}
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors shadow-xs active:scale-95"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Thử lại</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleReturnTelegram}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white text-xs font-bold transition-all shadow-sm shadow-brand-500/20 active:scale-95"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Về Telegram</span>
        </button>
      </div>
    </div>
  );
}

