'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from 'lucide-react';
import {
  resetCustomerPassword,
  CustomerSessionData,
  CustomerAuthError,
} from '@/lib/customer-auth-client';
import { useCustomerAuth } from '@/lib/customer-auth-context';

export function AccountSecurity() {
  const router = useRouter();
  const { session, isLoading: isLoadingSession, logout } = useCustomerAuth();

  const hasGoogle = Boolean(
    session?.linkedProviders?.some((p) => p.toUpperCase() === 'GOOGLE'),
  );

  // Password change state
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [showCustomPasswordForm, setShowCustomPasswordForm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});

  // Logout state
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const validatePassword = () => {
    const errs: { password?: string; confirmPassword?: string } = {};

    if (!password) {
      errs.password = 'Vui lòng nhập mật khẩu mới.';
    } else if (password.length < 8) {
      errs.password = 'Mật khẩu mới phải có ít nhất 8 ký tự.';
    } else if (password.length > 128) {
      errs.password = 'Mật khẩu không được vượt quá 128 ký tự.';
    }

    if (!confirmPassword) {
      errs.confirmPassword = 'Vui lòng xác nhận mật khẩu mới.';
    } else if (password !== confirmPassword) {
      errs.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validatePassword()) return;

    setIsChangingPassword(true);
    setPasswordError(null);
    setPasswordSuccess(false);

    try {
      await resetCustomerPassword(password, session?.csrfToken);
      setPasswordSuccess(true);
      setPassword('');
      setConfirmPassword('');
      setIsChangingPassword(false);
    } catch (err) {
      setIsChangingPassword(false);
      if (err instanceof CustomerAuthError) {
        setPasswordError(err.message);
      } else {
        setPasswordError('Không thể cập nhật mật khẩu. Vui lòng thử lại.');
      }
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      router.push('/login');
      router.refresh();
    } catch {
      window.location.href = '/login';
    }
  };

  if (isLoadingSession) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
        <p className="mt-2 text-xs text-slate-500">Đang tải cài đặt bảo mật...</p>
      </div>
    );
  }

  const renderPasswordForm = (isBackupMode = false) => (
    <div className="space-y-4">
      {passwordSuccess && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          <p className="leading-relaxed">
            {isBackupMode
              ? 'Mật khẩu dự phòng đã được thiết lập thành công! Bạn có thể dùng mật khẩu này để đăng nhập cùng email.'
              : 'Mật khẩu mới đã được cập nhật thành công!'}
          </p>
        </div>
      )}

      {passwordError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
          <p className="leading-relaxed">{passwordError}</p>
        </div>
      )}

      <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
        {/* New Password */}
        <div>
          <label
            htmlFor="security-new-password"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            {isBackupMode ? 'Mật khẩu đăng nhập mới (tối thiểu 8 ký tự)' : 'Mật khẩu mới (tối thiểu 8 ký tự)'}
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Lock className="h-4 w-4" />
            </div>
            <input
              id="security-new-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
              placeholder="Nhập mật khẩu mới"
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

        {/* Confirm New Password */}
        <div>
          <label
            htmlFor="security-confirm-password"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Xác nhận mật khẩu mới
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <Lock className="h-4 w-4" />
            </div>
            <input
              id="security-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }
              }}
              placeholder="Nhập lại mật khẩu mới"
              className={`block w-full min-h-[44px] rounded-xl border pl-9 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 ${
                fieldErrors.confirmPassword ? 'border-rose-300 bg-rose-50/30' : 'border-slate-200 bg-white'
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

        <button
          type="submit"
          disabled={isChangingPassword}
          className="flex min-h-[44px] sm:w-auto w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-60"
        >
          {isChangingPassword ? (
            <Loader2 className="h-4 w-4 animate-spin text-white" />
          ) : (
            <span>{isBackupMode ? 'Lưu mật khẩu dự phòng' : 'Cập nhật mật khẩu'}</span>
          )}
        </button>
      </form>
    </div>
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12 items-start font-sans">
      {/* 1. Auth & Password Section */}
      <div className="space-y-4">
        {hasGoogle ? (
          <div className="space-y-4">
            <div className="border-b border-slate-200/80 pb-3">
              <h2 className="text-sm font-bold text-slate-900">Xác thực tài khoản Google</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tài khoản của bạn được liên kết và quản lý qua Google OAuth an toàn.
              </p>
            </div>

            {/* Google Authentication Status Card */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-50 border border-slate-200 shadow-2xs">
                  <svg className="h-5 w-5" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Bảo mật bởi Google</h3>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      Đang kích hoạt
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Tài khoản của bạn (<strong className="text-slate-800">{session?.email || 'Google'}</strong>) đăng nhập nhanh một chạm qua Google OAuth. Bạn không cần ghi nhớ hoặc nhập mật khẩu trên PhoStore.
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <span className="text-[11px]">Không yêu cầu mật khẩu PhoStore</span>
                <a
                  href="https://myaccount.google.com/security"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700 hover:underline text-xs"
                >
                  <span>Cài đặt bảo mật Google</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            {/* Optional Password Creation Accordion */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowCustomPasswordForm(!showCustomPasswordForm)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-600 transition"
              >
                {showCustomPasswordForm ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Thu gọn thiết lập mật khẩu dự phòng</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    <span>Bạn muốn thiết lập thêm mật khẩu dự phòng?</span>
                  </>
                )}
              </button>

              {showCustomPasswordForm && (
                <div className="mt-3 p-4 sm:p-5 rounded-2xl border border-slate-200/90 bg-slate-50/60 space-y-4">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800">Mật khẩu đăng nhập bổ sung</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                      Thiết lập mật khẩu nếu bạn muốn có thêm tùy chọn đăng nhập trực tiếp bằng Email & Mật khẩu bên cạnh tài khoản Google.
                    </p>
                  </div>
                  {renderPasswordForm(true)}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="border-b border-slate-200/80 pb-3">
              <h2 className="text-sm font-bold text-slate-900">Đổi mật khẩu tài khoản</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Đặt mật khẩu mới để bảo vệ tài khoản và đơn hàng của bạn.
              </p>
            </div>
            {renderPasswordForm(false)}
          </div>
        )}
      </div>

      {/* 2. Session Security Details & Sign out */}
      <div className="space-y-4 border-t border-slate-200/80 pt-6 md:border-t-0 md:pt-0">
        <div className="border-b border-slate-200/80 pb-3">
          <h2 className="text-sm font-bold text-slate-900">Phiên làm việc & Đăng xuất</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Quản lý kết nối tài khoản trên thiết bị này.
          </p>
        </div>

        <div className="divide-y divide-slate-200/80 text-xs text-slate-600 mb-6">
          <div className="flex items-center justify-between py-2.5 gap-3">
            <span className="text-slate-500 shrink-0">Cơ chế xác thực</span>
            <span className="font-semibold text-slate-800 text-right">Supabase Auth + Session mã hóa Server</span>
          </div>
          <div className="flex items-center justify-between py-2.5 gap-3">
            <span className="text-slate-500 shrink-0">Phương thức liên kết</span>
            <span className="font-semibold text-slate-800 text-right">
              {session?.linkedProviders && session.linkedProviders.length > 0
                ? Array.from(
                    new Set(
                      session.linkedProviders
                        .map((p) => {
                          const norm = p.toUpperCase();
                          if (norm === 'GOOGLE') return 'Google';
                          if (norm.includes('TELEGRAM')) return 'Telegram';
                          if (norm === 'SUPABASE') {
                            return hasGoogle ? null : 'Email / Mật khẩu';
                          }
                          return p;
                        })
                        .filter(Boolean),
                    ),
                  ).join(', ')
                : isLoadingSession
                  ? 'Đang tải…'
                  : 'Chưa có thông tin định danh'}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5 gap-3">
            <span className="text-slate-500 shrink-0">Bảo vệ CSRF</span>
            <span className="font-semibold text-emerald-700 text-right">Đã kích hoạt (Double-submit token)</span>
          </div>
          <div className="flex items-center justify-between py-2.5 gap-3">
            <span className="text-slate-500 shrink-0">Thời hạn phiên đăng nhập</span>
            <span className="font-semibold text-slate-800 text-right">1 giờ (Tự động làm mới an toàn)</span>
          </div>
        </div>

        <div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="flex min-h-[44px] sm:w-auto w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-5 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-rose-500 active:scale-[0.99] disabled:opacity-60"
          >
            {isLoggingOut ? (
              <Loader2 className="h-4 w-4 animate-spin text-rose-600" />
            ) : (
              <LogOut className="h-4 w-4 text-rose-600" />
            )}
            <span>Đăng xuất khỏi thiết bị này</span>
          </button>
        </div>
      </div>
    </div>
  );
}

