'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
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
  Activity,
  CreditCard,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { KpiCard } from '@/components/KpiCard';
import { RevenueTimeline } from '@/components/RevenueTimeline';
import { OrdersTable } from '@/components/OrdersTable';
import { ActionBadge, BotHealthBadge, StatusBadge } from '@/components/StatusBadge';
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
import { supplierWalletsVnd } from '@/lib/supplier-wallet-vnd';
import type { SupplierWalletViewModel, SupplierWalletStatusTone } from '@/lib/supplier-wallet';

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

  const fetchData = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const walletErrors: { sumi?: string; canboso?: string; vuavia?: string } = {};
        const walletFailed = (source: keyof typeof walletErrors) => (error: unknown) => {
          if (isAbortError(error)) throw error;
          walletErrors[source] = friendlyError(error);
          return null;
        };
        const [
          overviewData,
          ordersPage,
          health,
          fulfillmentHealthRes,
          catalogStatsRes,
          canbosoBalanceRes,
          sumiWalletRes,
          vuaviaBalanceRes,
        ] = await Promise.all([
          dataProvider.getOverview(undefined, { signal }),
          dataProvider.getOrders({ page: 1, limit: 5 }, { signal }),
          Promise.allSettled([
            dataProvider.getPaymentHealth({ signal }),
            dataProvider.getCatalogHealth({ signal }),
          ]),
          dataProvider.getFulfillmentHealth({ signal }).catch(() => null),
          dataProvider.getCatalogProductStats({ signal }).catch(() => null),
          dataProvider.getCanbosoBalance({ signal }).catch(walletFailed('canboso')),
          dataProvider.getSupplierWallet({ signal }).catch(walletFailed('sumi')),
          dataProvider.getVuaviaBalance({ signal }).catch(walletFailed('vuavia')),
        ]);

        if (signal?.aborted) return;

        setOverview(overviewData);

        const walletViews = supplierWalletsVnd({
          sumi: sumiWalletRes,
          canboso: canbosoBalanceRes?.snapshot ?? null,
          vuavia: vuaviaBalanceRes?.snapshot ?? null,
          errors: walletErrors,
        });
        const loadedWallets = [walletViews.sumi, walletViews.canboso, walletViews.vuavia];
        setSupplierWallets(loadedWallets);
        setWalletThresholdVnd(walletViews.thresholdVnd);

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
                const readyWallets = activeWallets.filter((w) => w.isReady);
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
                    : !allReady
                      ? 'Có nguồn chưa cập nhật số dư'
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

            {/* 1. Cần xử lý vận hành (Flat Section, không lồng card) */}
            <section aria-label="Cần xử lý vận hành" className="space-y-3">
              <div className="flex items-center justify-between pb-1 border-b border-slate-200/60 dark:border-slate-800/80">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Cần xử lý vận hành</h3>
                </div>
                <span className="text-xs text-slate-400 dark:text-slate-500 hidden sm:inline">
                  Tồn kho nguồn & đơn cần xử lý
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1.1. Đã thanh toán, chưa giao */}
                <Link
                  href="/admin/fulfillment"
                  className="p-4 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-brand-500/60 dark:hover:border-brand-500/60 shadow-none transition-colors group flex flex-col justify-between min-h-[96px] focus:outline-none focus:ring-2 focus:ring-brand-500"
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
                        <ActionBadge tone="info" className="shrink-0">Chờ giao</ActionBadge>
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
                  className="p-4 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-amber-500/60 dark:hover:border-amber-500/60 shadow-none transition-colors group flex flex-col justify-between min-h-[96px] focus:outline-none focus:ring-2 focus:ring-amber-500"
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
                        <ActionBadge tone="warning" className="shrink-0">Cần xử lý</ActionBadge>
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
                  className="p-4 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-slate-400 dark:hover:border-slate-600 shadow-none transition-colors group flex flex-col justify-between min-h-[96px] focus:outline-none focus:ring-2 focus:ring-slate-400"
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
                    <ActionBadge tone="neutral" className="shrink-0">Theo dõi</ActionBadge>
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

            {/* 2. Doanh thu & Giá vốn hôm nay (Flat Section, không lồng card) */}
            <section aria-label="Doanh thu & Giá vốn hôm nay" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-200/60 dark:border-slate-800/80">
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="p-4 rounded-xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1 shadow-none">
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium block">Tổng thu khách trả</span>
                  <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatCurrencyVnd(overview.revenueVnd)}
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">Doanh thu thanh toán hợp lệ</p>
                </div>

                <div className="p-4 rounded-xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1 shadow-none">
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium block">Giá vốn ước tính</span>
                  <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatCurrencyVnd(overview.supplierCostVnd, 'Chưa xác định')}
                  </div>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">Theo giá vốn khi đặt đơn</p>
                </div>

                <div className="p-4 rounded-xl bg-white/70 dark:bg-slate-900/70 border border-emerald-200/70 dark:border-emerald-900/40 space-y-1 shadow-none">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">Lợi nhuận gộp ước tính</span>
                    {overview.grossProfitVnd !== null && overview.revenueVnd > 0 && (
                      <StatusBadge tone="success" className="text-[10px]">
                        Biên lãi {Math.round((overview.grossProfitVnd / overview.revenueVnd) * 100)}%
                      </StatusBadge>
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

            {/* 3. Compact Operational Status Bar (Full Width) */}
            <section
              aria-label="Trạng thái vận hành"
              className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              {/* Left: Title & Overview bot health */}
              <div className="flex items-center gap-2 shrink-0">
                <Bot className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Trạng thái vận hành
                </h3>
                <BotHealthBadge status={overview.botHealth} />
              </div>

              {/* Center/Right: Inline Service Status Items */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                {/* Service 1: Background Worker */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border border-slate-200/60 dark:border-slate-700/60 bg-slate-50/50 dark:bg-slate-800/40">
                  <Activity className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <span className="text-slate-600 dark:text-slate-300">Xử lý nền:</span>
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

                {/* Service 2: QR Payment Gateway */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border border-slate-200/60 dark:border-slate-700/60 bg-slate-50/50 dark:bg-slate-800/40">
                  <CreditCard className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <span className="text-slate-600 dark:text-slate-300">Cổng thanh toán QR:</span>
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

                {/* Action: Cài đặt vận hành */}
                <Link
                  href="/admin/settings"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                >
                  <span>Cài đặt vận hành</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </section>

            {/* 4. Supplier Wallets Table (Full Width) */}
            <section
              aria-label="Ví nhà cung cấp"
              className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden"
            >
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
                  <p>Chưa có dữ liệu ví nhà cung cấp.</p>
                </div>
              ) : (
                <>
                  {/* Desktop Table View */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th scope="col" className="py-2.5 px-4 font-semibold">Nhà cung cấp</th>
                          <th scope="col" className="py-2.5 px-4 font-semibold text-right">Số dư khả dụng</th>
                          <th scope="col" className="py-2.5 px-4 font-semibold">Cập nhật lần cuối</th>
                          <th scope="col" className="py-2.5 px-4 font-semibold text-right">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {displayedWallets.map((wallet) => (
                          <tr
                            key={wallet.supplierId}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            {/* 1. Nhà cung cấp */}
                            <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <Link
                                  href="/admin/wallet"
                                  className="hover:text-brand-600 dark:hover:text-brand-400 focus-visible:outline-none focus-visible:underline"
                                >
                                  {wallet.supplierName}
                                </Link>
                                {wallet.isStale && (
                                  <ActionBadge tone="warning" className="shrink-0 text-[10px]">
                                    Dữ liệu cũ
                                  </ActionBadge>
                                )}
                              </div>
                            </td>

                            {/* 2. Số dư (căn phải, tabular nums) */}
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {wallet.hasData && wallet.primaryAmountFormatted !== null ? (
                                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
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
                            </td>

                            {/* 3. Cập nhật lần cuối */}
                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap text-[11px]">
                              {wallet.fetchedAtFormatted || (
                                <span className="italic text-slate-400 dark:text-slate-500">Chưa cập nhật</span>
                              )}
                            </td>

                            {/* 4. Trạng thái (căn phải) */}
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <StatusBadge tone={wallet.statusTone}>
                                {wallet.statusLabel}
                              </StatusBadge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile: Compact 2-Tier Row List */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {displayedWallets.map((wallet) => (
                      <Link
                        key={wallet.supplierId}
                        href="/admin/wallet"
                        className="block p-3.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset"
                      >
                        {/* Tier 1: Tên + Trạng thái */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs truncate">
                              {wallet.supplierName}
                            </span>
                            {wallet.isStale && (
                              <ActionBadge tone="warning" className="shrink-0 text-[10px]">
                                Dữ liệu cũ
                              </ActionBadge>
                            )}
                          </div>
                          <StatusBadge tone={wallet.statusTone} className="shrink-0 text-[10px]">
                            {wallet.statusLabel}
                          </StatusBadge>
                        </div>

                        {/* Tier 2: Thời điểm cập nhật + Số dư */}
                        <div className="flex items-center justify-between gap-2 mt-1.5 text-xs">
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                            {wallet.fetchedAtFormatted ? `Cập nhật: ${wallet.fetchedAtFormatted}` : 'Chưa cập nhật'}
                          </span>
                          <div className="font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                            {wallet.hasData && wallet.primaryAmountFormatted !== null ? (
                              wallet.primaryAmountFormatted
                            ) : wallet.isAuthError ? (
                              <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                Lỗi xác thực
                              </span>
                            ) : wallet.errorMessage ? (
                              <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                Lỗi kết nối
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
                        </div>
                      </Link>
                    ))}
                  </div>

                  {/* Footer bar if > 5 items */}
                  {hasMoreWallets && (
                    <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-between text-xs px-4">
                      <span className="text-slate-500 dark:text-slate-400">
                        Hiển thị 5 trong số {supplierWallets.length} nhà cung cấp
                      </span>
                      <Link
                        href="/admin/wallet"
                        className="inline-flex items-center gap-1 font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 transition-colors"
                      >
                        <span>Xem tất cả ({supplierWallets.length})</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  )}
                </>
              )}
            </section>

            <RevenueTimeline />

            {/* Recent Orders Section */}
            <section aria-label="Đơn hàng mới nhất" className="space-y-3">
              <div className="flex items-center justify-between pb-1">
                <div>
                  <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">Đơn hàng mới nhất</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">5 đơn gần nhất cần theo dõi</p>
                </div>

                <Link
                  href="/admin/orders"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 transition-colors"
                >
                  <span>Xem toàn bộ đơn</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {recentOrders.length === 0 ? (
                <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-8 shadow-none">
                  <EmptyState title="Chưa có đơn hàng." />
                </div>
              ) : (
                <OrdersTable orders={recentOrders} onSelectOrder={handleSelectOrder} hideToolbar />
              )}
            </section>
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
