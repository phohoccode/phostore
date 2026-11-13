'use client';

import React, { useState } from 'react';
import { Send, Loader2, AlertCircle, Info } from 'lucide-react';
import {
  buildTelegramAuthStartUrl,
  getTelegramAuthStart,
  CustomerAuthError,
} from '@/lib/customer-auth-client';

interface TelegramLoginButtonProps {
  next?: string;
  onUnavailable?: (message: string) => void;
}

export function TelegramLoginButton({ next, onUnavailable }: TelegramLoginButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleTelegramClick = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const result = await getTelegramAuthStart({ mode: 'login', next, probe: true });
      if (result.available) {
        window.location.href = buildTelegramAuthStartUrl({ mode: 'login', next });
      } else {
        throw new CustomerAuthError(
          'AUTH_PROVIDER_NOT_CONFIGURED',
          'Không nhận được đường dẫn đăng nhập Telegram.',
          503,
        );
      }
    } catch (err) {
      setIsLoading(false);
      let msg =
        'Đăng nhập Telegram hiện chưa khả dụng trên môi trường này. Vui lòng sử dụng email.';
      if (err instanceof CustomerAuthError) {
        if (
          err.code === 'TELEGRAM_LOGIN_UNAVAILABLE' ||
          err.code === 'AUTH_PROVIDER_NOT_CONFIGURED'
        ) {
          msg = 'Đăng nhập Telegram hiện chưa khả dụng. Vui lòng đăng nhập bằng Email.';
        } else {
          msg = err.message;
        }
      }
      setErrorMessage(msg);
      if (onUnavailable) {
        onUnavailable(msg);
      }
    }
  };

  return (
    <div className="w-full space-y-2.5">
      <button
        type="button"
        onClick={handleTelegramClick}
        disabled={isLoading}
        className="group relative flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#2AABEE] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#229ED9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2AABEE] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        aria-label="Tiếp tục với Telegram"
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-white" />
        ) : (
          <Send className="h-4 w-4 fill-white transition-transform group-hover:scale-110" />
        )}
        <span>{isLoading ? 'Đang kết nối...' : 'Tiếp tục với Telegram'}</span>
      </button>

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 animate-fadeIn">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <p className="leading-relaxed">{errorMessage}</p>
        </div>
      )}

      {!errorMessage && (
        <div className="flex items-start gap-1.5 px-1 text-[11px] text-slate-500">
          <Info className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
          <p className="leading-tight">
            Đăng nhập Telegram hỗ trợ kết nối đơn hàng từ Telegram Bot sau khi xác minh danh tính.
          </p>
        </div>
      )}
    </div>
  );
}
