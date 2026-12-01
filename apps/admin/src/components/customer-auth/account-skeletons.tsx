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
  Filter,
} from 'lucide-react';
import { StatusBadge } from '@/components/Badge';

/**
 * Skeleton cho trang Dashboard Tổng quan (/account)
 * Giữ nguyên các khối tĩnh: Profile header, Quick Nav cards, KPI card labels; chỉ pulse giá trị dữ liệu từ API
 */
export function AccountOverviewSkeleton() {
  return (
    <div className="space-y-6 font-sans">
      {/* 1. Flat Profile Greeting Skeleton */}
      <div className="space-y-4 pb-6 border-b border-slate-200/80">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-none bg-brand-50 text-brand-600 font-bold text-xl border border-brand-200/80">
              P
            </div>
            <div>
              <div className="flex items-center gap-2">
                <div className="skeleton-badge w-36 bg-slate-200 animate-pulse" />
                <StatusBadge tone="success" icon={<CheckCircle2 className="h-3 w-3" />}>
                  Đã xác thực
                </StatusBadge>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                <span>Mã khách hàng:</span>
                <span className="inline-block h-3.5 w-24 rounded-none bg-slate-200 animate-pulse font-mono" />
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/account/settings"
              className="control inline-flex items-center gap-1.5 border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <span>Xem thông tin tài khoản</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div>
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
              Địa chỉ email
            </span>
            <div className="h-4 w-36 rounded-none bg-slate-200 animate-pulse mt-1" />
          </div>
          <div>
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
              Trạng thái bảo mật
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 block">
              Tài khoản đang được bảo vệ an toàn khi đăng nhập.
            </span>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
              Phương thức đăng nhập
            </span>
            <div className="mt-1 flex flex-wrap gap-1.5 animate-pulse">
              <div className="h-5 w-16 rounded-none bg-slate-200" />
              <div className="h-5 w-16 rounded-none bg-slate-200" />
            </div>
          </div>
        </div>
      </div>

      {/* 2. KPI Metrics Grid Skeleton in Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Thống kê tài khoản
          </h3>
          <span className="text-xs font-medium text-slate-400 flex items-center gap-1">
            <span>Tổng chi tiêu:</span>
            <span className="inline-block h-4 w-16 rounded-none bg-slate-200 animate-pulse" />
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-none border border-slate-200/90 bg-white p-4"
            >
              <div className="flex items-center justify-between text-slate-400">
                <div className="h-3.5 w-20 rounded-none bg-slate-200 animate-pulse" />
                <div className="h-4 w-4 rounded-none bg-slate-100 animate-pulse" />
              </div>
              <div className="mt-2 h-7 w-12 rounded-none bg-slate-200 animate-pulse" />
              <div className="mt-1 h-3 w-20 rounded-none bg-slate-100 animate-pulse" />
            </div>
          ))}
        </div>
      </div>

      {/* 3. Flat Recent Orders Skeleton */}
      <div className="py-6 border-b border-slate-200/80 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Đơn hàng gần đây</h3>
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

        <div className="mt-2 divide-y divide-slate-200/70 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0 px-1"
            >
              <div className="flex items-start sm:items-center gap-3">
                <div className="h-10 w-10 shrink-0 rounded-none bg-slate-200" />
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="h-4 w-44 max-w-full rounded-none bg-slate-200" />
                    <div className="skeleton-badge w-20 bg-slate-200" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="h-3 w-16 rounded-none bg-slate-200" />
                    <div className="h-3 w-12 rounded-none bg-slate-200" />
                    <div className="h-3.5 w-20 rounded-none bg-slate-200" />
                    <div className="h-3 w-28 rounded-none bg-slate-200" />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 self-end sm:self-center">
                <div className="h-4 w-20 rounded-none bg-slate-200" />
                <div className="control-compact w-16 bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Quick Navigation Cards Skeleton */}
      <div className="pt-2 space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Khu vực quản lý
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/account/orders"
            className="group rounded-none border border-slate-200/90 bg-white p-4.5 sm:p-5 hover:border-brand-400 transition-colors flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800 group-hover:text-brand-600 transition-colors">
                Đơn hàng & Bản quyền
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-brand-600 group-hover:translate-x-1 transition-all shrink-0" />
            </div>
            <p className="mt-2 text-xs text-slate-500 leading-relaxed group-hover:text-slate-600 transition-colors">
              Tra cứu đơn hàng, tải gói dữ liệu bàn giao (.ZIP) và quản lý giao dịch.
            </p>
          </Link>

          <Link
            href="/account/settings"
            className="group rounded-none border border-slate-200/90 bg-white p-4.5 sm:p-5 hover:border-emerald-400 transition-colors flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800 group-hover:text-emerald-600 transition-colors">
                Cài đặt hồ sơ
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-1 transition-all shrink-0" />
            </div>
            <p className="mt-2 text-xs text-slate-500 leading-relaxed group-hover:text-slate-600 transition-colors">
              Quản lý thông tin cá nhân, định danh và các tùy chọn tài khoản.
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
              Quản lý liên kết Google, Email và kết nối an toàn với Telegram Bot.
            </p>
          </Link>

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
              Đổi mật khẩu tài khoản và kiểm tra thông tin phiên bảo mật.
            </p>
          </Link>
        </div>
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
      {/* 1. Flat Filters Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none rounded-none bg-slate-100 p-1">
          <span className="control-compact bg-white px-3 text-xs font-semibold text-slate-900 whitespace-nowrap">
            Tất cả
          </span>
          <span className="control-compact px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
            Website
          </span>
          <span className="control-compact px-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
            Telegram Bot
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative min-w-[180px]">
            <div className="form-field flex items-center justify-between border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700">
              <span>Tất cả trạng thái</span>
              <Filter className="h-3.5 w-3.5 text-slate-400" />
            </div>
          </div>

          <div className="relative min-w-[220px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              readOnly
              placeholder="Tìm mã đơn hoặc tên sản phẩm..."
              className="form-field w-full border border-slate-200 bg-white px-3 pl-8 text-xs text-slate-400 placeholder:text-slate-400 cursor-not-allowed"
            />
          </div>
        </div>
      </div>

      {/* 2. Flat Orders List Container */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
          <h3 className="text-sm font-bold text-slate-900">Danh sách đơn hàng</h3>
          <span className="text-xs text-slate-400 animate-pulse">Đang tải dữ liệu...</span>
        </div>

        <div className="divide-y divide-slate-200/70 animate-pulse">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between px-1"
            >
              <div className="flex items-start gap-3.5">
                <div className="h-11 w-11 shrink-0 rounded-none bg-slate-200" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4.5 w-52 rounded-none bg-slate-200" />
                    <div className="skeleton-badge w-24 bg-slate-200" />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-3.5 w-20 rounded-none bg-slate-200" />
                    <div className="h-3.5 w-16 rounded-none bg-slate-200" />
                    <div className="h-3.5 w-28 rounded-none bg-slate-200" />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 self-end sm:self-center">
                <div className="text-right space-y-1">
                  <div className="h-4 w-24 rounded-none bg-slate-200" />
                  <div className="h-2.5 w-16 rounded-none bg-slate-200" />
                </div>
                <div className="control-compact w-20 bg-slate-200" />
              </div>
            </div>
          ))}
        </div>

        {/* Pagination Bar */}
        <div className="mt-6 flex items-center justify-between border-t border-slate-200/80 pt-4 text-xs text-slate-500">
          <span>Trang 1</span>
          <div className="flex gap-2">
            <span className="control border border-slate-200 bg-slate-50 px-3 text-slate-400 cursor-not-allowed">
              Trước
            </span>
            <span className="control border border-slate-200 bg-slate-50 px-3 text-slate-400 cursor-not-allowed">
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
    <div className="space-y-6 font-sans">
      {/* Open Header Section Skeleton */}
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-4 w-32 rounded-none bg-slate-200 animate-pulse" />
          <span className="text-slate-300">/</span>
          <div className="h-4 w-28 rounded-none bg-slate-200 animate-pulse" />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="h-7 w-48 rounded-none bg-slate-200 animate-pulse" />
              <div className="skeleton-badge w-24 bg-slate-200 animate-pulse" />
            </div>
            <div className="h-3.5 w-36 rounded-none bg-slate-100 animate-pulse" />
          </div>
          <div className="h-7 w-28 rounded-none bg-slate-100 animate-pulse" />
        </div>
      </div>

      {/* Split Layout Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left Column Flat Sections */}
        <div className="divide-y divide-slate-200/80 lg:col-span-7 xl:col-span-8">
          {/* Section 1: Product */}
          <div className="pb-8 space-y-4">
            <div className="h-3.5 w-32 rounded-none bg-slate-200 animate-pulse" />
            <div className="flex items-start gap-3.5">
              <div className="h-12 w-12 shrink-0 rounded-none bg-slate-200 animate-pulse" />
              <div className="space-y-2 flex-1">
                <div className="h-5 w-56 rounded-none bg-slate-200 animate-pulse" />
                <div className="h-3.5 w-40 rounded-none bg-slate-100 animate-pulse" />
              </div>
            </div>
          </div>

          {/* Section 2: Progress */}
          <div className="py-8 space-y-4">
            <div className="h-3.5 w-36 rounded-none bg-slate-200 animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="h-7 w-7 rounded-none bg-slate-200 animate-pulse shrink-0" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-4 w-24 rounded-none bg-slate-200 animate-pulse" />
                    <div className="h-3 w-28 rounded-none bg-slate-100 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 3: Delivery */}
          <div className="py-8 space-y-4">
            <div className="h-4 w-44 rounded-none bg-slate-200 animate-pulse" />
            <div className="border-l-2 border-slate-200 pl-4 py-3 space-y-2 animate-pulse">
              <div className="h-4 w-60 rounded-none bg-slate-200" />
              <div className="h-3.5 w-80 rounded-none bg-slate-100" />
            </div>
          </div>
        </div>

        {/* Right Column Payment Skeleton */}
        <div className="space-y-5 lg:col-span-5 xl:col-span-4 lg:border-l lg:border-slate-200/80 lg:pl-8">
          <div className="border-b border-slate-200/80 pb-4 space-y-2">
            <div className="h-3.5 w-28 rounded-none bg-slate-200 animate-pulse" />
            <div className="h-8 w-40 rounded-none bg-slate-200 animate-pulse" />
          </div>
          <div className="flex flex-col items-center justify-center py-4 space-y-3">
            <div className="h-48 w-48 rounded-none bg-slate-200 animate-pulse" />
            <div className="h-3.5 w-32 rounded-none bg-slate-100 animate-pulse" />
          </div>
          <div className="divide-y divide-slate-200/70">
            <div className="py-2.5 flex justify-between">
              <div className="h-4 w-20 rounded-none bg-slate-200 animate-pulse" />
              <div className="h-4 w-24 rounded-none bg-slate-200 animate-pulse" />
            </div>
            <div className="py-2.5 flex justify-between">
              <div className="h-4 w-20 rounded-none bg-slate-200 animate-pulse" />
              <div className="h-4 w-28 rounded-none bg-slate-200 animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Sản phẩm đã mua (/account/purchases)
 */
