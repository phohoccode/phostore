'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShieldCheck, Lock, Mail, KeyRound, AlertCircle, ArrowRight, Loader2, Sparkles, Server } from 'lucide-react';
import { useAdminAuth, DataMode } from '@/lib/auth-context';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = searchParams.get('redirect') || '/';

  const { login } = useAdminAuth();

  const [email, setEmail] = useState('owner@sumistore.me');
  const [password, setPassword] = useState('••••••••');
  const [bearerToken, setBearerToken] = useState('');
  const [selectedMode, setSelectedMode] = useState<DataMode>('DEMO');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const res = await login({
        email: email.trim(),
        password: password,
        token: bearerToken.trim() || undefined,
        mode: selectedMode,
      });

      if (!res.success) {
        setErrorMessage(res.error || 'Đăng nhập không thành công.');
      } else {
        router.push(redirectPath);
      }
    } catch {
      setErrorMessage('Đã xảy ra lỗi kết nối. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickFill = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('••••••••');
    setSelectedMode('DEMO');
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Brand Icon & Heading */}
        <div className="flex justify-center">
          <div className="w-14 h-14 rounded-2xl bg-brand-500 text-white flex items-center justify-center shadow-lg shadow-brand-500/30">
            <ShieldCheck className="w-8 h-8" />
          </div>
        </div>
        <h2 className="mt-6 text-center text-2xl font-bold tracking-tight text-slate-900">
          SumiStore Admin Portal
        </h2>
        <p className="mt-2 text-center text-xs text-slate-500">
          Hệ thống Quản trị & Vận hành Tự động Telegram Sales Bot
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white py-8 px-6 shadow-sm border border-slate-200/80 rounded-2xl sm:px-10 space-y-6">
          {/* Mode Switcher Tabs */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 block">Chế độ hoạt động</label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setSelectedMode('DEMO');
                  setErrorMessage(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium transition-all ${
                  selectedMode === 'DEMO'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Dữ liệu mẫu (Demo)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMode('LOCAL_REAL_READ');
                  setErrorMessage(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium transition-all ${
                  selectedMode === 'LOCAL_REAL_READ'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Server className="w-3.5 h-3.5" />
                Kết nối Cục bộ (API)
              </button>
            </div>
          </div>

          {/* Error Alert */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{errorMessage}</div>
            </div>
          )}

          {/* Form */}
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-slate-700">
                Địa chỉ Email Quản trị
              </label>
              <div className="mt-1.5 relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Mail className="h-4 h-4 text-slate-400" />
                </div>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@sumistore.me"
                  className="block w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 text-slate-800 placeholder-slate-400 focus:bg-white focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
                Mật khẩu
              </label>
              <div className="mt-1.5 relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Lock className="h-4 h-4 text-slate-400" />
                </div>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required={selectedMode === 'LOCAL_REAL_READ' && !bearerToken}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="block w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 text-slate-800 placeholder-slate-400 focus:bg-white focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition-colors"
                />
              </div>
            </div>

            {selectedMode === 'LOCAL_REAL_READ' && (
              <div>
                <label htmlFor="bearerToken" className="block text-xs font-semibold text-slate-700">
                  Supabase Bearer Token (Tùy chọn)
                </label>
                <div className="mt-1.5 relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <KeyRound className="h-4 h-4 text-slate-400" />
                  </div>
                  <input
                    id="bearerToken"
                    name="bearerToken"
                    type="text"
                    value={bearerToken}
                    onChange={(e) => setBearerToken(e.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="block w-full pl-9 pr-3 py-2 font-mono text-[11px] border border-slate-200 rounded-xl bg-slate-50 text-slate-800 placeholder-slate-400 focus:bg-white focus:border-brand-500 transition-colors"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Nếu kết nối API backend cục bộ (`:3001`), có thể dán Bearer Token để xác thực RLS.
                </p>
              </div>
            )}

            {/* Quick Demo Fill Buttons */}
            {selectedMode === 'DEMO' && (
              <div className="pt-1">
                <p className="text-[11px] font-medium text-slate-500 mb-1.5">Tài khoản demo sẵn có:</p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickFill('owner@sumistore.me')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 text-[11px] font-medium text-slate-700 transition-colors"
                  >
                    Owner (Chủ shop)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickFill('admin@sumistore.me')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 text-[11px] font-medium text-slate-700 transition-colors"
                  >
                    Admin (Vận hành)
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-xl text-xs font-semibold text-white bg-brand-500 hover:bg-brand-600 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-60 transition-colors shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Đang xác thực...
                  </>
                ) : (
                  <>
                    Vào Bảng Quản trị
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Security Notice Footer */}
        <div className="mt-6 text-center text-[11px] text-slate-400 leading-relaxed">
          <p>Phiên bản quản trị nội bộ SumiStore P06 • Quyền truy cập được xác minh phía máy chủ.</p>
          <p className="mt-0.5">Tuyệt đối không chia sẻ khóa truy cập hoặc mật khẩu phiên làm việc.</p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="w-8 h-8 border-3 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

