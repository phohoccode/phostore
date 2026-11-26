'use client';

import React, { useEffect } from 'react';
import { RotateCcw, AlertTriangle, X, Loader2 } from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useScrollLock } from '@/lib/scroll-lock';

interface BotResetDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  fieldKey?: string;
  fieldDescription?: string;
  defaultValue?: string;
  isAll?: boolean;
  isResetting: boolean;
}

export function BotResetDialog({
  isOpen,
  onClose,
  onConfirm,
  fieldKey,
  fieldDescription,
  defaultValue,
  isAll = false,
  isResetting,
}: BotResetDialogProps) {
  useScrollLock(isOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen && !isResetting) onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, isResetting]);

  if (!isOpen) return null;

  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
        <div
          className="relative w-full max-w-md bg-white rounded-none shadow-xl border border-slate-200 overflow-hidden animate-scale-up dark:bg-slate-900 dark:border-slate-800"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-none bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-900">
                <RotateCcw className="w-4 h-4" />
              </div>
              <h3 id="reset-dialog-title" className="text-sm font-bold text-slate-900 dark:text-white">
                {isAll ? 'Khôi phục tất cả về mặc định' : 'Khôi phục nội dung mặc định'}
              </h3>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xác nhận khôi phục"
              disabled={isResetting}
              className="control-icon text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Content */}
          <div className="p-5 space-y-4">
            <div className="p-3.5 rounded-none bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2.5 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {isAll
                    ? 'Bạn có chắc chắn muốn khôi phục toàn bộ nội dung Bot về giá trị mặc định ban đầu?'
                    : `Bạn có chắc muốn khôi phục mục "${fieldDescription || fieldKey}" về giá trị mặc định?`}
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  Nội dung đang chỉnh sẽ bị thay bằng bản mặc định.
                </p>
              </div>
            </div>

            {!isAll && defaultValue && (
              <div className="space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Giá trị mặc định sẽ khôi phục:</span>
                <div className="p-3 rounded-none bg-slate-50 border border-slate-200 text-xs text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 max-h-32 overflow-y-auto whitespace-pre-wrap font-sans">
                  {defaultValue}
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 dark:bg-slate-900/90 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isResetting}
              className="control px-4 border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50 justify-center"
            >
              Hủy bỏ
            </button>

            <button
              type="button"
              onClick={onConfirm}
              disabled={isResetting}
              className="control inline-flex items-center gap-1.5 px-4 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white text-xs font-bold transition-all shadow-xs disabled:opacity-50"
            >
              {isResetting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang khôi phục...</span>
                </>
              ) : (
                <>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Xác nhận khôi phục</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
