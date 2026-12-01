'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Package,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { FulfillmentHealth, FulfillmentMetrics } from '@sumistore/contracts';
import type { FulfillmentUiRow } from '@/types/dashboard-view';
import { KpiCard } from '@/components/KpiCard';
import { DeliveryStatusBadge, PurchaseStatusBadge } from '@/components/StatusBadge';
import { TablePagination } from '@/components/TablePagination';
import { formatShortDateTimeVi } from '@/lib/formatters';
import type { FulfillmentChannel } from '@/lib/use-fulfillment-data';

export function FulfillmentDeepLinkBanner({
  notice,
  onDismiss,
}: {
  notice: string;
  onDismiss: () => void;
}) {
  return (
    <div className="p-3 rounded-none bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
      <span>{notice}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="control-text font-semibold text-amber-800 hover:underline shrink-0 dark:text-amber-400 justify-center"
      >
        Xem tất cả
      </button>
    </div>
  );
}

export function FulfillmentKpiGrid({
  metrics,
  health,
}: {
  metrics: FulfillmentMetrics | null;
  health: FulfillmentHealth | null;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard
        title="Đã mua thành công"
        value={metrics ? String(metrics.purchasedCount) : '—'}
        subtext={
          health
            ? `Chờ mua: ${health.purchaseQueued} · Đối soát mua: ${health.purchaseReconciling}`
            : 'Đã mua từ đối tác'
        }
        icon={Package}
        variant="default"
      />
      <KpiCard
        title="Đã giao sản phẩm"
        value={metrics ? String(metrics.deliveredCount) : '—'}
        subtext={
          health
            ? `Chờ giao: ${health.deliveryQueued} · Đã trả chưa giao: ${health.paidUndeliveredCount ?? 0}`
            : 'Đã gửi cho khách'
        }
        icon={CheckCircle2}
        variant="success"
      />
      <KpiCard
        title="Cần can thiệp"
        value={metrics ? String(metrics.reviewCount) : '—'}
        subtext={
          metrics && health
            ? `Giao lỗi / chưa rõ: ${metrics.deliveryFailureCount} · Đơn dừng xử lý: ${health.deadLetterCount ?? 0}`
            : 'Cần kiểm tra'
        }
        icon={AlertTriangle}
        variant={metrics && metrics.reviewCount > 0 ? 'warning' : 'default'}
      />
      <KpiCard
        title="Tự động mua & giao hàng"
        value={
          health
            ? health.livePurchaseEnabled
              ? 'Đang hoạt động'
              : health.mode === 'TEST'
                ? 'Kiểm thử'
                : 'Chưa bật mua'
            : '—'
        }
        subtext={
          health
            ? `Chưa rõ kết quả giao: ${health.deliveryUncertain} · Đơn chờ lâu nhất: ${health.oldestPendingSeconds ?? 0} giây`
            : '—'
        }
        icon={Clock}
        variant={health && health.deliveryUncertain > 0 ? 'warning' : 'default'}
      />
    </div>
  );
}

