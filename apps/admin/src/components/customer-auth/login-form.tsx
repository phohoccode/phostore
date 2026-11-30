'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, Loader2, AlertCircle, ArrowRight } from 'lucide-react';
import { loginCustomer, CustomerAuthError } from '@/lib/customer-auth-client';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { TelegramLoginButton } from './telegram-login-button';
import { GoogleLoginButton } from './google-login-button';

const CALLBACK_ERROR_MAP: Record<string, string> = {
  AUTH_STATE_INVALID: 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.',
  AUTH_INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng.',
  AUTH_RATE_LIMITED: 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.',
  AUTH_PROVIDER_NOT_CONFIGURED: 'Tính năng đăng nhập tạm thời chưa sẵn sàng. Vui lòng thử lại sau.',
  TELEGRAM_LOGIN_UNAVAILABLE: 'Đăng nhập Telegram hiện chưa khả dụng.',
  GOOGLE_LOGIN_UNAVAILABLE: 'Đăng nhập Google hiện chưa khả dụng.',
  GOOGLE_IDENTITY_CLAIM_INVALID: 'Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại.',
  ACCOUNT_MERGE_REVIEW_REQUIRED:
    'Tài khoản này đã được liên kết với một tài khoản khác. Vui lòng liên hệ hỗ trợ.',
  AUTH_CALLBACK_INVALID: 'Liên kết đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng thử đăng nhập lại.',
};

export function LoginForm() {
  const router = useRouter();
  const { refreshSession } = useCustomerAuth();
  const searchParams = useSearchParams();

  const nextPath = searchParams?.get('next') || '/account';
  const urlErrorCode = searchParams?.get('error');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    urlErrorCode
      ? CALLBACK_ERROR_MAP[urlErrorCode] || 'Không thể hoàn tất yêu cầu đăng nhập.'
      : null,
  );
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  const validate = () => {
    const errs: { email?: string; password?: string } = {};
    const trimmed = email.trim();
    if (!trimmed) {
      errs.email = 'Vui lòng nhập địa chỉ email.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      errs.email = 'Địa chỉ email không đúng định dạng.';
    }

    if (!password) {
      errs.password = 'Vui lòng nhập mật khẩu.';
    } else if (password.length < 8) {
      errs.password = 'Mật khẩu phải có ít nhất 8 ký tự.';
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const result = await loginCustomer({
        email,
        password,
        next: nextPath,
      });

      if (result.authenticated) {
        if (!(await refreshSession({ force: true })).authenticated)
          throw new CustomerAuthError(
            'AUTH_PROVIDER_UNAVAILABLE',
            'Không thể tải phiên đăng nhập. Vui lòng thử lại.',
            503,
          );
        const destination =
          result.next && result.next.startsWith('/') && !result.next.startsWith('//')
            ? result.next
            : '/account';
        router.push(destination);
        router.refresh();
      } else {
        setErrorMessage('Không thể xác thực phiên đăng nhập. Vui lòng thử lại.');
        setIsLoading(false);
      }
    } catch (err) {
      setIsLoading(false);
      if (err instanceof CustomerAuthError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể hoàn tất yêu cầu. Vui lòng thử lại.');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Social Logins: Google & Telegram */}
      <div className="space-y-3">
        <GoogleLoginButton next={nextPath} />
        <TelegramLoginButton next={nextPath} />
      </div>

      {/* Divider */}
      <div className="relative flex items-center justify-center">
        <div className="w-full border-t border-slate-200" />
        <span className="absolute bg-white px-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          hoặc đăng nhập bằng email
        </span>
      </div>

      {/* General Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-none border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 animate-fadeIn"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
          <p className="leading-relaxed">{errorMessage}</p>
        </div>
      )}

      {/* Email / Password Form */}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Email */}
        <div>
          <label
            htmlFor="customer-login-email"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Email
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Mail className="h-4 w-4" />
            </div>
            <input
              id="customer-login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              placeholder="ten@example.com"
              aria-invalid={!!fieldErrors.email}
              className={`form-field block w-full border pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 transition ${
                fieldErrors.email ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200 bg-white'
              }`}
            />
          </div>
          {fieldErrors.email && <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>}
        </div>

        {/* Password */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="customer-login-password"
              className="block text-xs font-semibold text-slate-700"
            >
              Mật khẩu
            </label>
            <Link
              href="/forgot-password"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center px-1 -mr-1 -my-2.5 sm:my-0 sm:px-0 text-xs text-brand-600 hover:text-brand-700 hover:underline transition"
            >
              Quên mật khẩu?
            </Link>
          </div>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Lock className="h-4 w-4" />
            </div>
            <input
              id="customer-login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password)
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
              placeholder="••••••••"
              aria-invalid={!!fieldErrors.password}
              className={`form-field block w-full border pl-9 pr-[calc(var(--control-height)+0.25rem)] text-sm text-slate-900 placeholder-slate-400 transition ${
                fieldErrors.password ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200 bg-white'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="control-inset absolute inset-y-0 right-0 flex items-center text-slate-400 hover:text-slate-600 transition justify-center"
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.password && (
            <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isLoading}
          className="control flex w-full items-center justify-center gap-2 bg-brand-500 px-4 text-sm font-semibold text-white transition hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-white" />
          ) : (
            <>
              <span>Đăng nhập bằng email</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      {/* Footer link to Register */}
      <div className="text-center text-xs text-slate-500">
        Chưa có tài khoản?{' '}
        <Link
          href={`/register${nextPath !== '/account' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
          className="inline-flex min-h-[44px] sm:min-h-0 items-center px-1 font-semibold text-brand-600 hover:text-brand-700 hover:underline"
        >
          Tạo tài khoản
        </Link>
      </div>
    </div>
  );
}
