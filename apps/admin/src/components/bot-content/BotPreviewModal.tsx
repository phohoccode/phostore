'use client';

import React, { useEffect, useState } from 'react';
import { X, Bot, Eye, Loader2, AlertCircle } from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useAdminDataProvider } from '@/lib/auth-context';
import { useScrollLock } from '@/lib/scroll-lock';

interface BotPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  fieldKey: string;
  fieldDescription: string;
  fieldValue: string;
}

export function BotPreviewModal({
  isOpen,
  onClose,
  fieldKey,
  fieldDescription,
  fieldValue,
}: BotPreviewModalProps) {
  const dataProvider = useAdminDataProvider();
  const [previewText, setPreviewText] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [_error, setError] = useState<string | null>(null);

  useScrollLock(isOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setIsLoading(true);
    setError(null);

    // Call server preview endpoint to verify formatting and placeholder interpolation
    dataProvider
      .previewBotContent({ key: fieldKey, value: fieldValue })
      .then((res) => {
        if (!isMounted) return;
        setPreviewText(res.text);
        setIsLoading(false);
      })
      .catch(() => {
        if (!isMounted) return;
        // Fallback to local interpolation for preview if preview endpoint fails
        const fallback = fieldValue
          .replaceAll('{storeName}', '[Xem trước: Tên Cửa Hàng]')
          .trim();
        setPreviewText(fallback || '(Nội dung trống)');
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, fieldKey, fieldValue, dataProvider]);

  if (!isOpen) return null;

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
        <div
          className="relative w-full max-w-lg bg-white rounded-none shadow-xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-scale-up dark:bg-slate-900 dark:border-slate-800"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
        >
          {/* Modal Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/70">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-none bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-100 dark:bg-brand-950/50 dark:text-brand-400 dark:border-brand-900">
                <Eye className="w-4 h-4" />
              </div>
              <div>
                <h3 id="preview-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                  Xem trước tin nhắn Telegram
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                  {fieldDescription} ({fieldKey})
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="control-icon text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors justify-center"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Explicit Preview Notice Banner */}
          <div className="px-5 py-2.5 bg-amber-50/80 border-b border-amber-100/80 flex items-center gap-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-300">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-medium">
              Bản xem trước minh họa — Dữ liệu giả lập chỉ dùng để kiểm tra bố cục hiển thị.
            </span>
          </div>

          {/* Modal Body / Mock Telegram Interface */}
          <div className="p-5 overflow-y-auto space-y-4 bg-slate-100/50 dark:bg-slate-950/50 flex-1">
            {/* Telegram Chat Simulation Header */}
            <div className="flex items-center justify-between px-3 py-2 rounded-none bg-white/80 border border-slate-200/60 text-xs text-slate-500 dark:bg-slate-800/80 dark:border-slate-700/60 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-none bg-brand-500 text-white flex items-center justify-center text-[10px] font-bold">
                  S
                </div>
                <span className="font-medium text-slate-700 dark:text-slate-200">PhoStore Bot</span>
              </div>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">Telegram App</span>
            </div>

            {/* Simulated Chat Message Bubble */}
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-none bg-brand-500 text-white flex items-center justify-center shrink-0 shadow-xs font-bold text-xs mt-0.5">
                <Bot className="w-4 h-4" />
              </div>

              <div className="flex-1 max-w-[92%] rounded-none rounded-none bg-white p-4 shadow-subtle border border-slate-200/80 text-sm text-slate-800 leading-relaxed space-y-2 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                {isLoading ? (
                  <div className="flex items-center justify-center py-6 text-slate-400 text-xs gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-brand-500" />
                    <span>Đang tạo bản xem trước...</span>
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap break-words font-sans text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed select-text">
                    {previewText}
                  </div>
                )}

                <div className="flex items-center justify-end gap-1 pt-1 text-[10px] text-slate-400 dark:text-slate-500 select-none">
                  <span>12:00</span>
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900">
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              Định dạng: văn bản thuần (plain text)
            </span>
            <button
              type="button"
              onClick={onClose}
              className="control px-4 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 transition-colors justify-center"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
