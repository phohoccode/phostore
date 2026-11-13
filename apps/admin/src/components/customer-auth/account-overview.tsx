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
  Clock,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import {
  fetchCustomerOverview,
  fetchCustomerOrders,
  fetchCustomerMe,
  formatVnd,
  formatDateTime,
  getOrderStatusBadgeStyle,
  getChannelMeta,
  type CustomerOverviewData,
  type CustomerOrderItem,
  type CustomerProfileData,
} from '@/lib/customer-dashboard-client';
import { fetchCustomerSession, type CustomerSessionData } from '@/lib/customer-auth-client';
import { AccountOverviewSkeleton } from './account-skeletons';

export function AccountOverview() {
  const [session, setSession] = useState<CustomerSessionData | null>(null);
  const [profile, setProfile] = useState<CustomerProfileData | null>(null);
  const [overview, setOverview] = useState<CustomerOverviewData | null>(null);
  const [recentOrders, setRecentOrders] = useState<CustomerOrderItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOverviewLoading, setIsOverviewLoading] = useState(true);
  const [isOrdersLoading, setIsOrdersLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const loadData = useCallback(() => {
    let active = true;

    // Load session & profile
    fetchCustomerSession()
      .then((sess) => {
        if (active) setSession(sess);
      })
      .catch(() => {
        if (active) setSession({ authenticated: false });
      });

    fetchCustomerMe()
      .then((data) => {
        if (active) {
          setProfile(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });

    // Load overview KPIs
    setIsOverviewLoading(true);
    setOverviewError(null);
    fetchCustomerOverview()
      .then((data) => {
        if (active) {
          setOverview(data);
          setIsOverviewLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setOverviewError(
            err instanceof Error ? err.message : 'Không thể tải số liệu tổng quan lúc này.',
          );
          setIsOverviewLoading(false);
        }
      });

    // Load recent 5 orders
    setIsOrdersLoading(true);
    setOrdersError(null);
    fetchCustomerOrders({ page: 1, limit: 5 })
      .then((res) => {
        if (active) {
          setRecentOrders(res.items);
          setIsOrdersLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setOrdersError(
            err instanceof Error ? err.message : 'Không thể tải danh sách đơn hàng gần đây.',
          );
          setIsOrdersLoading(false);
        }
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
    <div className="space-y-6">
      {/* 1. Profile Greeting Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 font-bold text-xl border border-brand-200">
              {profile?.email
                ? profile.email[0].toUpperCase()
                : session?.email
                  ? session.email[0].toUpperCase()
                  : 'P'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  {profile?.email
                    ? profile.email.split('@')[0]
                    : session?.email
                      ? session.email.split('@')[0]
                      : `Khách hàng #${customerIdShort}`}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  Đã xác thực
                </span>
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

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl bg-slate-50/80 p-3.5 border border-slate-100">
            <span className="text-xs font-semibold text-slate-500 block">Địa chỉ email</span>
            <span className="text-sm font-medium text-slate-900 mt-0.5 block truncate">
              {emailDisplay}
            </span>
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
            <div className="mt-1 flex flex-wrap gap-1.5">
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
                      className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200"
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

      {/* 2. KPI Metrics Grid */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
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

        <div className="mt-4">
          {isOrdersLoading ? (
            <div className="divide-y divide-slate-100 animate-pulse">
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
          ) : ordersError ? (
            <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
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
            <div className="divide-y divide-slate-100">
              {recentOrders.map((order) => {
                const statusMeta = getOrderStatusBadgeStyle(order.state);
                const channelMeta = getChannelMeta(order.salesChannel);
                return (
                  <div
                    key={order.publicCode}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0 hover:bg-slate-50/50 rounded-xl px-2 transition"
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
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {order.statusLabel}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-600">#{order.publicCode}</span>
                          <span className="text-slate-300">•</span>
                          <span>Số lượng: {order.quantity}</span>
                          <span className="text-slate-300">•</span>
                          <span
                            className={`inline-flex items-center rounded px-1.5 py-0.2 text-[10px] font-medium border ${channelMeta.badgeClass}`}
                          >
                            {channelMeta.label}
                          </span>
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

      {/* 4. Quick Navigation Cards */}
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
