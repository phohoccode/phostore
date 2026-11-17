'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  ShoppingCart,
  AlertCircle,
  Bot,
  Wallet,
  RefreshCw,
  ChevronRight,
  TrendingUp,
  ShieldAlert,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import { RevenueTimeline } from '@/components/RevenueTimeline';
import { OrdersTable } from '@/components/OrdersTable';
import { BotHealthBadge, StatusBadge } from '@/components/StatusBadge';
import { DashboardLoadingSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import {
  formatCurrencyVnd,
  formatSupplierBalanceVnd,
  formatShortDateTimeVi,
} from '@/lib/formatters';
import { AdminOrder, AdminOverview } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { orderView } from '@/lib/order-view';
import { createRequestFence, isAbortError } from '@/lib/admin-request';
import {
  toSumiStoreWalletViewModel,
  toCanbosoWalletViewModel,
  type SupplierWalletViewModel,
} from '@/lib/supplier-wallet';
import type { CatalogWalletDto } from '@sumistore/contracts';

export default function DashboardOverviewPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges, updateBadges } = useAdminBadges();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentOrders, setRecentOrders] = useState<AdminOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const detailAbortRef = useRef<AbortController | null>(null);
  const detailFenceRef = useRef(createRequestFence());
  const [paymentMode, setPaymentMode] = useState<string | null>(null);
  const [supplierHealth, setSupplierHealth] = useState<string | null>(null);
  const [supplierWallets, setSupplierWallets] = useState<SupplierWalletViewModel[]>([]);
  const [operationalAlerts, setOperationalAlerts] = useState<{
    paidUndeliveredCount: number | null;
    reconcilingCount: number | null;
    outOfStockCount: number | null;
  }>({
    paidUndeliveredCount: null,
    reconcilingCount: null,
    outOfStockCount: null,
  });

  const fetchData = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const [
          overviewData,
          ordersPage,
          health,
          fulfillmentHealthRes,
          catalogStatsRes,
          canbosoBalanceRes,
          sumiWalletRes,
        ] = await Promise.all([
          dataProvider.getOverview(undefined, { signal }),
          dataProvider.getOrders({ page: 1, limit: 5 }, { signal }),
          Promise.allSettled([
            dataProvider.getPaymentHealth({ signal }),
            dataProvider.getCatalogHealth({ signal }),
          ]),
          dataProvider.getFulfillmentHealth({ signal }).catch(() => null),
          dataProvider.getCatalogProductStats({ signal }).catch(() => null),
          dataProvider.getCanbosoBalance({ signal }).catch(() => null),
          dataProvider.getSupplierWallet({ signal }).catch(() => null),
        ]);

        if (signal?.aborted) return;

        setOverview(overviewData);

        const effectiveSumiDto: CatalogWalletDto = sumiWalletRes ?? {
          supplierBalanceVnd: overviewData.supplierBalanceVnd,
          supplierBalanceCheckedAt: overviewData.supplierBalanceCheckedAt,
          lowBalanceThresholdVnd: 100000,
          isLowBalance: overviewData.isLowBalance ?? false,
          freshness: overviewData.supplierBalanceCheckedAt ? 'FRESH' : 'UNKNOWN',
          lastErrorCode: null,
          lastAttemptAt: null,
          refreshAvailableAt: null,
          recentTransactions: [],
        };
        const sumiVm = toSumiStoreWalletViewModel(effectiveSumiDto);
        const canbosoVm = toCanbosoWalletViewModel(canbosoBalanceRes?.snapshot ?? null);
        const loadedWallets = [sumiVm, canbosoVm];
        setSupplierWallets(loadedWallets);

        const anyLowBalance = loadedWallets.some(
          (w) => w.threshold?.isBelowThreshold || w.isPrimaryZero,
        );
        updateBadges({ isLowBalance: anyLowBalance });

        setPaymentMode(health[0].status === 'fulfilled' ? health[0].value.mode : null);
        setSupplierHealth(health[1].status === 'fulfilled' ? health[1].value.supplierHealth : null);

        setOperationalAlerts({
          paidUndeliveredCount:
            fulfillmentHealthRes && typeof fulfillmentHealthRes.paidUndeliveredCount === 'number'
              ? fulfillmentHealthRes.paidUndeliveredCount
              : null,
          reconcilingCount:
            fulfillmentHealthRes && typeof fulfillmentHealthRes.purchaseReconciling === 'number'
              ? fulfillmentHealthRes.purchaseReconciling
              : null,
          outOfStockCount:
            catalogStatsRes && typeof catalogStatsRes.outOfStock === 'number'
              ? catalogStatsRes.outOfStock
              : null,
        });

        const mappedOrders = ordersPage.items.map(orderView);

        setRecentOrders(mappedOrders);
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, handleAuthError, updateBadges],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchData(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchData]);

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

  return (
    <AdminShell title="Tổng quan" isLoading={isLoading}>
      <div className="space-y-6">
        {/* Unified Page Header */}
        <PageHeader
          title="Tổng quan Hoạt động"
          subtitle="Số liệu vận hành và doanh thu hôm nay theo giờ Việt Nam"
          actions={
            <button
              type="button"
              onClick={() => {
                void fetchData();
                void refreshBadges({ force: true });
              }}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isLoading ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {/* Loading State */}
        {(isLoading || (!overview && !error)) && <DashboardLoadingSkeleton />}

        {/* Error State */}
        {!isLoading && error && (
          <ErrorState
            title="Không thể tải dữ liệu tổng quan"
            description={error}
            onRetry={() => fetchData()}
          />
        )}

        {/* Loaded data */}
        {!isLoading && !error && overview && (
          <>
            {/* 4 Core KPI Cards */}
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

              {/* Tầng 1: Sức khỏe Ví Đối tác */}
              {(() => {
                const activeWallets = supplierWallets.filter((w) => w.configured);
                const readyWallets = activeWallets.filter(
                  (w) =>
                    !w.threshold?.isBelowThreshold && !w.isPrimaryZero && w.statusTone !== 'danger',
                );
                const lowBalanceWallets = activeWallets.filter(
                  (w) => w.threshold?.isBelowThreshold || w.isPrimaryZero,
                );
                const errorWallets = activeWallets.filter((w) => w.statusTone === 'danger');

                const hasLowBalance = lowBalanceWallets.length > 0;
                const hasError = errorWallets.length > 0;
                const allReady =
                  activeWallets.length > 0 && readyWallets.length === activeWallets.length;

                const kpiValue =
                  activeWallets.length > 0
                    ? `${readyWallets.length}/${activeWallets.length} Sẵn sàng`
                    : formatSupplierBalanceVnd(overview.supplierBalanceVnd);

                const kpiSubtext = hasLowBalance
                  ? `${lowBalanceWallets.map((w) => w.supplierName).join(', ')} sắp hết tiền`
                  : hasError
                    ? `${errorWallets.map((w) => w.supplierName).join(', ')} lỗi kết nối`
                    : overview.supplierBalanceCheckedAt
                      ? `Cập nhật: ${formatShortDateTimeVi(overview.supplierBalanceCheckedAt)}`
                      : 'Tất cả nguồn đủ hạn mức';

                const kpiVariant = hasError
                  ? 'danger'
                  : hasLowBalance
                    ? 'warning'
                    : allReady
                      ? 'success'
                      : 'default';

                const kpiBadge = hasLowBalance
                  ? 'Cần nạp'
                  : hasError
                    ? 'Lỗi ví'
                    : allReady
                      ? 'Ổn định'
                      : undefined;

                return (
                  <Link
                    href="/admin/wallet"
                    className="block group focus:outline-none focus:ring-2 focus:ring-brand-500 rounded-2xl transition-transform active:scale-[0.99]"
                    title="Nhấn để xem chi tiết ví nhà cung cấp"
                  >
                    <KpiCard
                      title="Ví Nhà Cung Cấp"
                      value={kpiValue}
                      subtext={kpiSubtext}
                      icon={Wallet}
                      variant={kpiVariant}
                      badge={kpiBadge}
                      note="Xem ví ↗"
                    />
                  </Link>
                );
              })()}
            </div>

            {/* 1. Cần xử lý vận hành */}
            <section
              aria-label="Cần xử lý vận hành"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-subtle p-4 sm:p-5"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Cần xử lý vận hành</h3>
                </div>
                <span className="text-xs text-slate-400 dark:text-slate-500 hidden sm:inline">
                  Tồn kho nguồn & đơn cần xử lý
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
                {/* 1.1. Đã thanh toán, chưa giao */}
                <Link
                  href="/admin/fulfillment"
                  className="p-3.5 sm:p-4 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-brand-300 dark:hover:border-brand-500 hover:shadow-xs transition-all group flex flex-col justify-between min-h-[96px] focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Đã thanh toán · Chưa giao
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors shrink-0" />
                  </div>
                  <div className="my-1.5 flex items-baseline justify-between gap-2">
                    <div className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors tabular-nums">
                      {operationalAlerts.paidUndeliveredCount === null
                        ? 'Chưa xác minh'
                        : `${operationalAlerts.paidUndeliveredCount} đơn`}
                    </div>
                    {operationalAlerts.paidUndeliveredCount !== null &&
                      operationalAlerts.paidUndeliveredCount > 0 && (
                        <span className="text-[10px] font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 px-1.5 py-0.5 rounded-full shrink-0">
                          Chờ giao
                        </span>
                      )}
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {operationalAlerts.paidUndeliveredCount === null
                      ? 'Chưa xác minh dữ liệu vận hành'
                      : operationalAlerts.paidUndeliveredCount === 0
                        ? 'Tất cả đơn đã giao xong'
                        : 'Đơn đã thanh toán, đang chờ xử lý'}
                  </p>
                </Link>

                {/* 1.2. Chờ đối soát */}
                <Link
                  href="/admin/fulfillment?status=RECONCILING"
                  className="p-3.5 sm:p-4 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-amber-300 dark:hover:border-amber-500 hover:shadow-xs transition-all group flex flex-col justify-between min-h-[96px] focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Chờ đối soát</span>
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors shrink-0" />
                  </div>
                  <div className="my-1.5 flex items-baseline justify-between gap-2">
                    <div className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors tabular-nums">
                      {operationalAlerts.reconcilingCount === null
                        ? 'Chưa xác minh'
                        : `${operationalAlerts.reconcilingCount} đơn`}
                    </div>
                    {operationalAlerts.reconcilingCount !== null &&
                      operationalAlerts.reconcilingCount > 0 && (
                        <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded-full shrink-0">
                          Cần xử lý
                        </span>
                      )}
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {operationalAlerts.reconcilingCount === null
                      ? 'Chưa xác minh dữ liệu đối soát'
                      : operationalAlerts.reconcilingCount === 0
                        ? 'Không có đơn cần đối soát'
                        : 'Đơn cần đối soát kết quả mua'}
                  </p>
                </Link>

                {/* 1.3. Sản phẩm nguồn tạm hết hàng */}
                <Link
                  href="/admin/products?status=OUT_OF_STOCK"
                  className="p-3.5 sm:p-4 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-xs transition-all group flex flex-col justify-between min-h-[96px] focus:outline-none focus:ring-2 focus:ring-slate-400"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Nguồn tạm hết hàng</span>
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors shrink-0" />
                  </div>
                  <div className="my-1.5 flex items-baseline justify-between gap-2">
                    <div className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-slate-700 dark:group-hover:text-slate-300 transition-colors tabular-nums">
                      {operationalAlerts.outOfStockCount === null
                        ? 'Chưa xác minh'
                        : `${operationalAlerts.outOfStockCount} sản phẩm`}
                    </div>
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 rounded-full shrink-0">
                      Theo dõi
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {operationalAlerts.outOfStockCount === null
                      ? 'Chưa xác minh tồn kho nguồn'
                      : operationalAlerts.outOfStockCount === 0
                        ? 'Tồn kho nguồn ổn định'
                        : 'Sản phẩm tạm hết hàng từ nhà cung cấp'}
                  </p>
                </Link>
              </div>
            </section>

            {/* 2. Doanh thu & Giá vốn hôm nay */}
            <section
              aria-label="Doanh thu & Giá vốn hôm nay"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-subtle p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Doanh thu & Giá vốn hôm nay
                  </h3>
                </div>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  * Doanh thu tính trên đơn tạo hôm nay đã thanh toán; giá vốn ước tính khi đặt đơn.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-1">
                <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-100/90 dark:border-slate-800 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium block">Tổng thu khách trả</span>
                  <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatCurrencyVnd(overview.revenueVnd)}
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">Doanh thu thanh toán hợp lệ</p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-100/90 dark:border-slate-800 space-y-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium block">Giá vốn ước tính</span>
                  <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatCurrencyVnd(overview.supplierCostVnd, 'Chưa xác định')}
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">Theo giá vốn khi đặt đơn</p>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/60 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">Lợi nhuận gộp ước tính</span>
                    {overview.grossProfitVnd !== null && overview.revenueVnd > 0 && (
                      <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-white/80 dark:bg-slate-800/80 border border-emerald-200 dark:border-emerald-800 px-1.5 py-0.5 rounded">
                        Biên lãi {Math.round((overview.grossProfitVnd / overview.revenueVnd) * 100)}%
                      </span>
                    )}
                  </div>
                  <div className="text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatCurrencyVnd(overview.grossProfitVnd, 'Chưa xác định')}
                  </div>
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate">
                    {overview.grossProfitVnd === null
                      ? 'Thiếu giá vốn của đơn hàng'
                      : overview.revenueVnd > 0
                        ? 'Chênh lệch doanh thu và giá vốn'
                        : 'Chưa có phát sinh'}
                  </p>
                </div>
              </div>
            </section>

            {/* 3 & 4. Trạng thái Vận hành & Ví Đối tác Nguồn (Balanced 2-Column Grid) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6">
              {/* Card A: Trạng thái Vận hành */}
              <section
                aria-label="Trạng thái Vận hành"
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-subtle p-4 sm:p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 gap-2">
                    <div className="flex items-center gap-2">
                      <Bot className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Trạng thái Vận hành</h3>
                    </div>
                    <BotHealthBadge status={overview.botHealth} />
                  </div>

                  <div className="space-y-2.5 text-xs">
                    {/* Worker Heartbeat */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 block">Tiến trình xử lý nền</span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 block truncate">
                          Xử lý hàng đợi mua & giao tự động
                        </span>
                      </div>
                      <StatusBadge
                        dot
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
                          ? 'Đang hoạt động'
                          : overview.botHealth === 'DEGRADED'
                            ? 'Có cảnh báo'
                            : overview.botHealth === 'OFFLINE'
                              ? 'Đã dừng'
                              : 'Chưa xác định'}
                      </StatusBadge>
                    </div>

                    {/* QR Payment Gateway */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 block">Cổng thanh toán QR</span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 block truncate">
                          Xác nhận chuyển khoản SePay / VietQR
                        </span>
                      </div>
                      <StatusBadge
                        dot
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

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Link
                    href="/admin/settings"
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  >
                    <span>Xem cài đặt vận hành</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </Link>
                </div>
              </section>

              {/* Card B: Ví Đối Tác Nguồn */}
              <section
                aria-label="Ví Đối Tác Nguồn"
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-subtle p-4 sm:p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 gap-2">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        Ví Đối Tác Nguồn ({supplierWallets.length})
                      </h3>
                    </div>
                    <Link
                      href="/admin/wallet"
                      className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:underline flex items-center gap-0.5"
                    >
                      <span>Quản lý ví</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    {supplierWallets.length > 0 ? (
                      supplierWallets.map((wallet) => (
                        <div
                          key={wallet.supplierId}
                          className="flex items-center justify-between p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700 transition-colors gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {wallet.supplierName}
                              </span>
                              {wallet.isStale && (
                                <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-1.5 py-0.2 rounded shrink-0">
                                  Dữ liệu cũ
                                </span>
                              )}
                            </div>

                            {/* Balance Value - strictly respects 4 cases */}
                            <div className="flex items-baseline gap-1.5">
                              {wallet.hasData && wallet.primaryAmountFormatted !== null ? (
                                <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                  {wallet.primaryAmountFormatted}
                                </span>
                              ) : wallet.isAuthError ? (
                                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                                  Lỗi xác thực API
                                </span>
                              ) : wallet.errorMessage ? (
                                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                                  Không thể cập nhật
                                </span>
                              ) : !wallet.configured ? (
                                <span className="text-xs text-slate-400 dark:text-slate-500 italic">
                                  Chưa cấu hình
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400 dark:text-slate-500 italic">
                                  Chưa có dữ liệu
                                </span>
                              )}
                            </div>

                            {/* Subtitle / Threshold note / Multi-asset info */}
                            {wallet.threshold?.isBelowThreshold ? (
                              <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium truncate">
                                Dưới ngưỡng an toàn {wallet.threshold.formattedThreshold}
                              </p>
                            ) : wallet.assets && wallet.assets.length > 0 ? (
                              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                {wallet.assets.map((asset) => (
                                  <span
                                    key={asset.key}
                                    className="text-[10px] bg-slate-200/60 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-1 py-0.2 rounded font-medium"
                                  >
                                    {asset.label}: {asset.displayValue}
                                  </span>
                                ))}
                              </div>
                            ) : wallet.fetchedAtFormatted ? (
                              <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                                Cập nhật: {wallet.fetchedAtFormatted}
                              </p>
                            ) : null}
                          </div>

                          <StatusBadge dot tone={wallet.statusTone} className="shrink-0">
                            {wallet.statusLabel}
                          </StatusBadge>
                        </div>
                      ))
                    ) : (
                      <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 gap-2">
                        <span className="text-slate-600 dark:text-slate-300 font-medium">Đối tác SumiStore</span>
                        <StatusBadge
                          dot
                          tone={
                            supplierHealth === 'ONLINE'
                              ? 'success'
                              : supplierHealth === 'DEGRADED'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {supplierHealth === 'ONLINE'
                            ? 'Đã kết nối'
                            : supplierHealth === 'DEGRADED'
                              ? 'Cần cập nhật'
                              : 'Chưa xác minh'}
                        </StatusBadge>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Link
                    href="/admin/wallet"
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  >
                    <span>Chi tiết ví & lịch sử nạp</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  </Link>
                </div>
              </section>
            </div>

            <RevenueTimeline />

            {/* Recent Orders Section */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-subtle p-5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Đơn hàng mới nhất</h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500">5 đơn gần nhất</p>
                </div>

                <Link
                  href="/admin/orders"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300"
                >
                  <span>Xem toàn bộ đơn</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {recentOrders.length === 0 ? (
                <EmptyState title="Chưa có đơn hàng." />
              ) : (
                <OrdersTable orders={recentOrders} onSelectOrder={handleSelectOrder} />
              )}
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
