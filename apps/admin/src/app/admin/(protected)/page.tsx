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
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`}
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
                    !w.threshold?.isBelowThreshold &&
                    !w.isPrimaryZero &&
                    w.statusTone !== 'danger',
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

            {/* Cảnh báo vận hành & khôi phục đơn */}
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-brand-600" />
                  <h3 className="text-sm font-semibold text-slate-800">Cần xử lý vận hành</h3>
                </div>
                <span className="text-xs text-slate-400">Tồn kho nguồn & đơn cần xử lý</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
                {/* 1. Đã thanh toán, chưa giao */}
                <Link
                  href="/admin/fulfillment"
                  className="p-3.5 rounded-xl border transition-all hover:shadow-xs group flex items-start justify-between bg-slate-50 border-slate-200 hover:border-brand-300"
                >
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">
                      Đã thanh toán · Chưa giao
                    </span>
                    <div className="text-lg font-bold text-slate-900 group-hover:text-brand-600 transition-colors">
                      {operationalAlerts.paidUndeliveredCount === null
                        ? 'Chưa xác minh'
                        : `${operationalAlerts.paidUndeliveredCount} đơn`}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {operationalAlerts.paidUndeliveredCount === null
                        ? 'Chưa xác minh dữ liệu vận hành'
                        : operationalAlerts.paidUndeliveredCount === 0
                          ? 'Tất cả đơn đã giao xong'
                          : 'Đơn đã thanh toán, đang chờ xử lý'}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-brand-600 transition-colors mt-0.5" />
                </Link>

                {/* 2. Chờ đối soát */}
                <Link
                  href="/admin/fulfillment?status=RECONCILING"
                  className="p-3.5 rounded-xl border transition-all hover:shadow-xs group flex items-start justify-between bg-slate-50 border-slate-200 hover:border-amber-300"
                >
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">Chờ đối soát</span>
                    <div className="text-lg font-bold text-slate-900 group-hover:text-amber-700 transition-colors">
                      {operationalAlerts.reconcilingCount === null
                        ? 'Chưa xác minh'
                        : `${operationalAlerts.reconcilingCount} đơn`}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {operationalAlerts.reconcilingCount === null
                        ? 'Chưa xác minh dữ liệu đối soát'
                        : operationalAlerts.reconcilingCount === 0
                          ? 'Không có đơn cần đối soát'
                          : 'Đơn cần đối soát kết quả mua'}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-amber-700 transition-colors mt-0.5" />
                </Link>

                {/* 3. Sản phẩm nguồn hết hàng */}
                <Link
                  href="/admin/products?status=OUT_OF_STOCK"
                  className="p-3.5 rounded-xl border transition-all hover:shadow-xs group flex items-start justify-between bg-slate-50 border-slate-200 hover:border-rose-300"
                >
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">Nguồn tạm hết hàng</span>
                    <div className="text-lg font-bold text-slate-900 group-hover:text-rose-600 transition-colors">
                      {operationalAlerts.outOfStockCount === null
                        ? 'Chưa xác minh'
                        : `${operationalAlerts.outOfStockCount} sản phẩm`}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {operationalAlerts.outOfStockCount === null
                        ? 'Chưa xác minh tồn kho nguồn'
                        : operationalAlerts.outOfStockCount === 0
                          ? 'Tồn kho nguồn ổn định'
                          : 'Nguồn tạm hết hàng'}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-rose-600 transition-colors mt-0.5" />
                </Link>
              </div>
            </div>

            {/* Middle Section: Financial Metrics & Worker Status */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left 2 Cols: Financial Reconciliation Overview */}
              <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-brand-600" />
                    <h3 className="text-sm font-semibold text-slate-800">
                      Doanh thu & Giá vốn hôm nay
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-2">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="text-xs text-slate-500 font-medium">Tổng thu khách trả</p>
                    <p className="text-base font-bold text-slate-900 tabular-nums">
                      {formatCurrencyVnd(overview.revenueVnd)}
                    </p>
                    <p className="text-[10px] text-slate-400">Doanh thu thanh toán hợp lệ</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="text-xs text-slate-500 font-medium">Giá vốn ước tính</p>
                    <p className="text-base font-bold text-slate-900 tabular-nums">
                      {formatCurrencyVnd(overview.supplierCostVnd, 'Chưa xác định')}
                    </p>
                    <p className="text-[10px] text-slate-400">Theo giá vốn khi đặt đơn</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100 space-y-1">
                    <p className="text-xs text-emerald-800 font-medium">Lợi nhuận gộp ước tính</p>
                    <p className="text-base font-bold text-emerald-700 tabular-nums">
                      {formatCurrencyVnd(overview.grossProfitVnd, 'Chưa xác định')}
                    </p>
                    <p className="text-[10px] text-emerald-600">
                      {overview.grossProfitVnd === null
                        ? 'Thiếu giá vốn của đơn hàng'
                        : overview.revenueVnd > 0
                          ? `Biên lãi: ${Math.round((overview.grossProfitVnd / overview.revenueVnd) * 100)}%`
                          : 'Chưa có phát sinh'}
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                  * Doanh thu tính trên đơn tạo hôm nay đã thanh toán; giá vốn ước tính khi đặt đơn.
                </p>
              </div>

              {/* Right Col: System Health & Status */}
              <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-brand-600 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-800">Trạng thái Vận hành</h3>
                  </div>
                  <BotHealthBadge status={overview.botHealth} />
                </div>

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 gap-2">
                    <span className="font-medium text-slate-600">Tiến trình xử lý nền</span>
                    <span className="shrink-0 whitespace-nowrap font-semibold text-slate-800">
                      {overview.botHealth === 'ONLINE' ? 'Đang hoạt động' : 'Chưa xác định'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 gap-2">
                    <span className="text-slate-600 font-medium">Cổng thanh toán QR</span>
                    <StatusBadge
                      dot
                      tone={
                        paymentMode === 'LIVE'
                          ? 'success'
                          : paymentMode === 'TEST'
                            ? 'warning'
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

                  {/* Dynamic Multi-Supplier Wallets Status Feed */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        Ví Đối Tác Nguồn ({supplierWallets.length})
                      </span>
                      <Link
                        href="/admin/wallet"
                        className="text-[11px] font-semibold text-brand-600 hover:text-brand-700 hover:underline flex items-center gap-0.5"
                      >
                        <span>Quản lý ví</span>
                        <ChevronRight className="w-3 h-3" />
                      </Link>
                    </div>

                    <div className="space-y-2">
                      {supplierWallets.length > 0 ? (
                        supplierWallets.map((wallet) => (
                          <div
                            key={wallet.supplierId}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50/80 hover:bg-slate-50 border border-slate-100/80 transition-colors gap-2"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="text-slate-700 font-semibold truncate">
                                {wallet.supplierName}
                              </span>
                              {wallet.primaryAmountFormatted ? (
                                <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                                  {wallet.primaryAmountFormatted}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic shrink-0">
                                  Chưa có số dư
                                </span>
                              )}
                            </div>
                            <StatusBadge dot tone={wallet.statusTone}>
                              {wallet.statusLabel}
                            </StatusBadge>
                          </div>
                        ))
                      ) : (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 gap-2">
                          <span className="text-slate-600 font-medium">Đối tác SumiStore</span>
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
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <Link
                    href="/admin/settings"
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <span>Xem cài đặt vận hành</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </Link>
                </div>
              </div>
            </div>

            <RevenueTimeline />

            {/* Recent Orders Section */}
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">Đơn hàng mới nhất</h3>
                  <p className="text-xs text-slate-400">5 đơn gần nhất</p>
                </div>

                <Link
                  href="/admin/orders"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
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
