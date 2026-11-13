'use client';

import React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ShoppingBag,
  CreditCard,
  Clock,
  ArrowRight,
  Download,
  Link2,
  ShieldCheck,
  ArrowLeft,
  Search,
  FileText,
  Mail,
  Send,
  Copy,
  ExternalLink,
} from 'lucide-react';

/**
 * Skeleton cho trang Dashboard Tổng quan (/account)
 * Giữ nguyên các khối tĩnh: Profile header, Quick Nav cards, KPI card labels; chỉ pulse giá trị dữ liệu từ API
 */
export function AccountOverviewSkeleton() {
  return (
    <div className="space-y-6">
      {/* 1. Profile Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 font-bold text-xl border border-brand-200">
              P
            </div>
            <div>
              <div className="flex items-center gap-2">
                <div className="h-5 w-36 rounded-md bg-slate-200 animate-pulse" />
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  Đã xác thực
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                <span>Mã khách hàng:</span>
                <span className="inline-block h-3.5 w-24 rounded bg-slate-200 animate-pulse font-mono" />
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/account/settings"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
            >
              <span>Xem thông tin tài khoản</span>
            </Link>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100 space-y-1">
            <span className="text-xs font-semibold text-slate-500 block">Địa chỉ email</span>
            <div className="h-4 w-36 rounded bg-slate-200 animate-pulse mt-0.5" />
          </div>
          <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
            <span className="text-xs font-semibold text-slate-500 block">Phiên làm việc</span>
            <span className="text-sm font-medium text-slate-900 mt-0.5 block">
              Cookie HttpOnly chuẩn SameSite
            </span>
          </div>
          <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100 sm:col-span-2 lg:col-span-1">
            <span className="text-xs font-semibold text-slate-500 block">
              Phương thức đăng nhập
            </span>
            <div className="mt-1 flex flex-wrap gap-1.5 animate-pulse">
              <div className="h-5 w-16 rounded bg-slate-200" />
              <div className="h-5 w-16 rounded bg-slate-200" />
            </div>
          </div>
        </div>
      </div>

      {/* 2. KPI Metrics Grid */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
            Thống kê tài khoản
          </h3>
          <span className="text-xs font-medium text-slate-400 flex items-center gap-1">
            <span>Tổng chi tiêu:</span>
            <span className="inline-block h-4 w-16 rounded bg-slate-200 animate-pulse" />
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {/* Total orders */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs font-semibold">Tổng đơn hàng</span>
              <ShoppingBag className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-2 h-7 w-12 rounded bg-slate-200 animate-pulse" />
            <p className="mt-1 text-[11px] text-slate-400">Toàn bộ lịch sử</p>
          </div>

          {/* Paid orders */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
            <div className="flex items-center justify-between text-blue-600">
              <span className="text-xs font-semibold">Đã thanh toán</span>
              <CreditCard className="h-4 w-4 text-blue-500" />
            </div>
            <div className="mt-2 h-7 w-12 rounded bg-slate-200 animate-pulse" />
            <p className="mt-1 text-[11px] text-slate-400">Giao dịch hoàn tất</p>
          </div>

          {/* Delivered orders */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
            <div className="flex items-center justify-between text-emerald-600">
              <span className="text-xs font-semibold">Đã giao hàng</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <div className="mt-2 h-7 w-12 rounded bg-slate-200 animate-pulse" />
            <p className="mt-1 text-[11px] text-slate-400">Sẵn sàng tải xuống</p>
          </div>

          {/* Pending orders */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
            <div className="flex items-center justify-between text-amber-600">
              <span className="text-xs font-semibold">Đang xử lý</span>
              <Clock className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 h-7 w-12 rounded bg-slate-200 animate-pulse" />
            <p className="mt-1 text-[11px] text-slate-400">Chờ thanh toán / bàn giao</p>
          </div>
        </div>
      </div>

      {/* 3. Recent Orders Section */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Đơn hàng gần đây</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cập nhật đồng bộ tức thời từ kênh Website và Telegram Bot PhoStore.
            </p>
          </div>
          <Link
            href="/account/orders"
            className="group inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 shrink-0"
          >
            <span>Xem tất cả</span>
            <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition" />
          </Link>
        </div>

        <div className="mt-4 divide-y divide-slate-100 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
            >
              <div className="flex items-start sm:items-center gap-3">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4 w-44 rounded bg-slate-200" />
                    <div className="h-4 w-20 rounded-full bg-slate-200" />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-16 rounded bg-slate-200" />
                    <div className="h-3 w-12 rounded bg-slate-200" />
                    <div className="h-3.5 w-20 rounded bg-slate-200" />
                    <div className="h-3 w-28 rounded bg-slate-200" />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 self-end sm:self-center">
                <div className="h-4 w-20 rounded bg-slate-200" />
                <div className="h-7 w-16 rounded-lg bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Quick Navigation Cards - 100% Static Real UI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Order History */}
        <Link
          href="/account/orders"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle transition hover:border-brand-300 hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-100 transition">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition" />
          </div>
          <h4 className="mt-4 text-sm font-bold text-slate-900">Lịch sử đơn hàng</h4>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Tra cứu toàn bộ đơn hàng hợp nhất giữa Website và Telegram Bot.
          </p>
        </Link>

        {/* Purchases */}
        <Link
          href="/account/purchases"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle transition hover:border-brand-300 hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100 transition">
              <Download className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition" />
          </div>
          <h4 className="mt-4 text-sm font-bold text-slate-900">Sản phẩm đã mua</h4>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Xem và tải lại gói dữ liệu bàn giao (.ZIP) cho các đơn hàng hoàn tất.
          </p>
        </Link>

        {/* Connections */}
        <Link
          href="/account/connections"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle transition hover:border-[#2AABEE]/40 hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#0088cc] group-hover:bg-[#2AABEE]/20 transition">
              <Link2 className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-[#2AABEE] group-hover:translate-x-0.5 transition" />
          </div>
          <h4 className="mt-4 text-sm font-bold text-slate-900">Liên kết tài khoản</h4>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Quản lý liên kết Google, Email và kết nối an toàn với Telegram Bot.
          </p>
        </Link>

        {/* Security */}
        <Link
          href="/account/security"
          className="group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle transition hover:border-brand-300 hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 group-hover:bg-brand-50 group-hover:text-brand-600 transition">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-0.5 transition" />
          </div>
          <h4 className="mt-4 text-sm font-bold text-slate-900">Bảo mật & Đăng nhập</h4>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">
            Đổi mật khẩu tài khoản và kiểm tra thông tin phiên bảo mật.
          </p>
        </Link>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Lịch sử đơn hàng (/account/orders)
 * Giữ nguyên Filter tabs và Search bar; chỉ pulse danh sách các dòng đơn hàng
 */
export function OrdersListSkeleton() {
  return (
    <div className="space-y-6">
      {/* 1. Filters Bar - Static Tabs & Controls */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Channel Tabs UI matching page.tsx */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            <span className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-2xs whitespace-nowrap">
              Tất cả kênh
            </span>
            <span className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
              Website PhoStore
            </span>
            <span className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
              Telegram Bot
            </span>
          </div>

          {/* Status Select & Search UI matching page.tsx */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative min-w-[170px]">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs">
                <span>Tất cả trạng thái</span>
                <span className="text-slate-400">▾</span>
              </div>
            </div>

            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                readOnly
                placeholder="Tìm mã đơn hoặc sản phẩm..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 pl-8 text-xs text-slate-400 placeholder:text-slate-400 cursor-not-allowed shadow-2xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 2. Orders List Container */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <span className="text-xs font-semibold text-slate-500">
            Danh sách đơn hàng Website & Telegram
          </span>
          <span className="text-xs text-slate-400 animate-pulse">Đang tải dữ liệu...</span>
        </div>

        <div className="divide-y divide-slate-100 animate-pulse">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3.5">
                <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4.5 w-52 rounded bg-slate-200" />
                    <div className="h-5 w-24 rounded-full bg-slate-200" />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3.5 w-20 rounded bg-slate-200" />
                    <div className="h-3.5 w-16 rounded bg-slate-200" />
                    <div className="h-3.5 w-28 rounded bg-slate-200" />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 self-end sm:self-center">
                <div className="text-right space-y-1">
                  <div className="h-4 w-24 rounded bg-slate-200" />
                  <div className="h-2.5 w-16 rounded bg-slate-200" />
                </div>
                <div className="h-8 w-20 rounded-xl bg-slate-200" />
              </div>
            </div>
          ))}
        </div>

        {/* Pagination Bar */}
        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
          <span>Trang 1</span>
          <div className="flex gap-2">
            <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-400 cursor-not-allowed">
              Trước
            </span>
            <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-400 cursor-not-allowed">
              Sau
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Chi tiết đơn hàng (/account/orders/[id])
 * Giữ nguyên nút Quay lại, thẻ Hỗ trợ và chỉ pulse thông tin đơn hàng đang tải
 */
export function OrderDetailSkeleton() {
  return (
    <div className="space-y-6">
      {/* 1. Back link - Static */}
      <div>
        <Link
          href="/account/orders"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại danh sách đơn hàng</span>
        </Link>
      </div>

      {/* 2. Primary Header Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Đơn hàng:</span>
              <div className="h-5 w-24 rounded bg-slate-200 animate-pulse font-mono" />
              <div className="h-5 w-24 rounded-full bg-slate-200 animate-pulse" />
            </div>
            <div className="h-3 w-48 rounded bg-slate-200 animate-pulse" />
          </div>
          <div className="h-7 w-28 rounded-lg bg-slate-200 animate-pulse" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="space-y-3">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
              Sản phẩm đã đặt mua
            </span>
            <div className="flex items-start gap-3">
              <div className="h-12 w-12 shrink-0 rounded-xl bg-slate-200 animate-pulse" />
              <div className="space-y-2 flex-1">
                <div className="h-5 w-48 rounded bg-slate-200 animate-pulse" />
                <div className="h-3.5 w-36 rounded bg-slate-200 animate-pulse" />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-4 border border-slate-100 space-y-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
              Tổng thanh toán
            </span>
            <div className="h-8 w-32 rounded bg-slate-200 animate-pulse" />
            <div className="flex items-center gap-1 text-xs text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-slate-400" />
              <span>Đã xác nhận thanh toán</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Delivery & Entitlement Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Dữ liệu bàn giao sản phẩm</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bản quyền số hoặc tài khoản dịch vụ được cấp phát an toàn.
            </p>
          </div>
          <div className="h-5 w-28 rounded-full bg-slate-200 animate-pulse" />
        </div>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200 animate-pulse" />
              <div className="space-y-2">
                <div className="h-4 w-60 rounded bg-slate-200 animate-pulse" />
                <div className="h-3 w-80 rounded bg-slate-200 animate-pulse" />
              </div>
            </div>
            <div className="h-10 w-40 rounded-xl bg-slate-200 animate-pulse" />
          </div>
        </div>
      </div>

      {/* 4. Product Guides Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
        <div className="flex items-center gap-2 text-slate-900">
          <FileText className="h-4 w-4 text-brand-600" />
          <h3 className="text-sm font-bold">Hướng dẫn kích hoạt & sử dụng</h3>
        </div>
        <div className="rounded-xl bg-slate-50 p-4 border border-slate-100 space-y-2 animate-pulse">
          <div className="h-3.5 w-3/4 rounded bg-slate-200" />
          <div className="h-3.5 w-1/2 rounded bg-slate-200" />
        </div>
      </div>

      {/* 5. Support Box - 100% Static Real UI */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#0088cc]">
            <Send className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Cần hỗ trợ về đơn hàng này?</h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Đội ngũ kỹ thuật PhoStore hỗ trợ kích hoạt, bảo hành 24/7 trực tiếp qua Telegram.
            </p>
          </div>
        </div>
        <a
          href="https://t.me/phohoccode"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#229ED9] transition shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
          <span>Hỗ trợ qua Telegram</span>
        </a>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Sản phẩm đã mua (/account/purchases)
 */
export function PurchasesSkeleton() {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Sản phẩm đã mua</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Danh sách bản quyền và tài nguyên số đã hoàn tất bàn giao.
            </p>
          </div>
          <span className="text-xs text-slate-400 animate-pulse">Đang đồng bộ...</span>
        </div>

        <div className="divide-y divide-slate-100 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3.5">
                <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4.5 w-48 rounded bg-slate-200" />
                    <div className="h-5 w-24 rounded-full bg-slate-200" />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3.5 w-24 rounded bg-slate-200" />
                    <div className="h-3.5 w-32 rounded bg-slate-200" />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <div className="h-8 w-28 rounded-xl bg-slate-200" />
                <div className="h-8 w-20 rounded-xl bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Cài đặt tài khoản (/account/settings)
 */
export function AccountSettingsSkeleton() {
  return (
    <div className="space-y-6">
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
              <div className="h-5 w-36 rounded bg-slate-200 animate-pulse font-mono mt-1" />
            </div>
            <div className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-400 shadow-2xs">
              <Copy className="h-3.5 w-3.5" />
              <span>Sao chép ID</span>
            </div>
          </div>

          {/* Email Address */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 border border-slate-100">
            <div>
              <span className="text-xs font-semibold text-slate-500 block">
                Địa chỉ email đăng ký
              </span>
              <div className="h-5 w-48 rounded bg-slate-200 animate-pulse mt-1" />
            </div>
            <span className="inline-flex items-center gap-1 self-start sm:self-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Email đã xác thực
            </span>
          </div>

          {/* Account Created At */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 border border-slate-100">
            <div>
              <span className="text-xs font-semibold text-slate-500 block">
                Ngày tạo tài khoản
              </span>
              <div className="h-4 w-32 rounded bg-slate-200 animate-pulse mt-1" />
            </div>
          </div>
        </div>
      </div>

      {/* Navigation shortcuts to other sections - 100% Static Real UI */}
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
    </div>
  );
}

/**
 * Skeleton cho trang Liên kết tài khoản (/account/connections)
 */
export function AccountConnectionsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Phương thức định danh & Xác thực
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Các cổng đăng nhập đã được liên kết với mã khách hàng của bạn.
            </p>
          </div>
          <span className="text-xs text-slate-400 animate-pulse">Đang kiểm tra...</span>
        </div>

        <div className="mt-5 divide-y divide-slate-100">
          {/* Email & Mật khẩu */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Email & Mật khẩu</h4>
                <div className="h-5 w-20 rounded-full bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Xác thực tài khoản qua email và mật khẩu an toàn.
              </p>
            </div>
            <div className="h-4 w-28 rounded bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>

          {/* Tài khoản Google */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Tài khoản Google</h4>
                <div className="h-5 w-20 rounded-full bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Đăng nhập nhanh một chạm sử dụng Google OAuth.
              </p>
            </div>
            <div className="h-4 w-28 rounded bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>

          {/* Telegram OIDC */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Telegram OIDC</h4>
                <div className="h-5 w-20 rounded-full bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Xác thực đăng nhập web thông qua cổng Telegram OIDC.
              </p>
            </div>
            <div className="h-4 w-28 rounded bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>

          {/* Telegram Bot */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 last:pb-0">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">Telegram Bot PhoStore</h4>
                <div className="h-5 w-20 rounded-full bg-slate-200 animate-pulse" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Đồng bộ hóa đơn hàng trực tiếp với bot quản trị Telegram.
              </p>
            </div>
            <div className="h-4 w-28 rounded bg-slate-200 animate-pulse self-end sm:self-center" />
          </div>
        </div>
      </div>

      {/* Telegram Link Card Placeholder - Matching static appearance */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2AABEE]/10 text-[#0088cc]">
              <Send className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Liên kết Telegram Bot PhoStore</h3>
              <p className="text-xs text-slate-500">
                Đồng bộ hóa đơn hàng giữa Website và Telegram Bot.
              </p>
            </div>
          </div>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Tạo mã thử thách liên kết an toàn để kết nối danh tính của bạn với Telegram Bot @phohoccode.
        </p>
        <div className="h-10 w-48 rounded-xl bg-slate-100 animate-pulse" />
      </div>
    </div>
  );
}
