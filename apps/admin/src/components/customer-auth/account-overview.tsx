'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { User, Shield, Send, CheckCircle2, AlertCircle, ArrowRight, KeyRound, ExternalLink, Loader2 } from 'lucide-react';
import { fetchCustomerSession, CustomerSessionData } from '@/lib/customer-auth-client';

export function AccountOverview() {
  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchCustomerSession()
      .then((data) => {
        if (active) {
          setSession(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setSession({ authenticated: false });
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
        <p className="mt-2 text-xs text-slate-500">Đang tải thông tin tài khoản...</p>
      </div>
    );
  }

  const emailDisplay = session?.email || 'Chưa thiết lập (Tài khoản Telegram)';
  const customerIdShort = session?.customerId ? session.customerId.slice(0, 8) : '--------';

  return (
    <div className="space-y-6">
      {/* Profile Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 font-bold text-xl border border-brand-200">
              {session?.email ? session.email[0].toUpperCase() : 'U'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  {session?.email ? session.email.split('@')[0] : `Khách hàng #${customerIdShort}`}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  Đã xác thực
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Mã định danh khách hàng (ID): <span className="font-mono text-slate-700">{session?.customerId}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
            <span className="text-xs font-semibold text-slate-500 block">Địa chỉ email</span>
            <span className="text-sm font-medium text-slate-900 mt-0.5 block truncate">
              {emailDisplay}
            </span>
          </div>
          <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
            <span className="text-xs font-semibold text-slate-500 block">Phiên đăng nhập</span>
            <span className="text-sm font-medium text-slate-900 mt-0.5 block">
              Cookie HttpOnly mã hóa AES-256
            </span>
          </div>
        </div>

        {/* Authoritative Linked Providers */}
        <div className="mt-4 rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
          <span className="text-xs font-semibold text-slate-500 block mb-2">Phương thức xác thực đã liên kết</span>
          <div className="flex flex-wrap gap-2">
            {session?.linkedProviders && session.linkedProviders.length > 0 ? (
              session.linkedProviders.map((provider) => {
                const norm = provider.toUpperCase();
                const isGoogle = norm === 'GOOGLE';
                const isTelegram = norm.includes('TELEGRAM');
                const isEmail = norm === 'SUPABASE';
                return (
                  <span
                    key={provider}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>
                      {isGoogle ? 'Google' : isTelegram ? 'Telegram' : isEmail ? 'Email / Mật khẩu' : provider}
                    </span>
                  </span>
                );
              })
            ) : (
              <span className="text-xs text-slate-400">Chưa có thông tin định danh</span>
            )}
          </div>
        </div>
      </div>

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Security Navigation */}
        <Link
          href="/account/security"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle transition hover:border-brand-300 hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 group-hover:bg-brand-50 group-hover:text-brand-600 transition">
              <Shield className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition" />
          </div>
          <h3 className="mt-4 text-sm font-bold text-slate-900">Bảo mật & Đăng nhập</h3>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Đổi mật khẩu tài khoản, kiểm tra thông tin phiên làm việc và đăng xuất an toàn.
          </p>
        </Link>

        {/* Telegram Navigation */}
        <Link
          href="/account/telegram"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle transition hover:border-[#2AABEE]/40 hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#2AABEE] group-hover:bg-[#2AABEE]/20 transition">
              <Send className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#2AABEE] group-hover:translate-x-0.5 transition" />
          </div>
          <h3 className="mt-4 text-sm font-bold text-slate-900">Liên kết Telegram</h3>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Kết nối với Telegram Bot để đồng bộ đơn hàng và nhận thông báo cập nhật tài nguyên.
          </p>
        </Link>
      </div>

      {/* System Invariant Note */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 text-xs text-slate-500">
        <p className="font-semibold text-slate-700 mb-1">Quyền riêng tư & Xác minh danh tính</p>
        <p className="leading-relaxed">
          PhoStore không hiển thị số liệu ảo hay dữ liệu mẫu. Mọi thông tin tài khoản hiển thị tại đây phản ánh chính xác trạng thái xác thực từ máy chủ bảo mật.
        </p>
      </div>
    </div>
  );
}

