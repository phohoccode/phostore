'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, Loader2, AlertCircle, CheckCircle2, ArrowRight, ArrowLeft } from 'lucide-react';
import { requestForgotPassword, CustomerAuthError } from '@/lib/customer-auth-client';

export function PasswordRecoveryForm() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const validate = () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setFieldError('Vui lòng nhập địa chỉ email.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setFieldError('Địa chỉ email không đúng định dạng.');
      return false;
    }
    setFieldError(null);
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      await requestForgotPassword(email);
      // Contract invariant: 200 generic accepted regardless of email existence
      setIsSubmitted(true);
      setIsLoading(false);
    } catch (err) {
      setIsLoading(false);
      if (err instanceof CustomerAuthError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể hoàn tất yêu cầu. Vui lòng thử lại.');
      }
    }
  };

  // State: Generic Success Confirmation (Account Existence Invariant)
  if (isSubmitted) {
    return (
      <div className="space-y-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200">
          <CheckCircle2 className="h-7 w-7" />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-bold text-slate-900">
            Kiểm tra hộp thư của bạn
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-sm mx-auto">
            Nếu email <span className="font-semibold text-slate-900">{email}</span> tồn tại trong hệ thống PhoStore, chúng tôi đã gửi liên kết đặt lại mật khẩu đến địa chỉ này.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-4 text-xs text-slate-600 text-left space-y-2">
          <p className="font-semibold text-slate-800">Lưu ý quan trọng:</p>
          <ul className="list-disc list-inside space-y-1 text-slate-600">
            <li>Liên kết đặt lại mật khẩu có hiệu lực trong vòng 15 phút.</li>
            <li>Kiểm tra cả thư mục Thư rác / Spam nếu bạn không thấy email.</li>
            <li>Để bảo mật, hệ thống không thông báo cụ thể tài khoản có tồn tại hay không.</li>
          </ul>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              setIsSubmitted(false);
              setEmail('');
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
          >
            Nhập địa chỉ email khác
          </button>

          <Link
            href="/login"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại đăng nhập</span>
          </Link>
        </div>
      </div>
    );
  }

  // State: Recovery Request Form
  return (
    <div className="space-y-6">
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
        <div>
          <label
            htmlFor="customer-forgot-email"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Địa chỉ email tài khoản
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Mail className="h-4 w-4" />
            </div>
            <input
              id="customer-forgot-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldError) setFieldError(null);
              }}
              placeholder="ten@example.com"
              className={`block w-full min-h-[44px] rounded-xl border pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 ${
                fieldError ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200 bg-white'
              }`}
            />
          </div>
          {fieldError && <p className="mt-1 text-xs text-rose-600">{fieldError}</p>}
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-white" />
          ) : (
            <>
              <span>Gửi liên kết đặt lại mật khẩu</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="text-center text-xs text-slate-500">
        <Link
          href="/login"
          className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700 hover:underline"
        >
          <ArrowLeft className="h-3 w-3" />
          <span>Quay lại đăng nhập</span>
        </Link>
      </div>
    </div>
  );
}