export function FulfillmentToolbar({
  activeTab,
  statusFilter,
  channelFilter,
  searchQuery,
  totalCount,
  reviewCount,
  onTabChange,
  onSearchChange,
  onStatusChange,
  onChannelChange,
}: {
  activeTab: 'all' | 'reconciliation';
  statusFilter: string;
  channelFilter: FulfillmentChannel;
  searchQuery: string;
  totalCount: number;
  reviewCount: number | undefined;
  onTabChange: (tab: 'all' | 'reconciliation') => void;
  onSearchChange: (val: string) => void;
  onStatusChange: (status: string) => void;
  onChannelChange: (channel: FulfillmentChannel) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-none dark:bg-slate-800">
          <button
            type="button"
            onClick={() => onTabChange('all')}
            className={`control-compact px-3 text-xs font-semibold transition-all justify-center ${
              activeTab === 'all'
                ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Tất cả đơn
          </button>
          <button
            type="button"
            onClick={() => onTabChange('reconciliation')}
            className={`control-compact px-3 text-xs font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'reconciliation'
                ? 'bg-white text-amber-800 dark:bg-slate-900 dark:text-amber-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Cần xử lý & Đối soát</span>
            {reviewCount !== undefined && reviewCount > 0 && (
              <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-none text-[10px] font-bold leading-none bg-amber-100 text-amber-800 tabular-nums dark:bg-amber-900/60 dark:text-amber-300">
                {reviewCount}
              </span>
            )}
          </button>
        </div>

        <span className="text-xs text-slate-500 font-medium dark:text-slate-400">
          Tổng: <strong className="text-slate-800 tabular-nums dark:text-slate-200">{totalCount}</strong>{' '}
          bản ghi
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative min-w-[240px] max-w-sm flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm mã đơn, tên sản phẩm..."
            aria-label="Tìm đơn vận hành"
            className="form-field w-full pl-9 pr-3 bg-slate-50 border border-slate-200 text-xs text-slate-900 transition-colors dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={activeTab === 'reconciliation' ? 'ALL' : statusFilter}
            disabled={activeTab === 'reconciliation'}
            aria-label="Lọc trạng thái vận hành"
            onChange={(e) => onStatusChange(e.target.value)}
            className="form-field bg-slate-50 border border-slate-200 px-3 text-xs text-slate-700 font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
          >
            <option value="ALL">
              {activeTab === 'reconciliation' ? 'Tất cả đơn cần can thiệp' : 'Tất cả trạng thái'}
            </option>
            <option value="NOT_STARTED">Chưa bắt đầu mua</option>
            <option value="QUEUED">Chờ mua</option>
            <option value="PURCHASING">Đang mua đối tác</option>
            <option value="RECONCILING">Cần đối soát mua</option>
            <option value="PURCHASE_FAILED">Mua thất bại</option>
            <option value="READY_TO_DELIVER">Đã mua · Chờ giao</option>
            <option value="DELIVERING">Đang giao hàng</option>
            <option value="DELIVERED">Đã giao khách</option>
            <option value="DELIVERY_FAILED">Giao thất bại</option>
            <option value="DELIVERY_UNCERTAIN">Chưa rõ kết quả giao</option>
          </select>
          <select
            value={channelFilter}
            aria-label="Lọc kênh bán hàng"
            onChange={(e) => onChannelChange(e.target.value as FulfillmentChannel)}
            className="form-field bg-slate-50 border border-slate-200 px-3 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Tất cả kênh</option>
            <option value="TELEGRAM_QR">Telegram Bot</option>
            <option value="TELEGRAM_STARS">Telegram Stars</option>
            <option value="WEBSITE">Website</option>
            <option value="UNKNOWN">Kênh chưa xác định</option>
          </select>
        </div>
      </div>
    </div>
  );
}

export function FulfillmentTable({
  rows,
  isFetching,
  currentPage,
  totalPages,
  totalCount,
  onSelectRow,
  onPageChange,
}: {
  rows: FulfillmentUiRow[];
  isFetching: boolean;
  currentPage: number;
  totalPages: number;
  totalCount: number;
  onSelectRow: (row: FulfillmentUiRow) => void;
  onPageChange: (page: number) => void;
}) {
  return (
    <div
      className={`rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none overflow-hidden transition-opacity duration-200 ${
        isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/50 border-b border-slate-200/70 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap dark:bg-slate-800/40 dark:border-slate-800 dark:text-slate-400">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Mã đơn
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Sản phẩm
              </th>
              <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">
                SL
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Mua từ nguồn
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Giao hàng
              </th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                Thời gian
              </th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">
                Chi tiết
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-300">
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => onSelectRow(r)}
                className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                  r.needsAttention ? 'bg-amber-50/20 dark:bg-amber-950/20' : ''
                }`}
              >
                <td className="py-2.5 px-3.5 font-mono font-semibold text-brand-700 dark:text-brand-400 whitespace-nowrap">
                  {r.publicCode}
                </td>
                <td
                  className="py-2.5 px-3.5 font-medium text-slate-800 dark:text-slate-200 max-w-[200px] truncate"
                  title={r.productTitle}
                >
                  {r.productTitle}
                </td>
                <td className="py-2.5 px-3.5 text-center font-bold text-slate-900 dark:text-white tabular-nums">
                  {r.quantity}
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <PurchaseStatusBadge status={r.purchaseState} />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <DeliveryStatusBadge
                    status={r.deliveryState}
                    channel={r.deliveryChannel}
                    readyToDownload={r.readyToDownload}
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 font-medium">
                    <span>Kênh:</span>
                    <span
                      className={
                        r.deliveryChannel === 'WEBSITE'
                          ? 'text-brand-700 font-semibold dark:text-brand-400'
                          : r.deliveryChannel === 'TELEGRAM'
                            ? 'text-sky-700 font-semibold dark:text-sky-400'
                            : 'text-slate-400 italic'
                      }
                    >
                      {r.deliveryChannel === 'WEBSITE'
                        ? 'Website'
                        : r.deliveryChannel === 'TELEGRAM'
                          ? 'Telegram'
                          : 'Chưa rõ kênh'}
                    </span>
                  </p>
                </td>
                <td className="py-2.5 px-3.5 text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  {formatShortDateTimeVi(r.updatedAt)}
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectRow(r);
                    }}
                    className="control-text text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 font-semibold text-xs inline-flex items-center gap-0.5"
                  >
                    Chi tiết
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TablePagination
        page={currentPage}
        totalPages={totalPages}
        totalCount={totalCount}
        itemLabel="đơn"
        onPageChange={onPageChange}
      />
    </div>
  );
}
