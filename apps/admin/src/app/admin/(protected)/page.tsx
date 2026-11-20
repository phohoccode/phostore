'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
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
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import { RevenueTimeline } from '@/components/RevenueTimeline';
import { OrdersTable } from '@/components/OrdersTable';
import { ActionBadge, StatusBadge } from '@/components/StatusBadge';
import { DashboardLoadingSkeleton, OrdersTableSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import { formatCurrencyVnd } from '@/lib/formatters';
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
              errors: walletErrors,
            });
            const loaded = [views.sumi, views.canboso, views.vuavia];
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

  return (
    <AdminShell title="Tổng quan" isLoading={isLoading && !overview}>
      <div className="space-y-6">
        {/* Unified Page Header with Header Integrated Status */}
        <PageHeader
          title="Tổng quan hoạt động"
          subtitle={
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>Số liệu hôm nay theo giờ Việt Nam</span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">·</span>

              {/* Integrated System Status */}
              <div className="relative inline-flex items-center" ref={statusRef}>
                {isLoading && !overview ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-400 dark:text-slate-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 animate-pulse" />
                    <span>Đang kiểm tra trạng thái</span>
                  </span>
                ) : isSystemHealthy ? (
                  <button
                    type="button"
                    onClick={() => setStatusDetailsOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 -mx-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer group text-left focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    aria-expanded={statusDetailsOpen}
                    aria-haspopup="dialog"
                    title="Hệ thống ổn định. Nhấn để xem chi tiết các dịch vụ"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      Hệ thống ổn định
                    </span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setStatusDetailsOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 -mx-1.5 rounded-md transition-colors cursor-pointer text-left focus:outline-none focus:ring-1 ${
                        hasSystemError
                          ? 'hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-400 focus:ring-rose-500'
                          : hasSystemWarning
                            ? 'hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-400 focus:ring-amber-500'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 focus:ring-slate-400'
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
                      <span className="font-medium underline decoration-dotted underline-offset-2">
                        {hasSystemError
                          ? 'Gián đoạn vận hành'
                          : hasSystemWarning
                            ? 'Có cảnh báo vận hành'
                            : 'Chưa xác minh dịch vụ'}
                      </span>
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${statusDetailsOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                )}

                {/* Dropdown / Popover for service details */}
                {statusDetailsOpen && overview && (
                  <div
                    role="dialog"
                    aria-label="Chi tiết trạng thái vận hành"
                    className="absolute left-0 top-full mt-2 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-elevated p-3 z-30 space-y-2.5 text-xs font-normal text-slate-700 dark:text-slate-200"
                  >
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Chi tiết dịch vụ
                      </span>
                      <Link
                        href="/admin/settings"
                        onClick={() => setStatusDetailsOpen(false)}
                        className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-0.5 transition-colors"
                      >
                        <span>Cài đặt vận hành</span>
                        <ChevronRight className="w-3 h-3" />
                      </Link>
                    </div>

                    <div className="space-y-2">
                      {/* Service 1: Background Worker */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-400">
                          Tiến trình nền (Worker):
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
                          className="text-[10px]"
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
                          className="text-[10px]"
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
            </div>
          }
          actions={
            <div className="flex items-center gap-2">
              <Link
                href="/admin/settings"
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                title="Cài đặt vận hành hệ thống"
              >
                <Settings className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">Cài đặt vận hành</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  void fetchData();
                  void refreshBadges({ force: true });
                }}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isRefreshing ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>
            </div>
          }
        />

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
            {/* 1. 4 Core KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Doanh thu hôm nay"
                value={formatCurrencyVnd(overview.revenueVnd)}
                subtext={
                  overview.grossProfitVnd === null
                    ? 'Chưa xác định giá vốn'
                    : `Lãi gộp ước tính: ${formatCurrencyVnd(overview.grossProfitVnd)}`
                }
                icon={DollarSign}
                variant="default"
              />

              <KpiCard
                title="Đơn hàng hôm nay"
                value={overview.ordersToday.toString()}
                subtext={`Đã thanh toán: ${overview.paidOrdersToday} | Giao: ${overview.deliveredOrdersToday}`}
                icon={ShoppingCart}
                variant={overview.ordersToday > 0 ? 'success' : 'default'}
              />

              <KpiCard
                title="Cần xử lý ngay"
                value={overview.attentionOrders.toString()}
                subtext={
                  overview.attentionOrders > 0
                    ? 'Cần đối soát hoặc kiểm tra lỗi'
                    : 'Không có đơn cần xử lý hôm nay'
                }
                icon={AlertCircle}
                variant={overview.attentionOrders > 0 ? 'warning' : 'default'}
              />

              {/* KPI 4: Ví nhà cung cấp cần chú ý */}
              {(() => {
                const activeWallets = supplierWallets.filter((w) => w.configured);
                const lowBalanceWallets = activeWallets.filter(
                  (w) => w.threshold?.isBelowThreshold || w.isPrimaryZero,
                );
                const errorWallets = activeWallets.filter((w) => w.statusTone === 'danger');
                const attentionCount = lowBalanceWallets.length + errorWallets.length;

                const kpiValue =
                  attentionCount > 0
                    ? `${attentionCount} ví`
                    : activeWallets.length > 0
                      ? '0 ví'
                      : 'Chưa cấu hình';

                const kpiSubtext =
                  lowBalanceWallets.length > 0 && errorWallets.length > 0
                    ? `${lowBalanceWallets.length} ví sắp hết tiền, ${errorWallets.length} ví lỗi kết nối`
                    : lowBalanceWallets.length > 0
                      ? `${lowBalanceWallets.map((w) => w.supplierName).join(', ')} sắp hết tiền`
                      : errorWallets.length > 0
                        ? `${errorWallets.map((w) => w.supplierName).join(', ')} lỗi kết nối`
                        : activeWallets.length > 0
                          ? `Tất cả ${activeWallets.length} nguồn đủ hạn mức`
                          : 'Chưa thiết lập ví nhà cung cấp';

                const kpiVariant =
                  errorWallets.length > 0
                    ? 'danger'
                    : lowBalanceWallets.length > 0
                      ? 'warning'
                      : activeWallets.length > 0
                        ? 'success'
                        : 'default';

                const kpiBadge =
                  errorWallets.length > 0
                    ? 'Lỗi ví'
                    : lowBalanceWallets.length > 0
                      ? 'Cần nạp'
                      : activeWallets.length > 0
                        ? 'Ổn định'
                        : undefined;

                return (
                  <Link
                    href="/admin/wallet"
                    className="block group focus:outline-none focus:ring-2 focus:ring-brand-500 rounded-2xl transition-transform active:scale-[0.99]"
                    title="Nhấn để xem chi tiết ví nhà cung cấp"
                  >
                    <KpiCard
                      title="Ví Cần Chú Ý"
                      value={walletsLoading && supplierWallets.length === 0 ? '—' : kpiValue}
                      subtext={walletsLoading ? 'Đang cập nhật ví nhà cung cấp…' : kpiSubtext}
                      icon={Wallet}
                      variant={kpiVariant}
                      badge={walletsLoading ? undefined : kpiBadge}
                      note="Xem ví ↗"
                    />
                  </Link>
                );
              })()}
            </div>

            {/* 2. Dải Cần chú ý (1 hàng gọn gàng) */}
            <section
              aria-label="Cảnh báo vận hành"
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              {/* 2.1. Đã thanh toán chưa giao */}
              <Link
                href="/admin/fulfillment"
                className="p-3 sm:px-4 sm:py-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-brand-500/60 shadow-none transition-colors group flex items-center justify-between gap-3 focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                    <span className="truncate">Đã thanh toán · Chưa giao</span>
                  </div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {operationalAlerts.paidUndeliveredCount === null
                      ? '—'
                      : `${operationalAlerts.paidUndeliveredCount} đơn`}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {operationalAlerts.paidUndeliveredCount !== null &&
                    operationalAlerts.paidUndeliveredCount > 0 && (
                      <ActionBadge tone="info" className="text-[10px]">
                        Chờ giao
                      </ActionBadge>
                    )}
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors" />
                </div>
              </Link>

              {/* 2.2. Chờ đối soát */}
              <Link
                href="/admin/fulfillment?status=RECONCILING"
                className="p-3 sm:px-4 sm:py-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-amber-500/60 shadow-none transition-colors group flex items-center justify-between gap-3 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span className="truncate">Chờ đối soát</span>
                  </div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {operationalAlerts.reconcilingCount === null
                      ? '—'
                      : `${operationalAlerts.reconcilingCount} đơn`}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {operationalAlerts.reconcilingCount !== null &&
                    operationalAlerts.reconcilingCount > 0 && (
                      <ActionBadge tone="warning" className="text-[10px]">
                        Cần xử lý
                      </ActionBadge>
                    )}
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors" />
                </div>
              </Link>

              {/* 2.3. Sản phẩm nguồn tạm hết hàng */}
              <Link
                href="/admin/products?status=OUT_OF_STOCK"
                className="p-3 sm:px-4 sm:py-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-slate-400 dark:hover:border-slate-600 shadow-none transition-colors group flex items-center justify-between gap-3 focus:outline-none focus:ring-2 focus:ring-slate-400"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                    <span className="truncate">Nguồn tạm hết hàng</span>
                  </div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {operationalAlerts.outOfStockCount === null
                      ? '—'
                      : `${operationalAlerts.outOfStockCount} sản phẩm`}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <ActionBadge tone="neutral" className="text-[10px]">
                    Theo dõi
                  </ActionBadge>
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-300 transition-colors" />
                </div>
              </Link>
            </section>

            {/* 3. Bảng Đơn hàng mới nhất (Ưu tiên ngay sau dải cảnh báo) */}
            <section aria-label="Đơn hàng mới nhất" className="space-y-3">
              <div className="flex items-center justify-between pb-1">
                <div>
                  <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                    Đơn hàng mới nhất
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    5 đơn gần nhất cần theo dõi
                  </p>
                </div>

                <Link
                  href="/admin/orders"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 transition-colors"
                >
                  <span>Xem toàn bộ đơn</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {ordersError ? (
                <ErrorState
                  title="Không thể tải đơn hàng mới nhất"
                  description={ordersError}
                  onRetry={() => void fetchData()}
                />
              ) : ordersLoading && recentOrders.length === 0 ? (
                <OrdersTableSkeleton rows={5} showPagination={false} />
              ) : recentOrders.length === 0 ? (
                <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-8 shadow-none">
                  <EmptyState title="Chưa có đơn hàng." />
                </div>
              ) : (
                <OrdersTable
                  orders={recentOrders}
                  isFetching={ordersLoading}
                  onSelectOrder={handleSelectOrder}
                  hideToolbar
                />
              )}
            </section>

            {/* 4. Khu vực Phân tích + Nhà cung cấp (Desktop chia 60/40 ~ col 7/5) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Cột trái (7/12 ~ 60%): Biểu đồ Doanh thu & Lợi nhuận compact */}
              <div className="lg:col-span-7">
                <RevenueTimeline
                  revenueVnd={overview.revenueVnd}
                  supplierCostVnd={overview.supplierCostVnd}
                  grossProfitVnd={overview.grossProfitVnd}
                />
              </div>

              {/* Cột phải (5/12 ~ 40%): Ví nhà cung cấp compact list */}
              <section
                aria-label="Ví nhà cung cấp"
                className="lg:col-span-5 rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {/* Header */}
                  <div className="p-4 sm:px-5 sm:py-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 gap-3">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        Ví nhà cung cấp ({supplierWallets.length})
                      </h3>
                    </div>

                    <Link
                      href="/admin/wallet"
                      className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 flex items-center gap-1 transition-colors"
                    >
                      <span>Quản lý ví</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {supplierWallets.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      <p role="status">
                        {walletsLoading
                          ? 'Đang tải ví nhà cung cấp…'
                          : 'Chưa có dữ liệu ví nhà cung cấp.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {displayedWallets.map((wallet) => (
                        <div
                          key={wallet.supplierId}
                          className="p-3 sm:px-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-3"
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
                                <ActionBadge tone="warning" className="shrink-0 text-[10px]">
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

                          <div className="text-right shrink-0 space-y-1">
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
                            <div>
                              <StatusBadge tone={wallet.statusTone} className="text-[10px]">
                                {wallet.statusLabel}
                              </StatusBadge>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Footer bar if > 5 items */}
                {hasMoreWallets && (
                  <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-between text-xs px-4">
                    <span className="text-slate-500 dark:text-slate-400 text-[11px]">
                      Hiển thị 5 trong số {supplierWallets.length} ví
                    </span>
                    <Link
                      href="/admin/wallet"
                      className="inline-flex items-center gap-1 font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 transition-colors text-xs"
                    >
                      <span>Xem tất cả ({supplierWallets.length})</span>
                      <ChevronRight className="w-3.5 h-3.5" />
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
