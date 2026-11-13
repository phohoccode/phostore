'use client';

import React, { useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import {
  buildGoogleAuthStartUrl,
  getGoogleAuthStart,
  CustomerAuthError,
} from '@/lib/customer-auth-client';

interface GoogleLoginButtonProps {
  next?: string;
  onUnavailable?: (message: string) => void;
  label?: string;
}

/**
 * Official Google "G" multi-color SVG logo following Google Brand Guidelines
 */
function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className || 'h-4 w-4'}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.03 0 12s.45 3.82 1.25 5.42l4.03-3.15Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z"
      />
    </svg>
  );
}

export function GoogleLoginButton({
  next = '/account',
  onUnavailable,
  label = 'Tiếp tục với Google',
}: GoogleLoginButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleGoogleClick = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      // Probe endpoint availability per contract before client redirect
      const result = await getGoogleAuthStart({ next, probe: true });
      if (result.available) {
        window.location.href = buildGoogleAuthStartUrl(next);
      } else {
        throw new CustomerAuthError(
          'GOOGLE_LOGIN_UNAVAILABLE',
          'Đăng nhập Google hiện chưa khả dụng.',
          503,
        );
      }
    } catch (err) {
      setIsLoading(false);
      let msg = 'Đăng nhập Google hiện chưa khả dụng trên môi trường này. Vui lòng sử dụng Email hoặc Telegram.';
      if (err instanceof CustomerAuthError) {
        if (
          err.code === 'GOOGLE_LOGIN_UNAVAILABLE' ||
          err.code === 'AUTH_PROVIDER_NOT_CONFIGURED'
        ) {
          msg = 'Đăng nhập Google hiện chưa khả dụng. Vui lòng đăng nhập bằng Email hoặc Telegram.';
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
        onClick={handleGoogleClick}
        disabled={isLoading}
        className="group relative flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        aria-label={label}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
        ) : (
          <GoogleIcon className="h-4 w-4 shrink-0 transition-transform group-hover:scale-105" />
        )}
        <span>{isLoading ? 'Đang kết nối...' : label}</span>
      </button>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 animate-fadeIn"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <p className="leading-relaxed">{errorMessage}</p>
        </div>
      )}
    </div>
  );
}

