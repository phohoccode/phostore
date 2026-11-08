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
  Check,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/auth-context';
import { safeAdminRedirect } from '@/lib/auth-navigation';
import { ErrorState } from '@/components/ErrorState';
import { useNotifications } from '@/lib/notifications';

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

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && showHelpModal) {
        setShowHelpModal(false);
      }
    }
    if (showHelpModal) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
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
    <div className="min-h-screen bg-surface-bg flex flex-col justify-center items-center px-4 py-12 sm:px-6 lg:px-8 font-sans selection:bg-brand-500 selection:text-white relative overflow-hidden">
      {/* ========================================================= */}
      {/* AMBIENT EMERALD MESH GLOW & MICRO-GRID PATTERN             */}
      {/* ========================================================= */}
      {/* Top-Left Ambient Emerald Mesh Glow (brand-100/50) */}
      <div className="absolute -top-40 -left-40 w-[520px] h-[520px] bg-brand-100/50 rounded-full blur-[140px] pointer-events-none" />

      {/* Bottom-Right Ambient Emerald Glow (brand-50/70) */}
      <div className="absolute -bottom-40 -right-40 w-[520px] h-[520px] bg-brand-50/70 rounded-full blur-[140px] pointer-events-none" />

      {/* Center Ambient Glow behind Card */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[680px] h-[480px] bg-brand-100/30 rounded-full blur-[160px] pointer-events-none" />

      {/* Subtle Micro-Grid Dot Matrix */}
      <div className="absolute inset-0 bg-[radial-gradient(#cbd5e1_1.2px,transparent_1.2px)] [background-size:24px_24px] opacity-40 pointer-events-none [mask-image:radial-gradient(ellipse_75%_75%_at_50%_50%,#000_50%,transparent_100%)]" />

      {/* Subtle Fine Linear Grid Accent */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#e2e8f030_1px,transparent_1px),linear-gradient(to_bottom,#e2e8f030_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none [mask-image:radial-gradient(ellipse_80%_80%_at_50%_50%,#000_40%,transparent_100%)]" />

      {/* ========================================================= */}
      {/* MAIN LOGIN CARD (CLEAN LIGHT DASHBOARD THEME)             */}
      {/* ========================================================= */}
      <div className="w-full max-w-[420px] bg-white border border-slate-200/90 rounded-3xl p-7 sm:p-9 shadow-elevated relative z-10 space-y-6">
        {/* Brand Logo & Header */}
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-brand-500 text-white flex items-center justify-center font-bold text-lg shadow-sm shadow-brand-500/20">
              S
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm text-slate-900">
                  SumiStore
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">
                  Admin
                </span>
              </div>
              <p className="text-[10px] text-slate-400">Hệ thống quản trị bán hàng</p>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Đăng nhập quản trị</h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Nhập thông tin xác thực để truy cập hệ thống vận hành.
            </p>
          </div>
        </div>

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-start gap-2.5 animate-in fade-in slide-in-from-top-1 duration-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1 leading-relaxed">
              <span>{errorMessage}</span>
            </div>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Email Field */}
          <div>
            <label htmlFor="email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email quản trị viên
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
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
                className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50/60 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 transition-all outline-hidden"
              />
            </div>
          </div>

          {/* Password Field */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
                Mật khẩu
              </label>
              <button
                type="button"
                onClick={() => setShowHelpModal(true)}
                className="text-[11px] font-semibold text-brand-600 hover:text-brand-700 hover:underline transition-colors focus:outline-hidden cursor-pointer"
              >
                Cần trợ giúp?
              </button>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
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
                placeholder="Nhập mật khẩu quản trị..."
                className="w-full pl-10 pr-10 py-2.5 bg-slate-50/60 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 transition-all outline-hidden"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 focus:outline-hidden cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Custom Styled Remember Me Checkbox */}
          <div className="flex items-center pt-1">
            <label className="group flex items-center gap-2.5 cursor-pointer select-none">
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="peer sr-only"
                />
                <div
                  className={`w-4 h-4 rounded-md border flex items-center justify-center transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-2 ${
                    rememberMe
                      ? 'bg-brand-500 border-brand-500 text-white shadow-xs shadow-brand-500/30'
                      : 'bg-white border-slate-300 group-hover:border-slate-400 text-transparent'
                  }`}
                >
                  <Check
                    className={`w-3 h-3 stroke-[3] transition-transform duration-150 ${
                      rememberMe ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
                    }`}
                  />
                </div>
              </div>
              <span className="text-xs text-slate-600 group-hover:text-slate-900 transition-colors">
                Ghi nhớ phiên đăng nhập
              </span>
            </label>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || !email.trim() || !password}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-semibold text-white bg-brand-500 hover:bg-brand-600 active:bg-brand-700 active:scale-[0.99] focus:outline-hidden focus:ring-4 focus:ring-brand-500/20 shadow-md shadow-brand-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none cursor-pointer"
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
        <div className="pt-5 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-brand-600 shrink-0" />
          <span>Phiên làm việc được bảo vệ</span>
        </div>
      </div>

      {/* ========================================================= */}
      {/* HELP / SUPPORT MODAL (LIGHT DASHBOARD THEME)              */}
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
            className="w-full max-w-sm bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-4 animate-dialog-modal cursor-default"
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200/60">
                <HelpCircle className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                aria-label="Đóng cửa sổ hỗ trợ"
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-all hover:scale-105 active:scale-95 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Hỗ trợ đăng nhập Quản trị viên</h3>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Liên hệ người quản trị nếu tài khoản bị khóa hoặc quên mật khẩu.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer"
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

