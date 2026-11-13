'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Shield, Lock, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle, LogOut } from 'lucide-react';
import {
  fetchCustomerSession,
  resetCustomerPassword,
  logoutCustomer,
  CustomerSessionData,
  CustomerAuthError,
} from '@/lib/customer-auth-client';

export function AccountSecurity() {
  const router = useRouter();
  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);

  // Password change state
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});

  // Logout state
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCustomerSession()
      .then((data) => {
        if (active) {
          setSession(data);
          setIsLoadingSession(false);
        }
      })
      .catch(() => {
        if (active) {
          setSession({ authenticated: false });
          setIsLoadingSession(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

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
      await logoutCustomer(session?.csrfToken);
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

  return (
    <div className="space-y-6">
      {/* Password Change Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 border border-brand-200">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Đổi mật khẩu tài khoản</h2>
            <p className="text-xs text-slate-500">
              Đặt mật khẩu mới để bảo vệ tài khoản và đơn hàng của bạn.
            </p>
          </div>
        </div>

        {passwordSuccess && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
            <p className="leading-relaxed">Mật khẩu mới đã được cập nhật thành công!</p>
          </div>
        )}

        {passwordError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <p className="leading-relaxed">{passwordError}</p>
          </div>
        )}

        <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-md" noValidate>
          {/* New Password */}
          <div>
            <label
              htmlFor="security-new-password"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Mật khẩu mới (tối thiểu 8 ký tự)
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
              <span>Cập nhật mật khẩu</span>
            )}
          </button>
        </form>
      </div>

      {/* Session Security Details & Sign out */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Phiên làm việc & Đăng xuất</h2>
            <p className="text-xs text-slate-500">
              Quản lý kết nối tài khoản trên thiết bị này.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-xs text-slate-600 space-y-1.5 mb-5">
          <div className="flex justify-between py-1 border-b border-slate-200/50">
            <span className="text-slate-500">Cơ chế xác thực</span>
            <span className="font-semibold text-slate-800">Supabase Auth + Session mã hóa Server</span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-200/50">
            <span className="text-slate-500">Phương thức liên kết</span>
            <span className="font-semibold text-slate-800">
              {session?.linkedProviders && session.linkedProviders.length > 0
                ? session.linkedProviders
                    .map((p) => {
                      const norm = p.toUpperCase();
                      if (norm === 'GOOGLE') return 'Google';
                      if (norm.includes('TELEGRAM')) return 'Telegram';
                      if (norm === 'SUPABASE') return 'Email / Mật khẩu';
                      return p;
                    })
                    .join(', ')
                : isLoadingSession
                  ? 'Đang tải…'
                  : 'Chưa có thông tin định danh'}
            </span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-200/50">
            <span className="text-slate-500">Bảo vệ CSRF</span>
            <span className="font-semibold text-emerald-700">Đã kích hoạt (Double-submit token)</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-slate-500">Thời hạn phiên đăng nhập</span>
            <span className="font-semibold text-slate-800">1 giờ (Tự động làm mới an toàn)</span>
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

