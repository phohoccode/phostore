'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  User,
  ShieldCheck,
  Link2,
  Mail,
  Calendar,
  CheckCircle2,
  ArrowRight,
  Loader2,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import {
  fetchCustomerMe,
  formatDateTime,
  type CustomerProfileData,
} from '@/lib/customer-dashboard-client';
import { fetchCustomerSession, type CustomerSessionData } from '@/lib/customer-auth-client';
import { AccountSettingsSkeleton } from '@/components/customer-auth/account-skeletons';

export default function AccountSettingsPage() {
  const [profile, setProfile] = useState<CustomerProfileData | null>(null);
  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let active = true;

    Promise.allSettled([fetchCustomerMe(), fetchCustomerSession()]).then(
      ([profRes, sessRes]) => {
        if (!active) return;
        if (profRes.status === 'fulfilled') {
          setProfile(profRes.value);
        }
        if (sessRes.status === 'fulfilled') {
          setSession(sessRes.value);
        }
        setIsLoading(false);
      },
    );

    return () => {
      active = false;
    };
  }, []);

  const customerId = profile?.customerId || session?.customerId;
  const email = profile?.email || session?.email;

  const copyId = () => {
    if (!customerId) return;
    navigator.clipboard.writeText(customerId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <AccountShell
      title="Cài đặt tài khoản"
      description="Quản lý thông tin hồ sơ định danh, ngày khởi tạo và cấu hình tài khoản."
    >
      <div className="space-y-6">
        {isLoading ? (
          <AccountSettingsSkeleton />
        ) : (
          <>
            {/* Account Profile Card */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
              <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-4">
                Thông tin định danh khách hàng
              </h3>

              <div className="mt-5 space-y-4">
                {/* Customer ID */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 border border-slate-100">
                  <div>
                    <span className="text-xs font-semibold text-slate-500 block">
                      Mã khách hàng (Customer ID)
                    </span>
                    <span className="font-mono text-sm font-bold text-slate-900 mt-0.5 block">
                      {customerId || 'Chưa xác định'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={copyId}
                    className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Sao chép ID</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Email Address */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 border border-slate-100">
                  <div>
                    <span className="text-xs font-semibold text-slate-500 block">
                      Địa chỉ email đăng ký
                    </span>
                    <span className="text-sm font-bold text-slate-900 mt-0.5 block">
                      {email || 'Tài khoản liên kết Telegram (Không dùng email)'}
                    </span>
                  </div>
                  {email && (
                    <span className="inline-flex items-center gap-1 self-start sm:self-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Email đã xác thực
                    </span>
                  )}
                </div>

                {/* Account Created At */}
                {profile?.createdAt && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 border border-slate-100">
                    <div>
                      <span className="text-xs font-semibold text-slate-500 block">
                        Ngày tạo tài khoản
                      </span>
                      <span className="text-sm font-medium text-slate-900 mt-0.5 block">
                        {formatDateTime(profile.createdAt)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Navigation shortcuts to other sections */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Link
                href="/account/security"
                className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle hover:border-brand-300 hover:shadow-card transition"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-100 transition">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition" />
                </div>
                <h4 className="mt-4 text-sm font-bold text-slate-900">Bảo mật & Đăng nhập</h4>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Thay đổi mật khẩu, kiểm tra phiên đăng nhập và đăng xuất khỏi mọi thiết bị.
                </p>
              </Link>

              <Link
                href="/account/connections"
                className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle hover:border-[#2AABEE]/40 hover:shadow-card transition"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#0088cc] group-hover:bg-[#2AABEE]/20 transition">
                    <Link2 className="h-5 w-5" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#2AABEE] group-hover:translate-x-0.5 transition" />
                </div>
                <h4 className="mt-4 text-sm font-bold text-slate-900">Liên kết tài khoản</h4>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Xem tình trạng liên kết Google, Email và kết nối định danh với Telegram Bot.
                </p>
              </Link>
            </div>
          </>
        )}
      </div>
    </AccountShell>
  );
}
