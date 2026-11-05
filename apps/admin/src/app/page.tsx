'use client';

import React, { useState, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { KpiCard } from '@/components/KpiCard';
import { OrdersTable } from '@/components/OrdersTable';
import { BotHealthBadge } from '@/components/StatusBadge';
import { DashboardLoadingSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import {
  formatCurrencyVnd,
  formatSupplierBalanceVnd,
  formatShortDateTimeVi,
} from '@/lib/formatters';
import { AdminOrder, AdminOverview } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { orderView } from '@/lib/order-view';

export default function DashboardOverviewPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentOrders, setRecentOrders] = useState<AdminOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paymentMode, setPaymentMode] = useState<string | null>(null);
  const [supplierHealth, setSupplierHealth] = useState<string | null>(null);

  const fetchData = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const [overviewData, ordersPage, health] = await Promise.all([
          dataProvider.getOverview(undefined, { signal }),
          dataProvider.getOrders({ page: 1, limit: 5 }, { signal }),
          Promise.allSettled([
            dataProvider.getPaymentHealth({ signal }),
            dataProvider.getCatalogHealth({ signal }),
          ]),
        ]);

        if (signal?.aborted) return;

        setOverview(overviewData);
        setPaymentMode(health[0].status === 'fulfilled' ? health[0].value.mode : null);
        setSupplierHealth(health[1].status === 'fulfilled' ? health[1].value.supplierHealth : null);

        const mappedOrders = ordersPage.items.map(orderView);

        setRecentOrders(mappedOrders);
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = err instanceof Error ? err.message : 'Không thể tải dữ liệu tổng quan. Thử lại.';
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, handleAuthError]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchData(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchData]);

  const handleSelectOrder = async (order: AdminOrder) => {
    setSelectedOrder({ ...order, detailLoading: true });
    setDrawerOpen(true);
    try {
      const detail = await dataProvider.getOrder(order.id);
      setSelectedOrder(current => current?.id === order.id ? orderView(detail) : current);
    } catch (err) {
      if (handleAuthError(err)) return;
      setSelectedOrder(current => current?.id === order.id ? { ...current, detailLoading: false, detailError: 'Không thể tải chi tiết. Đóng và mở lại để thử lại.' } : current);
    }
  };

  return (
    <AdminShell
      title="Tổng quan"
      subtitle="Số liệu kinh doanh và trạng thái vận hành hệ thống"
      attentionCount={overview?.attentionOrders || 0}
      isLowBalance={overview?.isLowBalance === true}
      isLoading={isLoading}
    >
      <div className="space-y-6">
        {/* Header Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Bảng điều khiển Vận hành
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Số liệu hôm nay theo giờ Việt Nam
            </p>
          </div>

          <button
            type="button"
            onClick={() => fetchData()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>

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

              <KpiCard
                title="Số dư Ví SumiStore"
                value={formatSupplierBalanceVnd(overview.supplierBalanceVnd)}
                subtext={
                  overview.supplierBalanceCheckedAt
                    ? `Cập nhật: ${formatShortDateTimeVi(overview.supplierBalanceCheckedAt)}`
                    : 'Cổng đối tác SumiStore'
                }
                icon={Wallet}
                variant={
                  overview.isLowBalance === true
                    ? 'warning'
                    : 'default'
                }
              />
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
                  <span className="text-[11px] text-slate-400 font-medium">
                    Không gồm giao dịch thử nghiệm
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-2">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="text-xs text-slate-500 font-medium">Tổng thu khách trả</p>
                    <p className="text-base font-bold text-slate-900">
                      {formatCurrencyVnd(overview.revenueVnd)}
                    </p>
                    <p className="text-[10px] text-slate-400">Doanh thu thanh toán hợp lệ</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <p className="text-xs text-slate-500 font-medium">Giá vốn ước tính</p>
                    <p className="text-base font-bold text-slate-900">
                      {formatCurrencyVnd(overview.supplierCostVnd, 'Chưa xác định')}
                    </p>
                    <p className="text-[10px] text-slate-400">Theo giá vốn khi đặt đơn</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100 space-y-1">
                    <p className="text-xs text-emerald-800 font-medium">Lợi nhuận gộp ước tính</p>
                    <p className="text-base font-bold text-emerald-700">
                      {formatCurrencyVnd(overview.grossProfitVnd, 'Chưa xác định')}
                    </p>
                    <p className="text-[10px] text-emerald-600">
                      {overview.grossProfitVnd === null ? 'Thiếu giá vốn của đơn hàng' : overview.revenueVnd > 0
                        ? `Biên lãi: ${Math.round((overview.grossProfitVnd / overview.revenueVnd) * 100)}%`
                        : 'Chưa có phát sinh'}
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/60 text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-700">Lưu ý số liệu:</p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Doanh thu gồm đơn đã thanh toán tạo hôm nay. Giá vốn là ước tính lúc đặt đơn, chưa phải chi phí quyết toán nhà cung cấp.
                  </p>
                </div>
              </div>

              {/* Right Col: System Health & Status */}
              <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-brand-600" />
                    <h3 className="text-sm font-semibold text-slate-800">Trạng thái Vận hành</h3>
                  </div>
                  <BotHealthBadge status={overview.botHealth} />
                </div>

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50">
                    <span className="text-slate-600 font-medium">Worker Background</span>
                    <span className="font-semibold text-slate-800">
                      {overview.botHealth === 'ONLINE' ? 'Đang hoạt động' : 'Chưa có tín hiệu'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50">
                    <span className="text-slate-600 font-medium">Cổng thanh toán QR</span>
                    <span className="font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 text-[11px]">
                      {paymentMode === 'TEST' ? 'Kiểm thử' : paymentMode === 'DISABLED' ? 'Đã tắt' : 'Chưa xác minh'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50">
                    <span className="text-slate-600 font-medium">Đối tác SumiStore</span>
                    <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                      {supplierHealth === 'ONLINE' ? 'Đã kết nối' : supplierHealth === 'DEGRADED' ? 'Cần cập nhật' : 'Chưa xác minh'}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <Link
                    href="/settings"
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <span>Xem cài đặt vận hành</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Recent Orders Section */}
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">
                    Đơn hàng mới nhất
                  </h3>
                  <p className="text-xs text-slate-400">
                    5 giao dịch gần đây nhất được ghi nhận trong hệ thống
                  </p>
                </div>

                <Link
                  href="/orders"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
                >
                  <span>Xem toàn bộ đơn</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {recentOrders.length === 0 ? (
                <EmptyState
                  title="Chưa có đơn hàng nào trong hệ thống"
                  description="Khi người dùng Telegram khởi tạo đơn hàng qua bot, dữ liệu giao dịch thực tế sẽ xuất hiện tại đây."
                />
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
