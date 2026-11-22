'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  User,
  ShieldCheck,
  ShoppingBag,
  Download,
  Link2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Loader2,
  CreditCard,
  Wallet,
  Clock,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import {
  fetchCustomerDashboard,
  formatVnd,
  formatDateTime,
  getOrderStatusBadgeStyle,
  getChannelMeta,
  type CustomerOverviewData,
  type CustomerOrderItem,
  type CustomerProfileData,
} from '@/lib/customer-dashboard-client';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { fetchCustomerWallet } from '@/lib/customer-wallet-client';
import { AccountOverviewSkeleton } from './account-skeletons';
import { StatusBadge, inferBadgeToneFromClasses, CategoryBadge } from '@/components/Badge';

export function AccountOverview() {
  const { session } = useCustomerAuth();
  const [profile, setProfile] = useState<CustomerProfileData | null>(null);
  const [overview, setOverview] = useState<CustomerOverviewData | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [recentOrders, setRecentOrders] = useState<CustomerOrderItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOverviewLoading, setIsOverviewLoading] = useState(true);
  const [isOrdersLoading, setIsOrdersLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const loadData = useCallback(() => {
    let active = true;

    setIsOverviewLoading(true);
    setIsOrdersLoading(true);
    setOverviewError(null);
    setOrdersError(null);
    fetchCustomerDashboard()
      .then((data) => {
        if (!active) return;
        setProfile(data.profile);
        setOverview(data.overview);
        setRecentOrders(data.orders.items);
      })
      .catch((err) => {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : 'Không thể tải dữ liệu tài khoản lúc này.';
        setOverviewError(message);
        setOrdersError(message);
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
        setIsOverviewLoading(false);
        setIsOrdersLoading(false);
      });

    fetchCustomerWallet()
      .then((data) => {
        if (!active) return;
        setWalletBalance(data.availableBalanceVnd);
      })
      .catch(() => {
        // Wallet might be disabled or unavailable, fail gracefully
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return loadData();
  }, [loadData]);

  const customerId = profile?.customerId || session?.customerId;
  const customerIdShort = customerId ? customerId.slice(0, 8) : '--------';
  const emailDisplay = profile?.email || session?.email || 'Tài khoản liên kết Telegram';

  if (isLoading && !profile && !overview) {
    return <AccountOverviewSkeleton />;
  }

  return (
    <div className="space-y-6 font-sans">
      {/* 1. Flat Profile Greeting Section */}
      <div className="space-y-4 pb-6 border-b border-slate-200/80">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 font-bold text-xl border border-brand-200/80">
              {profile?.email
                ? profile.email[0].toUpperCase()
                : session?.email
                  ? session.email[0].toUpperCase()
                  : 'P'}
            </div>
            <div>
              <div className="flex items-center sm:gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-slate-900">
                  {profile?.email
                    ? profile.email.split('@')[0]
                    : session?.email
                      ? session.email.split('@')[0]
                      : `Khách hàng #${customerIdShort}`}
                </h2>
                <StatusBadge tone="success" icon={<CheckCircle2 className="h-3 w-3" />}>
                  Đã xác thực
                </StatusBadge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Mã khách hàng:{' '}
                <span className="font-mono text-slate-700">{customerId || '...'}</span>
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

        <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div>
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
              Địa chỉ email
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 block truncate">
              {emailDisplay}
            </span>
          </div>
          <div>
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
              Bảo mật phiên
            </span>
            <span className="text-sm font-semibold text-slate-800 mt-0.5 block">
              Phiên đăng nhập được bảo vệ bằng cơ chế cookie an toàn, giúp hạn chế truy cập trái
              phép.
            </span>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
              Phương thức đăng nhập
            </span>
            <div className="mt-0.5 flex flex-wrap gap-1.5">
              {profile?.linkedProviders && profile.linkedProviders.length > 0 ? (
                profile.linkedProviders.map((p) => {
                  if (!p.linked) return null;
                  const norm = p.provider.toUpperCase();
                  const label =
                    norm === 'GOOGLE'
                      ? 'Google'
                      : norm.includes('TELEGRAM')
                        ? 'Telegram'
                        : norm === 'SUPABASE'
                          ? 'Email'
                          : p.provider;
                  return (
                    <span
                      key={p.provider}
                      className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                      {label}
                    </span>
                  );
                })
              ) : (
                <span className="text-xs text-slate-500">Đang đồng bộ...</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Wallet Balance Quick Action Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 border border-brand-200/80">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Số dư ví PhoStore
              </span>
              <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                {walletBalance !== null ? formatVnd(walletBalance) : '-- ₫'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/account/wallet"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-brand-700 active:scale-95 transition"
            >
              <span>Nạp tiền & Xem ví</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* 3. KPI Metrics Grid in Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Thống kê tài khoản
          </h3>
          {overview && (
            <span className="text-xs font-medium text-slate-600">
              Tổng chi tiêu:{' '}
              <span className="font-bold text-brand-600 tabular-nums">
                {formatVnd(overview.paidAmountVnd)}
              </span>
            </span>
          )}
        </div>

        {isOverviewLoading ? (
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
        ) : overviewError ? (
          <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{overviewError}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : overview ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {/* Total orders */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Tổng đơn hàng</span>
                <ShoppingBag className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                {overview.orderCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">Toàn bộ lịch sử</p>
            </div>

            {/* Paid orders */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
              <div className="flex items-center justify-between text-blue-600">
                <span className="text-xs font-semibold">Đã thanh toán</span>
                <CreditCard className="h-4 w-4 text-blue-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-blue-700 tabular-nums">
                {overview.paidOrderCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">Giao dịch hoàn tất</p>
            </div>

            {/* Delivered orders */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
              <div className="flex items-center justify-between text-emerald-600">
                <span className="text-xs font-semibold">Đã giao hàng</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700 tabular-nums">
                {overview.deliveredOrderCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">Sẵn sàng tải xuống</p>
            </div>

            {/* Pending orders */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle">
              <div className="flex items-center justify-between text-amber-600">
                <span className="text-xs font-semibold">Đang xử lý</span>
                <Clock className="h-4 w-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-amber-700 tabular-nums">
                {overview.pendingOrderCount}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">Chờ thanh toán / bàn giao</p>
            </div>
          </div>
        ) : null}
      </div>

      {/* 3. Flat Recent Orders Section */}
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

        <div className="mt-2">
          {isOrdersLoading ? (
            <div className="divide-y divide-slate-200/70 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0 px-1"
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
          ) : ordersError ? (
            <div className="flex items-center justify-between border-l-2 border-red-400 bg-red-50/50 p-3 text-xs text-red-800">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{ordersError}</span>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="inline-flex items-center gap-1 font-semibold text-red-900 hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : recentOrders.length === 0 ? (
            <div className="py-10 text-center">
              <ShoppingBag className="mx-auto h-10 w-10 text-slate-300" />
              <h4 className="mt-3 text-sm font-semibold text-slate-800">Chưa có đơn hàng nào</h4>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Bạn chưa thực hiện giao dịch nào trên PhoStore. Mọi đơn mua qua Web hoặc Telegram
                Bot sẽ hiển thị tại đây.
              </p>
              <div className="mt-4">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-600 transition"
                >
                  <span>Khám phá sản phẩm ngay</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70">
              {recentOrders.map((order) => {
                const statusMeta = getOrderStatusBadgeStyle(order.state);
                const channelMeta = getChannelMeta(order.salesChannel);
                return (
                  <div
                    key={order.publicCode}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0 hover:bg-slate-50/70 px-1 transition"
                  >
                    <div className="flex items-start sm:items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 font-mono text-xs font-bold border border-slate-200">
                        P
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/account/orders/${order.publicCode}`}
                            className="text-sm font-bold text-slate-900 hover:text-brand-600 transition"
                          >
                            {order.productTitle}
                          </Link>
                          <StatusBadge tone={inferBadgeToneFromClasses(statusMeta.badgeClass)}>
                            {order.statusLabel}
                          </StatusBadge>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-600">#{order.publicCode}</span>
                          <span className="text-slate-300">•</span>
                          <span>Số lượng: {order.quantity}</span>
                          <span className="text-slate-300">•</span>
                          <CategoryBadge label={channelMeta.label} />
                          <span className="text-slate-300">•</span>
                          <span>{formatDateTime(order.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 self-end sm:self-center">
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatVnd(order.amountVnd)}
                      </span>
                      <Link
                        href={`/account/orders/${order.publicCode}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
                      >
                        <span>Chi tiết</span>
                        <ArrowRight className="h-3 w-3 text-slate-400" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 4. Quick Navigation Cards Section */}
      <div className="pt-2 space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Khu vực quản lý
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Order History & Digital Assets */}
          <Link
            href="/account/orders"
            className="group rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-subtle hover:border-brand-400 hover:shadow-md transition-all flex flex-col justify-between"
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

          {/* Settings */}
          <Link
            href="/account/settings"
            className="group rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-subtle hover:border-emerald-400 hover:shadow-md transition-all flex flex-col justify-between"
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

          {/* Connections */}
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
              Quản lý liên kết Google, Email và kết nối an toàn với Telegram Bot.
            </p>
          </Link>

          {/* Security */}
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
              Đổi mật khẩu tài khoản và kiểm tra thông tin phiên bảo mật.
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
}