export function PurchasesSkeleton() {
  return (
    <div className="space-y-4 font-sans">
      <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Danh sách tài nguyên bản quyền</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Danh sách bản quyền và tài nguyên số đã hoàn tất bàn giao.
          </p>
        </div>
        <span className="text-xs text-slate-400 animate-pulse">Đang đồng bộ...</span>
      </div>

      <div className="divide-y divide-slate-200/70 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between px-2"
          >
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 shrink-0 rounded-none bg-slate-200" />
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="h-4.5 w-48 rounded-none bg-slate-200" />
                  <div className="skeleton-badge w-24 bg-slate-200" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-3.5 w-24 rounded-none bg-slate-200" />
                  <div className="h-3.5 w-32 rounded-none bg-slate-200" />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
              <div className="control w-28 bg-slate-200" />
              <div className="control w-20 bg-slate-200" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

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
          {/* Customer ID */}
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

          {/* Email Address */}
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

          {/* Account Created At */}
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

      {/* Navigation shortcuts to other sections - Flat with border-l accents */}
      {/* Navigation shortcuts to other sections - Card-based navigation skeleton */}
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
          {/* Email & Mật khẩu */}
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

          {/* Tài khoản Google */}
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

          {/* Telegram trên web */}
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

          {/* Telegram Bot */}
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

      {/* Telegram Link Placeholder matching TelegramLinkCard (2 sections) */}
      <AccountTelegramSkeleton />
    </div>
  );
}

