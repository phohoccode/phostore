'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ShieldCheck,
  Lock,
  Mail,
  AlertCircle,
  ArrowRight,
  Loader2,
  Eye,
  EyeOff,
  HelpCircle,
  X,
} from 'lucide-react';
import { Checkbox } from '@/components/Checkbox';
import { useAdminAuth } from '@/lib/auth-context';
import { safeAdminRedirect } from '@/lib/auth-navigation';
import { ErrorState } from '@/components/ErrorState';
import { useNotifications } from '@/lib/notifications';
import { useScrollLock } from '@/lib/scroll-lock';
import Image from 'next/image';

function useSafeRouter() {
  try {
    return useRouter();
  } catch {
    return {
      replace: () => {},
      push: () => {},
      back: () => {},
      forward: () => {},
      refresh: () => {},
      prefetch: () => {},
    };
  }
}

function useSafeSearchParams() {
  try {
    return useSearchParams() ?? new URLSearchParams();
  } catch {
    return new URLSearchParams();
  }
}

export function LoginForm() {
  const router = useSafeRouter();
  const searchParams = useSafeSearchParams();
  const redirectPath = safeAdminRedirect(searchParams?.get('redirect') ?? null);

  const { login, status, retrySession } = useAdminAuth();
  const notifications = useNotifications();
  const submitLock = React.useRef(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showHelpModal, setShowHelpModal] = useState(false);

  useScrollLock(showHelpModal);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && showHelpModal) {
        setShowHelpModal(false);
      }
    }
    if (showHelpModal) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showHelpModal]);

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace(redirectPath);
    }
  }, [status, router, redirectPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLock.current) return;
    submitLock.current = true;
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const res = await login({
        email: email.trim(),
        password: password,
        rememberMe,
      });

      if (!res.success) {
        setErrorMessage(res.error || 'Thông tin đăng nhập không hợp lệ. Vui lòng thử lại.');
        notifications.error(res.cause || new Error(), 'login');
      } else {
        notifications.success('login');
      }
    } catch {
      setErrorMessage('Không thể kết nối tới máy chủ xác thực. Vui lòng thử lại sau.');
      notifications.error(new Error('AUTH_NETWORK_ERROR'), 'login');
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  };

  if (status === 'error') {
    return (
      <ErrorState
        title="Không thể kiểm tra phiên đăng nhập"
        description="Kết nối đang gián đoạn. Vui lòng thử lại."
        onRetry={retrySession}
      />
    );
  }

  return (
    <div className="relative z-10 min-h-screen w-full max-w-full overflow-x-hidden text-slate-900 dark:text-slate-100 flex flex-col justify-center items-center px-4 py-8 sm:py-12 sm:px-6 lg:px-8 font-sans selection:bg-brand-500 selection:text-white">
      {/* Subtle clean accent glow clipped to container to prevent horizontal scrolling */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(500px,100vw)] h-[300px] bg-brand-100/40 dark:bg-brand-900/10 rounded-full blur-[120px]" />
      </div>

      {/* Main Login Card (Clean Modern Enterprise SaaS) */}
      <div className="w-full max-w-[400px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xs relative z-10 space-y-5">
        {/* Brand Logo & Header */}
        <div className="space-y-3.5">
          <div className="flex items-center gap-2.5">
            <Image
              src="/icons/icon-192x192.png"
              alt="PhoStore Logo"
              width={36}
              height={36}
              priority
              className="h-8 w-8 rounded-xl shadow-sm shadow-brand-500/20 object-contain"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
                  PhoStore
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200/80 dark:border-brand-800/80 inline-flex items-center whitespace-nowrap shrink-0">
                  Admin
                </span>
              </div>
              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                Hệ thống quản trị bán hàng
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Đăng nhập quản trị
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Nhập thông tin xác thực để truy cập hệ thống vận hành.
            </p>
          </div>
        </div>

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300 rounded-lg text-xs flex items-start gap-2.5 animate-in fade-in duration-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <span>{errorMessage}</span>
            </div>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Email Field */}
          <div>
            <label
              htmlFor="email"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Email quản trị viên
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                <Mail className="w-4 h-4" />
              </div>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="admin@sumistore.me"
                className="w-full h-10 pl-9 pr-3.5 bg-slate-50/70 dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 transition-all"
              />
            </div>
          </div>

          {/* Password Field */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Mật khẩu
              </label>
              <button
                type="button"
                onClick={() => setShowHelpModal(true)}
                className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:underline transition-colors focus:outline-hidden cursor-pointer"
              >
                Cần trợ giúp?
              </button>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Nhập mật khẩu..."
                className="w-full h-10 pl-9 pr-10 bg-slate-50/70 dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 focus:outline-hidden cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Custom Styled Remember Me Checkbox */}
          <div className="flex items-center pt-0.5">
            <label className="group flex items-center gap-2 cursor-pointer select-none">
              <Checkbox checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
              <span className="text-xs text-slate-600 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-200 transition-colors">
                Ghi nhớ phiên đăng nhập
              </span>
            </label>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || !email.trim() || !password}
              className="w-full h-10 flex items-center justify-center gap-2 px-4 rounded-lg text-xs font-semibold text-white bg-brand-500 hover:bg-brand-600 active:bg-brand-700 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 shadow-xs transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang đăng nhập...</span>
                </>
              ) : (
                <>
                  <span>Đăng nhập hệ thống</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>

        {/* Trust Badge at bottom of Card */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
          <span>Phiên làm việc được bảo vệ bằng HttpOnly Cookie</span>
        </div>
      </div>

      {/* ========================================================= */}
      {/* HELP / SUPPORT MODAL                                      */}
      {/* ========================================================= */}
      {showHelpModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowHelpModal(false)}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-dialog-backdrop cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xl border border-slate-200 dark:border-slate-800 space-y-3.5 animate-dialog-modal cursor-default"
          >
            <div className="flex items-center justify-between">
              <div className="w-8 h-8 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center border border-brand-200/60 dark:border-brand-800/60">
                <HelpCircle className="w-4 h-4" />
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                aria-label="Đóng cửa sổ hỗ trợ"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Hỗ trợ đăng nhập Quản trị viên
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Liên hệ người quản trị hệ thống nếu tài khoản bị khóa hoặc cần cấp lại mật khẩu truy
                cập.
              </p>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="w-full h-9 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
