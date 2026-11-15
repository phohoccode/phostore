'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RotateCw,
} from 'lucide-react';
import {
  registerCustomer,
  resendConfirmationEmail,
  CustomerAuthError,
} from '@/lib/customer-auth-client';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { GoogleLoginButton } from './google-login-button';
import { TelegramLoginButton } from './telegram-login-button';

export function RegisterForm() {
  const router = useRouter();
  const { refreshSession } = useCustomerAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});

  // Verification pending state (HTTP 202)
  const [isPendingVerification, setIsPendingVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<'idle' | 'loading' | 'sent' | 'error'>('idle');
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const validate = () => {
    const errs: { email?: string; password?: string; confirmPassword?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errs.email = 'Vui lòng nhập email.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errs.email = 'Địa chỉ email không đúng định dạng.';
    }

    if (!password) {
      errs.password = 'Vui lòng nhập mật khẩu.';
    } else if (password.length < 8) {
      errs.password = 'Mật khẩu phải có ít nhất 8 ký tự.';
    } else if (password.length > 128) {
      errs.password = 'Mật khẩu không được vượt quá 128 ký tự.';
    }

    if (!confirmPassword) {
      errs.confirmPassword = 'Vui lòng nhập lại mật khẩu.';
    } else if (password !== confirmPassword) {
      errs.confirmPassword = 'Mật khẩu xác nhận không khớp.';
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
      const result = await registerCustomer({
        email,
        password,
      });

      if (result.pendingVerification) {
        // HTTP 202: Backend requires email confirmation link exchange
        setIsPendingVerification(true);
        setIsLoading(false);
      } else if (result.authenticated) {
        if (!(await refreshSession({ force: true })).authenticated)
          throw new CustomerAuthError(
            'AUTH_PROVIDER_UNAVAILABLE',
            'Không thể tải phiên đăng nhập. Vui lòng thử lại.',
            503,
          );
        // HTTP 201: Account immediately confirmed
        router.push('/account');
        router.refresh();
      } else {
        setIsPendingVerification(true);
        setIsLoading(false);
      }
    } catch (err) {
      setIsLoading(false);
      if (err instanceof CustomerAuthError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể hoàn tất đăng ký. Vui lòng thử lại.');
      }
    }
  };

  const handleResend = async () => {
    setResendStatus('loading');
    setResendMessage(null);
    try {
      await resendConfirmationEmail(email);
      setResendStatus('sent');
      setResendMessage('Đã gửi lại email xác nhận. Vui lòng kiểm tra hộp thư.');
    } catch (err) {
      setResendStatus('error');
      if (err instanceof CustomerAuthError) {
        setResendMessage(err.message);
      } else {
        setResendMessage('Không thể gửi lại email xác nhận. Vui lòng thử lại sau.');
      }
    }
  };

  // State: Email verification pending screen
  if (isPendingVerification) {
    return (
      <div className="space-y-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 border border-brand-200">
          <Mail className="h-7 w-7" />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-bold text-slate-900">Kiểm tra email để xác nhận tài khoản</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Hệ thống đã gửi liên kết kích hoạt đến địa chỉ:
          </p>
          <p className="font-semibold text-slate-900 bg-slate-50 py-1.5 px-3 rounded-lg border border-slate-200 inline-block text-xs sm:text-sm">
            {email}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 text-xs text-slate-600 text-left space-y-2">
          <p className="font-semibold text-slate-800">Các bước tiếp theo:</p>
          <ol className="list-decimal list-inside space-y-1 text-slate-600">
            <li>Mở hộp thư đến (và kiểm tra cả mục Thư rác / Spam).</li>
            <li>Nhấp vào liên kết xác nhận trong email để kích hoạt.</li>
            <li>Sau khi xác nhận, bạn sẽ được tự động đăng nhập vào PhoStore.</li>
          </ol>
        </div>

        {resendMessage && (
          <div
            className={`flex items-start gap-2 rounded-xl p-3 text-xs text-left ${
              resendStatus === 'sent'
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {resendStatus === 'sent' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            )}
            <p>{resendMessage}</p>
          </div>
        )}

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={handleResend}
            disabled={resendStatus === 'loading'}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-60"
          >
            {resendStatus === 'loading' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />
            ) : (
              <RotateCw className="h-3.5 w-3.5 text-slate-500" />
            )}
            <span>Gửi lại email xác nhận</span>
          </button>

          <Link
            href="/login"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            <span>Quay lại đăng nhập</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  // State: Standard Registration Form
  return (
    <div className="space-y-6">
      {/* Social Registration: Google & Telegram */}
      <div className="space-y-3">
        <GoogleLoginButton next="/account" label="Tiếp tục với Google" />
        <TelegramLoginButton next="/account" />
      </div>

      {/* Divider */}
      <div className="relative flex items-center justify-center">
        <div className="w-full border-t border-slate-200" />
        <span className="absolute bg-white px-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          hoặc đăng ký bằng email
        </span>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 animate-fadeIn"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
          <p className="leading-relaxed">{errorMessage}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Email */}
        <div>
          <label
            htmlFor="customer-register-email"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Email
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Mail className="h-4 w-4" />
            </div>
            <input
              id="customer-register-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              placeholder="ten@example.com"
              className={`block w-full min-h-[44px] rounded-xl border pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 ${
                fieldErrors.email ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200 bg-white'
              }`}
            />
          </div>
          {fieldErrors.email && <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>}
        </div>

        {/* Password */}
        <div>
          <label
            htmlFor="customer-register-password"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Mật khẩu (tối thiểu 8 ký tự)
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Lock className="h-4 w-4" />
            </div>
            <input
              id="customer-register-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password)
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
              placeholder="Tối thiểu 8 ký tự"
              className={`block w-full min-h-[44px] rounded-xl border pl-9 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 ${
                fieldErrors.password ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200 bg-white'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 transition"
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.password && (
            <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>
          )}
        </div>

        {/* Confirm Password */}
        <div>
          <label
            htmlFor="customer-register-confirm"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Xác nhận mật khẩu
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Lock className="h-4 w-4" />
            </div>
            <input
              id="customer-register-confirm"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }
              }}
              placeholder="Nhập lại mật khẩu"
              className={`block w-full min-h-[44px] rounded-xl border pl-9 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 ${
                fieldErrors.confirmPassword
                  ? 'border-rose-300 bg-rose-50/30'
                  : 'border-slate-200 bg-white'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 transition"
              aria-label={showConfirmPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p className="mt-1 text-xs text-rose-600">{fieldErrors.confirmPassword}</p>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={isLoading}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-white" />
          ) : (
            <>
              <span>Tạo tài khoản</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      {/* Footer link to Login */}
      <div className="text-center text-xs text-slate-500">
        Đã có tài khoản?{' '}
        <Link
          href="/login"
          className="font-semibold text-brand-600 hover:text-brand-700 hover:underline"
        >
          Đăng nhập
        </Link>
      </div>
    </div>
  );
}
