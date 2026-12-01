'use client';

import React, { type RefObject } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  DollarSign,
  PackageX,
  RefreshCw,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import type { AdminOrder, AdminOverview } from '@/types/dashboard-view';
import { CssCountUp } from '@/components/CssCountUp';
import { ErrorState } from '@/components/ErrorState';
import { OrdersTableSkeleton } from '@/components/LoadingSkeleton';
import { OrdersTable } from '@/components/OrdersTable';
import { ActionBadge, StatusBadge } from '@/components/StatusBadge';
import { formatCurrencyVnd } from '@/lib/formatters';
import type { SupplierWalletViewModel } from '@/lib/supplier-wallet';
import type { OperationalAlerts } from '@/lib/use-dashboard-overview';

export function DashboardHeader({
  isLoading,
  isRefreshing,
  overview,
  paymentMode,
  isSystemHealthy,
  hasSystemError,
  hasSystemWarning,
  statusDetailsOpen,
  setStatusDetailsOpen,
  statusRef,
  onRefresh,
}: {
  isLoading: boolean;
  isRefreshing: boolean;
  overview: AdminOverview | null;
  paymentMode: string | null;
  isSystemHealthy: boolean;
  hasSystemError: boolean;
  hasSystemWarning: boolean;
  statusDetailsOpen: boolean;
  setStatusDetailsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  statusRef: RefObject<HTMLDivElement>;
  onRefresh: () => void;
}) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Tổng quan hoạt động
        </h1>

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

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">Cổng thanh toán QR:</span>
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
          onClick={onRefresh}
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
  );
}

export function DashboardKpiStrip({
  overview,
  outOfStockCount,
}: {
  overview: AdminOverview;
  outOfStockCount: number | null;
}) {
  return (
    <section
      aria-label="Chỉ số KPI hôm nay"
      className="rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0] dark:divide-slate-800"
    >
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

      <div className="p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <PackageX className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          <span className="truncate">NGUỒN TẠM HẾT HÀNG</span>
        </div>
        <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight truncate">
          <CssCountUp
            value={outOfStockCount === null ? '—' : `${outOfStockCount} sản phẩm`}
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
  );
}

export function DashboardQuickActions({ alerts }: { alerts: OperationalAlerts }) {
  return (
    <section aria-label="Trạng thái đơn hàng nhanh" className="flex flex-wrap items-center gap-2.5">
      <Link
        href="/admin/fulfillment"
        className="inline-flex items-center gap-2 h-8 px-3.5 rounded-none border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium leading-none text-slate-700 dark:text-slate-200 shadow-none transition-colors whitespace-nowrap"
      >
        <span className="w-1.5 h-1.5 rounded-none bg-blue-500 shrink-0" />
        <span>Đã thanh toán · Chưa giao</span>
        <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
          ({alerts.paidUndeliveredCount === null ? '—' : `${alerts.paidUndeliveredCount} đơn`})
        </span>
        {alerts.paidUndeliveredCount !== null && alerts.paidUndeliveredCount > 0 && (
          <ActionBadge tone="info">Chờ giao</ActionBadge>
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
          ({alerts.reconcilingCount === null ? '—' : `${alerts.reconcilingCount} đơn`})
        </span>
        {alerts.reconcilingCount !== null && alerts.reconcilingCount > 0 && (
          <ActionBadge tone="warning">Cần xử lý</ActionBadge>
        )}
        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </Link>
    </section>
  );
}

export function DashboardRecentOrdersSection({
  recentOrders,
  ordersLoading,
  ordersError,
  onRetry,
  onSelectOrder,
}: {
  recentOrders: AdminOrder[];
  ordersLoading: boolean;
  ordersError: string | null;
  onRetry: () => void;
  onSelectOrder: (order: AdminOrder) => void;
}) {
  return (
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
            onRetry={onRetry}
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
          onSelectOrder={onSelectOrder}
          hideToolbar
          embedded
        />
      )}
    </section>
  );
}

export function DashboardSupplierWalletsSection({
  totalWalletCount,
  displayedWallets,
  hasMoreWallets,
  walletsLoading,
  walletAlertSummary,
}: {
  totalWalletCount: number;
  displayedWallets: SupplierWalletViewModel[];
  hasMoreWallets: boolean;
  walletsLoading: boolean;
  walletAlertSummary: string | null;
}) {
  return (
    <section
      aria-label="Ví nhà cung cấp"
      className="lg:col-span-4 rounded-none bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-none overflow-hidden flex flex-col justify-between"
    >
      <div>
        <div className="px-5 py-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-slate-800 gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Ví nhà cung cấp ({totalWalletCount})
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

        {!walletsLoading && walletAlertSummary && (
          <div
            role="status"
            className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 px-4 py-2 text-xs font-medium border-b border-rose-200/70 dark:border-rose-900/50 flex items-center gap-2"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{walletAlertSummary}</span>
          </div>
        )}

        {totalWalletCount === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            <p role="status">
              {walletsLoading ? 'Đang tải ví nhà cung cấp…' : 'Chưa có dữ liệu ví nhà cung cấp.'}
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

      {hasMoreWallets && (
        <div className="px-5 py-3 border-t border-[#E2E8F0] dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400 text-[11px]">
            Hiển thị 5 trong số {totalWalletCount} ví
          </span>
          <Link
            href="/admin/wallet"
            className="inline-flex items-center gap-1 font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 transition-colors text-xs"
          >
            <span>Xem tất cả ({totalWalletCount})</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </Link>
        </div>
      )}
    </section>
  );
}
