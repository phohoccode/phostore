'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Search,
  Filter,
  Eye,
  Clock,
  ArrowUpDown,
  ShoppingBag,
  User,
  AlertCircle,
  X,
} from 'lucide-react';
import { AdminOrder, OrderStatus } from '@/types/dashboard-view';
import { ADMIN_ORDER_STATES } from '@sumistore/contracts';
import {
  formatCurrencyVnd,
  formatShortDateTimeVi,
  ORDER_STATUS_META,
  PAYMENT_STATE_META,
} from '@/lib/formatters';
import {
  FilterChip,
  OrderStatusBadge,
  PaidUndeliveredBadge,
  ChannelBadge,
  StatusBadge,
  type AdminChannel,
} from './StatusBadge';
import { getPaidUndeliveredReason } from '@/lib/order-view';
import { EmptyState } from './EmptyState';
import { OrdersTableSkeleton } from './LoadingSkeleton';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { TablePagination, TablePaginationProps } from './TablePagination';

export type ChannelFilterOption = 'ALL' | 'WEBSITE' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'UNKNOWN';

interface OrdersTableProps {
  orders: AdminOrder[];
  isLoading?: boolean;
  isFetching?: boolean;
  onSelectOrder: (order: AdminOrder) => void;
  hideToolbar?: boolean;
  initialFilter?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  onStatusChange?: (value: string) => void;
  channelFilter?: ChannelFilterOption;
  onChannelChange?: (channel: ChannelFilterOption) => void;
  dateField?: 'createdAt' | 'paidAt';
  onDateFieldChange?: (dateField: 'createdAt' | 'paidAt') => void;
  sortField?: 'createdAt' | 'amountVnd';
  sortAsc?: boolean;
  onSortChange?: (field: 'createdAt' | 'amountVnd', asc: boolean) => void;
  attentionCount?: number;
  pagination?: Omit<TablePaginationProps, 'variant'>;
  embedded?: boolean;
}