/**
 * Skeleton cho thẻ/trang Liên kết Telegram (/account/telegram)
 */
export function AccountTelegramSkeleton() {
  return (
    <div className="space-y-8 font-sans animate-pulse" aria-busy="true" aria-label="Đang tải trạng thái Telegram">
      {/* 1. Bot Link Challenge Section */}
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

      {/* 2. Telegram Web Status Section */}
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
 * Skeleton cho trang Ví của tôi (/account/wallet)
 */
export function AccountWalletSkeleton() {
  return (
    <div className="space-y-6 font-sans animate-pulse" aria-busy="true" aria-label="Đang tải ví của tôi">
      {/* WalletBalanceCard Skeleton */}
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

      {/* 3 Micro-Features Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pb-6 border-b border-slate-200/80">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-start gap-3 rounded-none bg-slate-50 p-3.5 border border-slate-100">
            <div className="h-8 w-8 rounded-none bg-slate-200 shrink-0" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-3.5 w-28 rounded-none bg-slate-200" />
              <div className="h-3 w-full rounded-none bg-slate-100" />
              <div className="h-3 w-3/4 rounded-none bg-slate-100" />
            </div>
          </div>
        ))}
      </div>

      {/* WalletTransactionsTable Skeleton */}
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
      {/* 1. Phương thức xác thực skeleton */}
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

      {/* 2. Quản lý phiên đăng nhập skeleton */}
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
