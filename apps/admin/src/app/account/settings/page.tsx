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
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { AccountSettingsSkeleton } from '@/components/customer-auth/account-skeletons';
import { StatusBadge } from '@/components/Badge';

export default function AccountSettingsPage() {
  const [profile, setProfile] = useState<CustomerProfileData | null>(null);
  const { session } = useCustomerAuth();
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let active = true;

    fetchCustomerMe().then(
      (prof) => {
        if (!active) return;
        setProfile(prof);
        setIsLoading(false);
      },
      () => {
        if (!active) return;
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
            {/* Account Profile Flat Section */}
            <div className="space-y-4">
              <div className="border-b border-slate-200/80 pb-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Thông tin định danh khách hàng
                </h3>
              </div>

              <div className="divide-y divide-slate-200/80 text-xs">
                {/* Customer ID */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5 first:pt-1">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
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
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Địa chỉ email đăng ký
                    </span>
                    <span className="text-sm font-bold text-slate-900 mt-0.5 block">
                      {email || 'Tài khoản liên kết Telegram (Không dùng email)'}
                    </span>
                  </div>
                  {email && (
                    <StatusBadge
                      tone="success"
                      icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      className="self-start sm:self-center"
                    >
                      Email đã xác thực
                    </StatusBadge>
                  )}
                </div>

                {/* Account Created At */}
                {profile?.createdAt && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5 last:pb-1">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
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

            {/* Navigation shortcuts to other sections - Card-based navigation */}
            <div className="pt-2 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Khu vực quản lý liên quan
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Link
                  href="/account/security"
                  className="group rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-subtle hover:border-brand-400 hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-800 group-hover:text-brand-600 transition-colors">
                      Bảo mật & Đăng nhập
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-1 transition-all shrink-0" />
                  </div>
                  <p className="mt-2 text-xs text-slate-500 leading-relaxed group-hover:text-slate-600 transition-colors">
                    Thay đổi mật khẩu, kiểm tra phiên đăng nhập và đăng xuất khỏi mọi thiết bị.
                  </p>
                </Link>

                <Link
                  href="/account/connections"
                  className="group rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-subtle hover:border-[#2AABEE] hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-800 group-hover:text-[#0088cc] transition-colors">
                      Liên kết tài khoản
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#2AABEE] group-hover:translate-x-1 transition-all shrink-0" />
                  </div>
                  <p className="mt-2 text-xs text-slate-500 leading-relaxed group-hover:text-slate-600 transition-colors">
                    Xem tình trạng liên kết Google, Email và kết nối định danh với Telegram Bot.
                  </p>
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </AccountShell>
  );
}
