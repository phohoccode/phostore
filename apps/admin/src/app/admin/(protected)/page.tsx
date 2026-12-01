'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  DollarSign,
  ShoppingCart,
  AlertCircle,
  Wallet,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  Settings,
  PackageX,
  ShoppingBag,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { CssCountUp } from '@/components/CssCountUp';
import { RevenueTimeline } from '@/components/RevenueTimeline';
import { OrdersTable } from '@/components/OrdersTable';
import { ActionBadge, StatusBadge } from '@/components/StatusBadge';
import { DashboardLoadingSkeleton, OrdersTableSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { formatCurrencyVnd } from '@/lib/formatters';

const OrderDetailDrawer = dynamic(
  () => import('@/components/OrderDetailDrawer').then((m) => m.OrderDetailDrawer),
  { ssr: false },
);
import { AdminOrder, AdminOverview } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { orderView } from '@/lib/order-view';
import { createRequestFence, isAbortError } from '@/lib/admin-request';
import { supplierWalletsVnd } from '@/lib/supplier-wallet-vnd';
import { loadDashboardSections } from '@/lib/dashboard-sections';
import type { SupplierWalletViewModel, SupplierWalletStatusTone } from '@/lib/supplier-wallet';

export default function DashboardOverviewPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges, updateBadges } = useAdminBadges();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [walletsLoading, setWalletsLoading] = useState(true);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentOrders, setRecentOrders] = useState<AdminOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const detailAbortRef = useRef<AbortController | null>(null);
  const detailFenceRef = useRef(createRequestFence());
  const [paymentMode, setPaymentMode] = useState<string | null>(null);
  const [supplierWallets, setSupplierWallets] = useState<SupplierWalletViewModel[]>([]);
  const [walletThresholdVnd, setWalletThresholdVnd] = useState<number | null>(null);
  const [operationalAlerts, setOperationalAlerts] = useState<{
    paidUndeliveredCount: number | null;
    reconcilingCount: number | null;
    outOfStockCount: number | null;
  }>({
    paidUndeliveredCount: null,
    reconcilingCount: null,
    outOfStockCount: null,
  });
  const [statusDetailsOpen, setStatusDetailsOpen] = useState(false);
  const statusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (statusRef.current && !statusRef.current.contains(e.target as Node)) {
        setStatusDetailsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStatusDetailsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const fetchData = useCallback(
    async (signal?: AbortSignal) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) controller.abort();
      setIsLoading(true);
      setIsRefreshing(true);
      setOrdersLoading(true);
      setWalletsLoading(true);
      setError(null);
      setOrdersError(null);
      setPaymentMode(null);
      setOperationalAlerts({
        paidUndeliveredCount: null,
        reconcilingCount: null,
        outOfStockCount: null,
      });
      try {
        await loadDashboardSections(dataProvider, {
          signal: controller.signal,
          overview: (data) => {
            setOverview(data);
            setIsLoading(false);
          },
          orders: (data) => {
            setRecentOrders(data.items.map(orderView));
            setOrdersLoading(false);
          },
          paymentHealth: (data) => setPaymentMode(data.mode),
          fulfillmentHealth: (data) =>
            setOperationalAlerts((previous) => ({
              ...previous,
              paidUndeliveredCount:
                typeof data.paidUndeliveredCount === 'number' ? data.paidUndeliveredCount : null,
              reconcilingCount:
                typeof data.purchaseReconciling === 'number' ? data.purchaseReconciling : null,
            })),
          catalogStats: (data) =>
            setOperationalAlerts((previous) => ({ ...previous, outOfStockCount: data.outOfStock })),
          wallets: (data) => {
            const walletErrors = Object.fromEntries(
              Object.entries(data.errors).map(([source, failure]) => [
                source,
                friendlyError(failure),
              ]),
            );
            const views = supplierWalletsVnd({
              sumi: data.sumi,
              canboso: data.canboso?.snapshot ?? null,
              vuavia: data.vuavia?.snapshot ?? null,
              nghienai: data.nghienai?.snapshot ?? null,
              errors: walletErrors,
            });
            const loaded = [views.sumi, views.canboso, views.vuavia, views.nghienai];
            setSupplierWallets(loaded);
            setWalletThresholdVnd(views.thresholdVnd);
            setWalletsLoading(false);
            updateBadges({
              isLowBalance: loaded.some(
                (wallet) => wallet.threshold?.isBelowThreshold || wallet.isPrimaryZero,
              ),
            });
          },
          error: (section, failure) => {
            if (isAbortError(failure)) return;
            if (handleAuthError(failure)) {
              controller.abort();
              return;
            }
            if (section === 'overview') {
              setError(friendlyError(failure));
              setIsLoading(false);
            }
            if (section === 'orders') {
              setOrdersError(friendlyError(failure));
              setOrdersLoading(false);
            }
          },
        });
      } finally {
        signal?.removeEventListener('abort', abort);
        if (fetchAbortRef.current === controller && !controller.signal.aborted)
          setIsRefreshing(false);
      }
    },
    [dataProvider, handleAuthError, updateBadges],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchData(controller.signal);
    return () => {
      controller.abort();
      fetchAbortRef.current?.abort();
    };
  }, [fetchData]);

  // Sort supplier wallets: prioritize warnings/errors, then alphabetical
  const sortedSupplierWallets = useMemo(() => {
    return [...supplierWallets].sort((a, b) => {
      const toneRank = (tone: SupplierWalletStatusTone) => {
        switch (tone) {
          case 'danger':
            return 0;
          case 'warning':
            return 1;
          case 'neutral':
            return 2;
          case 'success':
            return 3;
          default:
            return 4;
        }
      };
      const diff = toneRank(a.statusTone) - toneRank(b.statusTone);
      if (diff !== 0) return diff;
      return a.supplierName.localeCompare(b.supplierName);
    });
  }, [supplierWallets]);

  const displayedWallets = sortedSupplierWallets.slice(0, 5);
  const hasMoreWallets = sortedSupplierWallets.length > 5;

  const handleSelectOrder = async (order: AdminOrder) => {
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    const requestId = detailFenceRef.current.next();
    setSelectedOrder({ ...order, detailLoading: true });
    setDrawerOpen(true);
    try {
      const detail = await dataProvider.getOrder(order.id, { signal: controller.signal });
      if (controller.signal.aborted || !detailFenceRef.current.isCurrent(requestId)) return;
      setSelectedOrder((current) => (current?.id === order.id ? orderView(detail) : current));
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) return;
      if (!detailFenceRef.current.isCurrent(requestId)) return;
      if (handleAuthError(err)) return;
      setSelectedOrder((current) =>
        current?.id === order.id
          ? {
              ...current,
              detailLoading: false,
              detailError: 'Không thể tải chi tiết. Đóng và mở lại để thử lại.',
            }
          : current,
      );
    }
  };

  useEffect(() => {
    return () => detailAbortRef.current?.abort();
  }, []);

  const isWorkerHealthy = overview?.botHealth === 'ONLINE';
  const isPaymentHealthy = paymentMode === 'LIVE';
  const isSystemHealthy = isWorkerHealthy && isPaymentHealthy;
  const hasSystemError = overview?.botHealth === 'OFFLINE' || paymentMode === 'DISABLED';
  const hasSystemWarning =
    !hasSystemError && (overview?.botHealth === 'DEGRADED' || paymentMode === 'TEST');

  const activeWallets = supplierWallets.filter((w) => w.configured);
  const lowBalanceWallets = activeWallets.filter(
    (w) => w.threshold?.isBelowThreshold || w.isPrimaryZero,
  );
  const errorWallets = activeWallets.filter((w) => w.statusTone === 'danger');

  const walletAlertSummary =
    lowBalanceWallets.length > 0 && errorWallets.length > 0
      ? `${lowBalanceWallets.length} ví sắp hết tiền, ${errorWallets.length} ví lỗi kết nối`
      : lowBalanceWallets.length > 0
        ? `${lowBalanceWallets.length} ví sắp hết tiền (${lowBalanceWallets.map((w) => w.supplierName).join(', ')})`
        : errorWallets.length > 0
          ? `${errorWallets.length} ví lỗi kết nối (${errorWallets.map((w) => w.supplierName).join(', ')})`
          : null;

  return (
    <AdminShell title="Tổng quan" isLoading={isLoading && !overview}>
      <div className="space-y-5">
        {/* Flat Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Tổng quan hoạt động
            </h1>

            {/* Integrated System Status Pill (h-6 rounded-none) */}
            <div className="relative inline-flex items-center" ref={statusRef}>
              {isLoading && !overview ? (
                <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-none bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 leading-none">
                  <span className="w-1.5 h-1.5 rounded-none bg-slate-400 animate-pulse shrink-0" />
                  <span>Đang kiểm tra</span>
                </span>
              ) : isSystemHealthy ? (
                <button
                  type="button"
                  onClick={() => setStatusDetailsOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-none bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-xs font-medium text-emerald-700 dark:text-emerald-300 leading-none hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  aria-expanded={statusDetailsOpen}
                  aria-haspopup="dialog"
                  title="Hệ thống ổn định. Nhấn để xem chi tiết các dịch vụ"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Hệ thống ổn định</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStatusDetailsOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded-none border text-xs font-medium leading-none transition-colors cursor-pointer focus:outline-none focus:ring-2 ${
                    hasSystemError
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 focus:ring-rose-500/40'
                      : hasSystemWarning
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100/70 focus:ring-amber-500/40'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 focus:ring-slate-400/40'
                  }`}
                  aria-expanded={statusDetailsOpen}
                  aria-haspopup="dialog"
                  title="Nhấn để xem chi tiết dịch vụ vận hành"
                >
                  {hasSystemError ? (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                  ) : hasSystemWarning ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span>
                    {hasSystemError
                      ? 'Gián đoạn vận hành'
                      : hasSystemWarning
                        ? 'Có cảnh báo vận hành'
                        : 'Chưa xác minh dịch vụ'}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${statusDetailsOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              )}

              {/* Dropdown / Popover for service details */}
              {statusDetailsOpen && overview && (
                <div
                  role="dialog"
                  aria-label="Chi tiết trạng thái vận hành"
                  className="absolute left-0 top-full mt-2 w-72 rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none p-3.5 z-30 space-y-2.5 text-xs font-normal text-slate-700 dark:text-slate-200"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0] dark:border-slate-800">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Chi tiết dịch vụ
                    </span>
                    <Link
                      href="/admin/settings"
                      onClick={() => setStatusDetailsOpen(false)}
                      className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-0.5 transition-colors"
                    >
                      <span>Cài đặt vận hành</span>
                      <ChevronRight className="w-3 h-3 shrink-0" />
                    </Link>
                  </div>

                  <div className="space-y-2">
                    {/* Service 1: Background Worker */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        Hệ thống xử lý đơn tự động:
                      </span>
                      <StatusBadge
                        tone={
                          overview.botHealth === 'ONLINE'
                            ? 'success'
                            : overview.botHealth === 'DEGRADED'
                              ? 'warning'
                              : overview.botHealth === 'OFFLINE'
                                ? 'danger'
                                : 'neutral'
                        }
                      >
                        {overview.botHealth === 'ONLINE'
                          ? 'Đang chạy'
                          : overview.botHealth === 'DEGRADED'
                            ? 'Có cảnh báo'
                            : overview.botHealth === 'OFFLINE'
                              ? 'Đã dừng'
                              : 'Chưa rõ'}
                      </StatusBadge>
                    </div>

                    {/* Service 2: QR Payment */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        Cổng thanh toán QR:
                      </span>
                      <StatusBadge
                        tone={
                          paymentMode === 'LIVE'
                            ? 'success'
                            : paymentMode === 'TEST'
                              ? 'warning'
                              : paymentMode === 'DISABLED'
                                ? 'danger'
                                : 'neutral'
                        }
                      >
                        {paymentMode === 'LIVE'
                          ? 'Đang hoạt động'
                          : paymentMode === 'TEST'
                            ? 'Kiểm thử'
                            : paymentMode === 'DISABLED'
                              ? 'Đã tắt'
                              : 'Chưa xác minh'}
                      </StatusBadge>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <span className="w-full sm:w-auto text-xs text-slate-500 dark:text-slate-400 sm:border-l sm:border-[#E2E8F0] dark:sm:border-slate-800 sm:pl-2.5">
              Số liệu hôm nay theo giờ Việt Nam
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
            <Link
              href="/admin/settings"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-none border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold leading-none text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-none transition-colors whitespace-nowrap"
              title="Cài đặt vận hành hệ thống"
            >
              <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <span className="hidden sm:inline">Cài đặt vận hành</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                void fetchData();
                void refreshBadges({ force: true });
              }}
              disabled={isRefreshing}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-none border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold leading-none text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-none transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          </div>
        </header>

        {/* Loading State */}
        {!overview && !error && <DashboardLoadingSkeleton />}

        {/* Error State */}
        {error && (
          <ErrorState
            title="Không thể tải dữ liệu tổng quan"
            description={error}
            onRetry={() => fetchData()}
          />
        )}

        {/* Loaded data */}
        {overview && (
          <>
            {/* Tầng 1: Thanh KPI hợp nhất (1 Container phẳng chia 4 cột) */}
            <section
              aria-label="Chỉ số KPI hôm nay"
              className="rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0] dark:divide-slate-800"
            >
              {/* Cột 1: DOANH THU HÔM NAY */}
              <div className="p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <DollarSign className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                  <span className="truncate">DOANH THU HÔM NAY</span>
                </div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight truncate">
                  <CssCountUp value={formatCurrencyVnd(overview.revenueVnd)} />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {overview.grossProfitVnd === null
                    ? 'Lãi gộp ước tính: 0 đ'
                    : `Lãi gộp ước tính: ${formatCurrencyVnd(overview.grossProfitVnd)}`}
                </p>
              </div>

              {/* Cột 2: ĐƠN HÀNG HÔM NAY */}
              <div className="p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <ShoppingCart className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">ĐƠN HÀNG HÔM NAY</span>
                </div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
                  <CssCountUp value={overview.ordersToday} delayMs={40} />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  Đã thanh toán: {overview.paidOrdersToday} · Giao: {overview.deliveredOrdersToday}
                </p>
              </div>

              {/* Cột 3: CẦN XỬ LÝ NGAY */}
              <div className="p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 ${
                      overview.attentionOrders > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">CẦN XỬ LÝ NGAY</span>
                </div>
                <div
                  className={`text-xl sm:text-2xl font-bold tabular-nums tracking-tight ${
                    overview.attentionOrders > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <CssCountUp value={overview.attentionOrders} delayMs={80} />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {overview.attentionOrders > 0
                    ? 'Cần đối soát hoặc kiểm tra lỗi'
                    : 'Không có đơn cần xử lý hôm nay'}
                </p>
              </div>

              {/* Cột 4: NGUỒN TẠM HẾT HÀNG */}
              <div className="p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <PackageX className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span className="truncate">NGUỒN TẠM HẾT HÀNG</span>
                </div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight truncate">
                  <CssCountUp
                    value={
                      operationalAlerts.outOfStockCount === null
                        ? '—'
                        : `${operationalAlerts.outOfStockCount} sản phẩm`
                    }
                    delayMs={120}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Kho nhà cung cấp
                  </span>
                  <Link
                    href="/admin/products?status=OUT_OF_STOCK"
                    className="inline-flex items-center justify-center gap-1 h-7 px-2.5 rounded-none border border-[#E2E8F0] dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold leading-none text-slate-700 dark:text-slate-200 transition-colors shrink-0 whitespace-nowrap"
                  >
                    <span>Theo dõi</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </Link>
                </div>
              </div>
            </section>

            {/* Tầng 2: Thanh trạng thái đơn hàng nhanh (Compact Action Bar) */}
            <section aria-label="Trạng thái đơn hàng nhanh" className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/admin/fulfillment"
                className="inline-flex items-center gap-2 h-8 px-3.5 rounded-none border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium leading-none text-slate-700 dark:text-slate-200 shadow-none transition-colors whitespace-nowrap"
              >
                <span className="w-1.5 h-1.5 rounded-none bg-blue-500 shrink-0" />
                <span>Đã thanh toán · Chưa giao</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  (
                  {operationalAlerts.paidUndeliveredCount === null
                    ? '—'
                    : `${operationalAlerts.paidUndeliveredCount} đơn`}
                  )
                </span>
                {operationalAlerts.paidUndeliveredCount !== null &&
                  operationalAlerts.paidUndeliveredCount > 0 && (
                    <ActionBadge tone="info">
                      Chờ giao
                    </ActionBadge>
                  )}
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </Link>

              <Link
                href="/admin/fulfillment?status=RECONCILING"
                className="inline-flex items-center gap-2 h-8 px-3.5 rounded-none border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium leading-none text-slate-700 dark:text-slate-200 shadow-none transition-colors whitespace-nowrap"
              >
                <span className="w-1.5 h-1.5 rounded-none bg-amber-500 shrink-0" />
                <span>Chờ đối soát</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  (
                  {operationalAlerts.reconcilingCount === null
                    ? '—'
                    : `${operationalAlerts.reconcilingCount} đơn`}
                  )
                </span>
                {operationalAlerts.reconcilingCount !== null &&
                  operationalAlerts.reconcilingCount > 0 && (
                    <ActionBadge tone="warning">
                      Cần xử lý
                    </ActionBadge>
                  )}
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </Link>
            </section>

            {/* Tầng 3: Lưới nội dung chính 2 cột bất đối xứng (8 / 4) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Cột trái (lg:col-span-8 — xếp dọc 2 khối) */}
              <div className="lg:col-span-8 space-y-5">
                {/* Khối 1: Doanh thu & Lợi nhuận */}
                <RevenueTimeline
                  revenueVnd={overview.revenueVnd}
                  supplierCostVnd={overview.supplierCostVnd}
                  grossProfitVnd={overview.grossProfitVnd}
                />

                {/* Khối 2: Đơn hàng mới nhất (Flat Card đồng bộ) */}
                <section
                  aria-label="Đơn hàng mới nhất"
                  className="rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden"
                >
                  <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Đơn hàng mới nhất
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        5 đơn gần nhất cần theo dõi
                      </p>
                    </div>

                    <Link
                      href="/admin/orders"
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-none text-xs font-semibold leading-none text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 transition-colors shrink-0 whitespace-nowrap"
                    >
                      <span>Xem toàn bộ đơn</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </Link>
                  </div>

                  {ordersError ? (
                    <div className="p-5">
                      <ErrorState
                        title="Không thể tải đơn hàng mới nhất"
                        description={ordersError}
                        onRetry={() => void fetchData()}
                      />
                    </div>
                  ) : ordersLoading && recentOrders.length === 0 ? (
                    <div className="p-4">
                      <OrdersTableSkeleton rows={5} showPagination={false} />
                    </div>
                  ) : recentOrders.length === 0 ? (
                    <div className="px-5 py-8 flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left">
                      <ShoppingBag className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
                      <div className="space-y-0.5">
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                          Chưa có đơn hàng nào hôm nay
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Đơn hàng mới từ Website và Telegram Bot sẽ hiển thị tại đây.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <OrdersTable
                      orders={recentOrders}
                      isFetching={ordersLoading}
                      onSelectOrder={handleSelectOrder}
                      hideToolbar
                      embedded
                    />
                  )}
                </section>
              </div>

              {/* Cột phải (lg:col-span-4): Ví nhà cung cấp */}
              <section
                aria-label="Ví nhà cung cấp"
                className="lg:col-span-4 rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {/* Header */}
                  <div className="px-5 py-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-800 gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Wallet className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        Ví nhà cung cấp ({supplierWallets.length})
                      </h3>
                    </div>

                    <Link
                      href="/admin/wallet"
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-none text-xs font-semibold leading-none text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 transition-colors shrink-0 whitespace-nowrap"
                    >
                      <span>Quản lý ví</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </Link>
                  </div>

                  {/* Dải cảnh báo gộp mỏng ngay dưới header */}
                  {!walletsLoading && walletAlertSummary && (
                    <div
                      role="status"
                      className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 px-4 py-2 text-xs font-medium border-b border-rose-200/70 dark:border-rose-900/50 flex items-center gap-2"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{walletAlertSummary}</span>
                    </div>
                  )}

                  {supplierWallets.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      <p role="status">
                        {walletsLoading
                          ? 'Đang tải ví nhà cung cấp…'
                          : 'Chưa có dữ liệu ví nhà cung cấp.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                      {displayedWallets.map((wallet) => (
                        <div
                          key={wallet.supplierId}
                          className="px-4 py-3.5 sm:px-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Link
                                href="/admin/wallet"
                                className="font-semibold text-slate-800 dark:text-slate-200 text-xs hover:text-brand-600 dark:hover:text-brand-400 truncate"
                              >
                                {wallet.supplierName}
                              </Link>
                              {wallet.isStale && (
                                <ActionBadge tone="warning" className="shrink-0">
                                  Dữ liệu cũ
                                </ActionBadge>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 block truncate mt-0.5">
                              {wallet.fetchedAtFormatted
                                ? `Cập nhật: ${wallet.fetchedAtFormatted}`
                                : 'Chưa cập nhật'}
                            </span>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0 text-right">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {wallet.hasData && wallet.primaryAmountFormatted !== null ? (
                                wallet.primaryAmountFormatted
                              ) : wallet.isAuthError ? (
                                <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                  Lỗi xác thực
                                </span>
                              ) : wallet.errorMessage ? (
                                <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                  Không thể cập nhật
                                </span>
                              ) : !wallet.configured ? (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                                  Chưa cấu hình
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                                  Chưa có dữ liệu
                                </span>
                              )}
                            </div>
                            <StatusBadge tone={wallet.statusTone} className="h-5">
                              {wallet.statusLabel}
                            </StatusBadge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Footer bar if > 5 items */}
                {hasMoreWallets && (
                  <div className="px-5 py-3 border-t border-[#E2E8F0] dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                      Hiển thị 5 trong số {supplierWallets.length} ví
                    </span>
                    <Link
                      href="/admin/wallet"
                      className="inline-flex items-center gap-1 font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 transition-colors text-xs"
                    >
                      <span>Xem tất cả ({supplierWallets.length})</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </Link>
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        {/* Drawer for Order Detail */}
        {selectedOrder && (
          <OrderDetailDrawer
            order={selectedOrder}
            isOpen={drawerOpen}
            onClose={() => setDrawerOpen(false)}
          />
        )}
      </div>
    </AdminShell>
  );
}