export function OrdersTable({
  orders,
  isLoading,
  isFetching = false,
  onSelectOrder,
  hideToolbar = false,
  initialFilter = 'ALL',
  searchValue,
  onSearchChange,
  onStatusChange,
  channelFilter = 'ALL',
  onChannelChange,
  dateField = 'createdAt',
  onDateFieldChange,
  sortField: externalSortField,
  sortAsc: externalSortAsc,
  onSortChange,
  attentionCount,
  pagination,
  embedded = false,
}: OrdersTableProps) {
  const [localSearch, setLocalSearch] = useState('');
  const search = searchValue ?? localSearch;
  const debouncedSearch = useDebouncedValue(search);
  const [localStatusFilter, setStatusFilter] = useState<string>(initialFilter);
  const statusFilter = onStatusChange ? initialFilter : localStatusFilter;
  const [localChannelFilter, setLocalChannelFilter] = useState<ChannelFilterOption>(channelFilter);
  const activeChannelFilter = onChannelChange ? channelFilter : localChannelFilter;
  const [sortField, setSortField] = useState<'createdAt' | 'amountVnd'>(
    externalSortField ?? 'createdAt',
  );
  const [sortAsc, setSortAsc] = useState(externalSortAsc ?? false);
  const activeSortField = externalSortField ?? sortField;
  const activeSortAsc = externalSortAsc ?? sortAsc;

  // Quick filter pills + full status options
  const pageAttentionFallback = orders.filter((o) => o.needsAttention === true).length;
  const attentionBadgeCount = attentionCount ?? pageAttentionFallback;

  const filterTabs = [
    { key: 'ALL', label: 'Tất cả' },
    {
      key: 'ATTENTION',
      label: 'Cần chú ý',
      badge: attentionBadgeCount,
    },
    { key: 'PENDING_PAYMENT', label: 'Chờ thanh toán' },
    { key: 'PAID', label: 'Đã thanh toán' },
    { key: 'PURCHASING', label: 'Đang mua' },
    { key: 'RECONCILING', label: 'Cần đối soát' },
    { key: 'DELIVERY_FAILED', label: 'Giao lỗi' },
    { key: 'DELIVERED', label: 'Đã giao' },
    { key: 'REFUNDED', label: 'Đã hoàn tiền' },
  ];

  const allStatusOptions: { value: string; label: string }[] = [
    { value: 'ALL', label: 'Tất cả trạng thái' },
    { value: 'ATTENTION', label: 'Cần chú ý (tổng hợp)' },
    ...ADMIN_ORDER_STATES.map((value) => ({
      value,
      label:
        ORDER_STATUS_META[value]?.label ??
        PAYMENT_STATE_META[value as keyof typeof PAYMENT_STATE_META]?.label ??
        'Chưa xác định',
    })),
  ];

  const filteredOrders = orders.filter((order) => {
    if (onStatusChange) return true;
    // Search match (only used when client-filtered, e.g. dashboard overview)
    const q = debouncedSearch.trim().toLowerCase();
    const matchSearch =
      !q ||
      order.id.toLowerCase().includes(q) ||
      order.publicCode.toLowerCase().includes(q) ||
      order.customerLabel.toLowerCase().includes(q) ||
      order.productTitle.toLowerCase().includes(q);

    if (!matchSearch) return false;

    // Channel filter match (for client-side filtering)
    if (!onChannelChange && activeChannelFilter !== 'ALL') {
      if (order.channel !== activeChannelFilter) return false;
    }

    // Tab filter match
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'ATTENTION') {
      return order.needsAttention === true;
    }
    if (statusFilter === 'PAID') {
      return order.paymentStatus === 'PAID' || order.status === 'PAID';
    }
    if (statusFilter === 'PENDING_PAYMENT')
      return order.paymentStatus === 'PENDING' || order.status === 'PENDING_PAYMENT';
    if (statusFilter in PAYMENT_STATE_META)
      return order.paymentStatus === statusFilter || order.status === statusFilter;
    return order.status === statusFilter;
  });

  // Sort
  const sortedOrders = onSortChange
    ? filteredOrders
    : [...filteredOrders].sort((a, b) => {
        if (activeSortField === 'amountVnd') {
          const amtA = a.amountVnd ?? 0;
          const amtB = b.amountVnd ?? 0;
          return activeSortAsc ? amtA - amtB : amtB - amtA;
        }
        // Default by date (respecting dateField if paidAt selected)
        const timeA =
          dateField === 'paidAt' && a.paidAt
            ? new Date(a.paidAt).getTime()
            : new Date(a.createdAt).getTime();
        const timeB =
          dateField === 'paidAt' && b.paidAt
            ? new Date(b.paidAt).getTime()
            : new Date(b.createdAt).getTime();
        return activeSortAsc ? timeA - timeB : timeB - timeA;
      });

  return (
    <div className="space-y-4">
      {/* Search and Filters Bar */}
      {!hideToolbar && (
        <div className="space-y-2.5">
          <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  const value = e.target.value;
                  if (onSearchChange) onSearchChange(value);
                  else setLocalSearch(value);
                }}
                placeholder="Tìm theo mã đơn, khách hàng, tên sản phẩm..."
                className="form-field w-full pl-9 pr-[calc(var(--control-height)+0.25rem)] bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 transition-colors shadow-none"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => {
                    if (onSearchChange) onSearchChange('');
                    else setLocalSearch('');
                  }}
                  className="control-inset absolute inset-y-0 right-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Controls: Date Field Toggle & Full Status Select Dropdown */}
            <div className="flex items-center gap-2 justify-between flex-wrap">
              {onDateFieldChange && (
                <div
                  role="radiogroup"
                  aria-label="Trường ngày lọc"
                  className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-none text-xs shrink-0"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={dateField === 'createdAt'}
                    onClick={() => onDateFieldChange('createdAt')}
                    className={`control-compact px-2.5 text-xs transition-colors justify-center ${
                      dateField === 'createdAt'
                        ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title="Lọc thời gian theo thời điểm tạo đơn"
                  >
                    Ngày tạo
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={dateField === 'paidAt'}
                    onClick={() => onDateFieldChange('paidAt')}
                    className={`control-compact px-2.5 text-xs transition-colors justify-center ${
                      dateField === 'paidAt'
                        ? 'bg-white dark:bg-slate-700 text-brand-700 dark:text-brand-300 font-semibold'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title="Lọc thời gian theo lúc khách thanh toán thành công"
                  >
                    Ngày thanh toán
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                <select
                  aria-label="Lọc trạng thái đơn hàng"
                  value={statusFilter}
                  onChange={(e) => {
                    const value = e.target.value;
                    setStatusFilter(value);
                    onStatusChange?.(value);
                  }}
                  className="form-field px-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 shadow-none"
                >
                  {allStatusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Lọc theo kênh bán"
                  value={activeChannelFilter}
                  onChange={(e) => {
                    const value = e.target.value as ChannelFilterOption;
                    setLocalChannelFilter(value);
                    onChannelChange?.(value);
                  }}
                  className="form-field px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 shadow-none cursor-pointer"
                >
                  <option value="ALL">Tất cả kênh</option>
                  <option value="WEBSITE">Website PhoStore</option>
                  <option value="TELEGRAM_QR">Telegram Bot</option>
                  <option value="TELEGRAM_STARS">Telegram Stars</option>
                  <option value="UNKNOWN">Chưa xác định</option>
                </select>
              </div>
            </div>
          </div>

          {/* Quick Status Tab Pills */}
          <div
            role="group"
            aria-label="Lọc nhanh trạng thái đơn hàng"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
          >
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0 mr-1 hidden sm:inline">
              Trạng thái:
            </span>
            {filterTabs.map((tab) => (
              <FilterChip
                key={tab.key}
                size="sm"
                label={tab.label}
                count={tab.badge !== undefined && tab.badge > 0 ? tab.badge : undefined}
                countTone="warning"
                selected={statusFilter === tab.key}
                onClick={() => {
                  setStatusFilter(tab.key);
                  onStatusChange?.(tab.key);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Main Content: Desktop Table & Mobile Cards */}
      {isLoading && sortedOrders.length === 0 ? (
        <OrdersTableSkeleton rows={8} />
      ) : !isLoading && sortedOrders.length === 0 ? (
        <EmptyState
          title={
            !debouncedSearch && (statusFilter === 'ATTENTION' || statusFilter === 'RECONCILING')
              ? 'Chưa có đơn cần xử lý.'
              : 'Không tìm thấy đơn hàng'
          }
          description={
            debouncedSearch || statusFilter !== 'ALL' || activeChannelFilter !== 'ALL'
              ? 'Thử đổi từ khóa hoặc xóa bộ lọc.'
              : undefined
          }
          actionText={
            debouncedSearch || statusFilter !== 'ALL' || activeChannelFilter !== 'ALL'
              ? 'Xoá bộ lọc'
              : undefined
          }
          onAction={() => {
            if (onSearchChange) onSearchChange('');
            else setLocalSearch('');
            setStatusFilter('ALL');
            onStatusChange?.('ALL');
            setLocalChannelFilter('ALL');
            onChannelChange?.('ALL');
            onDateFieldChange?.('createdAt');
          }}
        />
      ) : (
        <div
          className={`space-y-4 transition-opacity duration-200 ${isFetching ? 'opacity-60 pointer-events-none' : 'opacity-100'}`}
        >
          {/* Desktop Table View */}
          <div
            className={
              embedded
                ? 'hidden md:block overflow-hidden'
                : 'hidden md:block rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none overflow-hidden'
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px] whitespace-nowrap">
                  <tr>
                    <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                      Mã đơn
                    </th>
                    <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                      Kênh
                    </th>
                    <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                      Khách hàng
                    </th>
                    <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                      Sản phẩm
                    </th>
                    <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">
                      SL
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        activeSortField === 'amountVnd'
                          ? activeSortAsc
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                      className="py-2.5 px-3.5 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                    >
                      <button
                        type="button"
                        className="control-text flex items-center gap-1 uppercase"
                        onClick={() => {
                          const nextAsc = activeSortField === 'amountVnd' ? !activeSortAsc : false;
                          setSortField('amountVnd');
                          setSortAsc(nextAsc);
                          onSortChange?.('amountVnd', nextAsc);
                        }}
                      >
                        <span>Số tiền</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                      Trạng thái
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        activeSortField === 'createdAt'
                          ? activeSortAsc
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                      className="py-2.5 px-3.5 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                    >
                      <button
                        type="button"
                        className="control-text flex items-center gap-1 uppercase"
                        onClick={() => {
                          const nextAsc = activeSortField === 'createdAt' ? !activeSortAsc : false;
                          setSortField('createdAt');
                          setSortAsc(nextAsc);
                          onSortChange?.('createdAt', nextAsc);
                        }}
                      >
                        <span>{dateField === 'paidAt' ? 'Thanh toán' : 'Thời gian'}</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      Chi tiết
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sortedOrders.map((order) => {
                    return (
                      <tr
                        key={order.id}
                        onClick={() => onSelectOrder(order)}
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                          order.status === 'RECONCILING' ? 'bg-amber-50/30 dark:bg-amber-950/20' : ''
                        }`}
                      >
                        {/* Order Code */}
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <div className="font-mono font-semibold text-brand-700 dark:text-brand-400">
                            {order.publicCode}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center gap-1.5 mt-0.5">
                            {order.paymentMode === 'TEST' && (
                              <span className="text-amber-700 dark:text-amber-400 font-medium">Kiểm thử •</span>
                            )}
                            <Link
                              href={`/admin/fulfillment?order=${order.publicCode}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:underline font-medium"
                              title="Mở tiến trình vận hành mua & giao"
                            >
                              Vận hành
                            </Link>
                          </div>
                        </td>

                        {/* Channel Badge */}
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <ChannelBadge channel={order.channel} short />
                        </td>

                        {/* Customer */}
                        <td className="py-2.5 px-3.5 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {order.customerLabel}
                        </td>

                        {/* Product */}
                        <td
                          className="py-2.5 px-3.5 text-slate-700 dark:text-slate-300 max-w-xs truncate"
                          title={order.productTitle}
                        >
                          {order.productTitle}
                        </td>

                        {/* Quantity */}
                        <td className="py-2.5 px-3.5 text-center font-medium text-slate-600 dark:text-slate-400 tabular-nums">
                          {order.quantity}
                        </td>

                        {/* Amount */}
                        <td className="py-2.5 px-3.5 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
                          {formatCurrencyVnd(order.amountVnd, 'Chưa xác định')}
                        </td>

                        {/* Status Badge */}
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          {getPaidUndeliveredReason(order) ? (
                            <PaidUndeliveredBadge order={order} />
                          ) : (
                            <OrderStatusBadge status={order.status} />
                          )}
                        </td>

                        {/* Time (createdAt or paidAt) */}
                        <td className="py-2.5 px-3.5 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {dateField === 'paidAt' ? (
                            order.paidAt ? (
                              <div>
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                  {formatShortDateTimeVi(order.paidAt)}
                                </span>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                  Tạo: {formatShortDateTimeVi(order.createdAt)}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <span className="text-slate-400 dark:text-slate-500 italic">Chưa có xác nhận</span>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                  Tạo: {formatShortDateTimeVi(order.createdAt)}
                                </div>
                              </div>
                            )
                          ) : (
                            <div>
                              <span>{formatShortDateTimeVi(order.createdAt)}</span>
                              {order.paidAt && (
                                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                                  Trả: {formatShortDateTimeVi(order.paidAt)}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Action link */}
                        <td className="py-2.5 px-3.5 text-right">
                          <button
                            type="button"
                            aria-label={`Xem chi tiết đơn ${order.publicCode}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectOrder(order);
                            }}
                            className="control-icon-compact text-slate-400 dark:text-slate-500 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors justify-center"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination && <TablePagination {...pagination} variant="attached" />}
          </div>

          {/* Mobile Card List View */}
          <div className={embedded ? 'md:hidden divide-y divide-[#E2E8F0] dark:divide-slate-800' : 'md:hidden space-y-3'}>
            {sortedOrders.map((order) => (
              <div
                key={order.id}
                onClick={() => onSelectOrder(order)}
                className={
                  embedded
                    ? `p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 space-y-3 cursor-pointer transition-colors ${
                        order.status === 'RECONCILING'
                          ? 'bg-amber-50/20 dark:bg-amber-950/20'
                          : ''
                      }`
                    : `p-4 rounded-none border bg-white/70 dark:bg-slate-900/70 shadow-none space-y-3 tap-feedback cursor-pointer transition-transform ${
                        order.status === 'RECONCILING'
                          ? 'border-amber-300 dark:border-amber-800 bg-amber-50/20 dark:bg-amber-950/20'
                          : 'border-slate-200/70 dark:border-slate-800'
                      }`
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-xs font-bold text-brand-700 dark:text-brand-400">
                      {order.publicCode}
                    </span>
                    <ChannelBadge channel={order.channel} short />
                    {order.paymentMode === 'TEST' && (
                      <StatusBadge tone="warning" className="shrink-0">Kiểm thử</StatusBadge>
                    )}
                  </div>
                  {getPaidUndeliveredReason(order) ? (
                    <PaidUndeliveredBadge order={order} />
                  ) : (
                    <OrderStatusBadge status={order.status} />
                  )}
                </div>

                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                    {order.productTitle}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Khách: <span className="font-medium text-slate-700 dark:text-slate-300">{order.customerLabel}</span>{' '}
                    • SL: {order.quantity}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                      {formatCurrencyVnd(order.amountVnd, 'Chưa xác định')}
                    </span>
                    <Link
                      href={`/admin/fulfillment?order=${order.publicCode}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:underline"
                    >
                      Vận hành →
                    </Link>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] flex items-center gap-1 justify-end">
                      <Clock className="w-3 h-3" />
                      {dateField === 'paidAt'
                        ? order.paidAt
                          ? formatShortDateTimeVi(order.paidAt)
                          : 'Chưa có xác nhận'
                        : formatShortDateTimeVi(order.createdAt)}
                    </span>
                    {dateField === 'paidAt' && (
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 block">
                        Tạo: {formatShortDateTimeVi(order.createdAt)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {pagination && <TablePagination {...pagination} variant="standalone" />}
          </div>
        </div>
      )}
    </div>
  );
}
