'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, X } from 'lucide-react';
import { Checkbox } from '@/components/Checkbox';
import { ModalDialog } from '@/components/ModalDialog';
import { useAdminAuth } from '@/lib/auth-context';
import { safeAdminRedirect } from '@/lib/auth-navigation';
import { useNotifications } from '@/lib/notifications';

const connectionError = 'Không thể kết nối đến máy chủ. Vui lòng thử lại.';
const invalidEmail = 'Địa chỉ email không đúng định dạng.';
const fieldClass = 'form-field h-12 w-full border bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-500 transition-colors disabled:opacity-70 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 sm:text-sm';
const fieldBorder = 'border-slate-500/80 dark:border-slate-500';

function LoginAlert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-none border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm leading-6 text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
      <AlertCircle className="mt-1 size-4 shrink-0 text-rose-700 dark:text-rose-300" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = safeAdminRedirect(searchParams?.get('redirect') ?? null);
  const { login, status, retrySession } = useAdminAuth();
  const notifications = useNotifications();
  const submitLock = useRef(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showHelpModal, setShowHelpModal] = useState(false);

  const isRedirecting = status === 'authenticated';
  const isBusy = isSubmitting || isRedirecting;

  useEffect(() => {
    if (isRedirecting) router.replace(redirectPath);
  }, [isRedirecting, router, redirectPath]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLock.current || isRedirecting) return;
    submitLock.current = true;
    setEmailError(null);
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await login({ email: email.trim(), password, rememberMe });

      if (result.success) {
        notifications.success('login');
      } else if (!result.cause && result.error) {
        setEmailError(result.error);
      } else {
        setErrorMessage(result.cause?.statusCode === 0
          ? connectionError
          : result.error || 'Thông tin đăng nhập không hợp lệ. Vui lòng thử lại.');
      }
    } catch {
      setErrorMessage(connectionError);
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (emailError && !isBusy) emailRef.current?.focus();
  }, [emailError, isBusy]);

  return (
    <div className="min-h-[21.5rem]">
      {status === 'error' ? (
        <div className="space-y-4">
          <LoginAlert>
            <p className="font-semibold">Không thể kiểm tra phiên đăng nhập</p>
            <p>{connectionError}</p>
          </LoginAlert>
          <button
            type="button"
            onClick={retrySession}
            className="control justify-center border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Thử lại
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <fieldset disabled={isBusy} className="min-w-0 space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-800 dark:text-slate-200">
                Email quản trị viên
              </label>
              <input
                ref={emailRef}
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setEmailError(null);
                  setErrorMessage(null);
                }}
                onInvalid={(event) => {
                  if (event.currentTarget.validity.typeMismatch) {
                    event.preventDefault();
                    setEmailError(invalidEmail);
                    event.currentTarget.focus();
                  }
                }}
                placeholder="admin@example.com"
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? 'admin-login-email-error' : undefined}
                className={`${fieldClass} ${emailError ? 'border-rose-600 dark:border-rose-500' : fieldBorder}`}
              />
              {emailError && (
                <p id="admin-login-email-error" role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">
                  {emailError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-800 dark:text-slate-200">
                Mật khẩu
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setErrorMessage(null);
                  }}
                  placeholder="Nhập mật khẩu"
                  className={`${fieldClass} ${fieldBorder} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-controls="password"
                  className="control-inset absolute inset-y-0 right-0 w-12 text-slate-500 hover:text-brand-700 disabled:cursor-not-allowed dark:text-slate-400 dark:hover:text-brand-300"
                >
                  {showPassword ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div>
              <label className="inline-flex min-h-11 sm:min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                <Checkbox checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                Ghi nhớ phiên đăng nhập
              </label>
              <button
                type="submit"
                disabled={isBusy || !email.trim() || !password}
                aria-busy={isBusy}
                className="control-large mt-2 w-full justify-center gap-2 bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700 active:bg-brand-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-300"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                    <span>{isRedirecting ? 'Đang chuyển hướng…' : 'Đang đăng nhập…'}</span>
                  </>
                ) : (
                  <>
                    <span>Đăng nhập hệ thống</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </fieldset>
          {isBusy && (
            <p role="status" className="sr-only">{isRedirecting ? 'Đang chuyển hướng…' : 'Đang đăng nhập…'}</p>
          )}
          {errorMessage && <div className="mt-4"><LoginAlert>{errorMessage}</LoginAlert></div>}
        </form>
      )}

      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setShowHelpModal(true)}
        className="control-text mt-4 min-h-11 text-sm font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300"
      >
        Cần trợ giúp?
      </button>

      {showHelpModal && (
        <ModalDialog label="Hỗ trợ đăng nhập quản trị" onClose={() => setShowHelpModal(false)}>
          <div
            className="grid min-h-full place-items-center overflow-y-auto bg-slate-950/40 p-5"
            onClick={(event) => {
              if (event.target === event.currentTarget) setShowHelpModal(false);
            }}
          >
            <div className="w-full max-w-sm rounded-none border border-slate-200 bg-white p-6 text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold">Hỗ trợ đăng nhập quản trị</h2>
                <button
                  type="button"
                  aria-label="Đóng cửa sổ hỗ trợ"
                  data-dialog-initial-focus
                  onClick={() => setShowHelpModal(false)}
                  className="control-icon -mr-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
                Liên hệ người quản trị hệ thống nếu tài khoản bị khóa hoặc cần cấp lại mật khẩu.
              </p>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="control mt-5 justify-center bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
