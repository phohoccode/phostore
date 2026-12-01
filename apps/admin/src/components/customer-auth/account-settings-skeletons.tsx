'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Copy } from 'lucide-react';
import { StatusBadge } from '@/components/Badge';

/**
 * Skeleton cho trang Cài đặt tài khoản (/account/settings)
 */
export function AccountSettingsSkeleton() {
  return (
    <div className="space-y-8 font-sans">
      <div className="space-y-4">
        <div className="border-b border-slate-200/80 pb-3">
          <h3 className="text-sm font-bold text-slate-900">Thông tin định danh khách hàng</h3>
        </div>

        <div className="divide-y divide-slate-200/80 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5 first:pt-1">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Mã tài khoản
              </span>
              <div className="h-5 w-36 rounded-none bg-slate-200 animate-pulse font-mono mt-1" />
            </div>
            <div className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-none border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-400">
              <Copy className="h-3.5 w-3.5" />
              <span>Sao chép ID</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Địa chỉ email đăng ký
              </span>
              <div className="h-5 w-48 rounded-none bg-slate-200 animate-pulse mt-1" />
            </div>
            <StatusBadge
              tone="success"
              icon={<CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
              className="self-start sm:self-center"
            >
              Email đã xác thực
            </StatusBadge>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3.5 last:pb-1">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Ngày tạo tài khoản
              </span>
              <div className="h-4 w-32 rounded-none bg-slate-200 animate-pulse mt-1" />
            </div>
          </div>
        </div>
      </div>

      <div className="pt-2 space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Khu vực quản lý liên quan
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Link
            href="/account/security"
            className="group rounded-none border border-slate-200/90 bg-white p-4.5 sm:p-5 hover:border-brand-400 transition-colors flex flex-col justify-between"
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
            className="group rounded-none border border-slate-200/90 bg-white p-4.5 sm:p-5 hover:border-[#2AABEE] transition-colors flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800 group-hover:text-[#0088cc] transition-colors">
                Liên kết tài khoản
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#2AABEE] group-hover:translate-x-1 transition-all shrink-0" />
            </div>
            <p className="mt-2 text-xs text-slate-500 leading-relaxed group-hover:text-slate-600 transition-colors">
              Xem tình trạng liên kết Google, Email và kết nối tài khoản với Telegram Bot.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho thẻ/trang Liên kết Telegram (/account/telegram)
 */
export function AccountTelegramSkeleton() {
  return (
    <div
      className="space-y-8 font-sans animate-pulse"
      aria-busy="true"
      aria-label="Đang tải trạng thái Telegram"
    >
      <div className="space-y-4">
        <div className="border-b border-slate-200/80 pb-3 space-y-1.5">
          <div className="h-4 w-56 max-w-full rounded-none bg-slate-200" />
          <div className="h-3 w-80 max-w-full rounded-none bg-slate-100" />
        </div>
        <div className="space-y-4">
          <div className="h-3.5 w-96 max-w-full rounded-none bg-slate-100" />
          <div className="control w-48 bg-slate-200" />
        </div>
      </div>

      <div className="border-t border-slate-200/80 pt-6 space-y-4">
        <div className="border-b border-slate-200/80 pb-3 space-y-1.5">
          <div className="h-4 w-52 max-w-full rounded-none bg-slate-200" />
          <div className="h-3 w-72 max-w-full rounded-none bg-slate-100" />
        </div>
        <div className="space-y-3">
          <div className="h-3.5 w-full max-w-lg rounded-none bg-slate-100" />
          <div className="control w-52 bg-slate-100 border border-slate-200" />
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Liên kết tài khoản (/account/connections)
 */
export function AccountConnectionsSkeleton() {
  return (
    <div className="space-y-8 font-sans">
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Các phương thức đăng nhập</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Các tài khoản bạn đã liên kết để đăng nhập và đồng bộ đơn hàng.
            </p>
          </div>
          <span className="text-xs text-slate-400 animate-pulse">Đang kiểm tra...</span>
        </div>

        <div className="divide-y divide-slate-200/80">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Email & Mật khẩu</h4>
                <div className="skeleton-badge w-20 bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Xác thực tài khoản qua email và mật khẩu an toàn.
              </p>
            </div>
            <div className="h-4 w-28 rounded-none bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Tài khoản Google</h4>
                <div className="skeleton-badge w-20 bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Đăng nhập nhanh bằng tài khoản Google của bạn.
              </p>
            </div>
            <div className="h-4 w-28 rounded-none bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Telegram trên web</h4>
                <div className="skeleton-badge w-20 bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Đăng nhập nhanh bằng tài khoản Telegram trực tiếp trên trình duyệt.
              </p>
            </div>
            <div className="h-4 w-28 rounded-none bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 last:pb-0">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Telegram Bot PhoStore</h4>
                <div className="skeleton-badge w-20 bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Đồng bộ đơn hàng và nhận thông báo trực tiếp qua bot Telegram.
              </p>
            </div>
            <div className="h-4 w-28 rounded-none bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>
        </div>
      </div>

      <AccountTelegramSkeleton />
    </div>
  );
}

/**
 * Skeleton cho trang Ví của tôi (/account/wallet)
 */
export function AccountWalletSkeleton() {
  return (
    <div
      className="space-y-6 font-sans animate-pulse"
      aria-busy="true"
      aria-label="Đang tải ví của tôi"
    >
      <div className="rounded-none border border-slate-200/90 bg-white p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-none bg-slate-200 shrink-0" />
            <div className="space-y-2">
              <div className="h-3.5 w-28 rounded-none bg-slate-200" />
              <div className="h-9 w-44 rounded-none bg-slate-200" />
              <div className="h-3 w-32 rounded-none bg-slate-100" />
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="h-11 w-11 rounded-none bg-slate-200" />
            <div className="h-11 w-36 rounded-none bg-slate-200" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pb-6 border-b border-slate-200/80">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="flex items-start gap-3 rounded-none bg-slate-50 p-3.5 border border-slate-100"
          >
            <div className="h-8 w-8 rounded-none bg-slate-200 shrink-0" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-3.5 w-28 rounded-none bg-slate-200" />
              <div className="h-3 w-full rounded-none bg-slate-100" />
              <div className="h-3 w-3/4 rounded-none bg-slate-100" />
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div className="h-5 w-44 rounded-none bg-slate-200" />
          <div className="h-4 w-16 rounded-none bg-slate-100" />
        </div>
        <div className="space-y-3 pt-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 w-full rounded-none bg-slate-100" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Bảo mật & Đăng nhập (/account/security)
 */
export function AccountSecuritySkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12 items-start font-sans">
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Bảo mật tài khoản</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Đang tải cài đặt phương thức xác thực và bảo mật...
            </p>
          </div>
        </div>

        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <div className="h-3.5 w-28 rounded-none bg-slate-200 animate-pulse" />
            <div className="form-field w-full bg-slate-100 animate-pulse" />
          </div>

          <div className="space-y-1.5">
            <div className="h-3.5 w-36 rounded-none bg-slate-200 animate-pulse" />
            <div className="form-field w-full bg-slate-100 animate-pulse" />
          </div>

          <div className="pt-1">
            <div className="control w-36 bg-slate-200 animate-pulse" />
          </div>
        </div>
      </div>

      <div className="space-y-4 border-t border-slate-200/80 pt-6 md:border-t-0 md:pt-0">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Phiên làm việc & Đăng xuất</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Quản lý kết nối tài khoản trên thiết bị này.
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <div className="h-4 w-full rounded-none bg-slate-100 animate-pulse" />
          <div className="h-4 w-full rounded-none bg-slate-100 animate-pulse" />
          <div className="h-4 w-full rounded-none bg-slate-100 animate-pulse" />
          <div className="h-4 w-3/4 rounded-none bg-slate-100 animate-pulse" />
          <div className="pt-2">
            <div className="control w-44 bg-slate-200 animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}
