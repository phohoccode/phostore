'use client';

import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Filter,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Clock,
  ShieldAlert,
  ShoppingCart,
  CheckCircle2,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { OrdersTable } from '@/components/OrdersTable';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import { OrderResolutionsTable } from '@/components/OrderResolutionsTable';
import { OrderResolutionDrawer } from '@/components/OrderResolutionDrawer';
import { OrdersLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminOrder } from '@/types/dashboard-view';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { orderView } from '@/lib/order-view';

function OrdersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get('tab') === 'resolutions' ? 'resolutions' : 'orders';
  const searchParam = searchParams.get('search') || '';
  const statusParam = searchParams.get('status') || 'ALL';
  const resolutionStatusParam = searchParams.get('resolutionStatus') || 'ALL';
  const overdueParam = searchParams.get('overdue') === 'true';

  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

  // Tab switch
  const [activeTab, setActiveTab] = useState<'orders' | 'resolutions'>(tabParam);

  // --- TAB 1: ALL ORDERS ---
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 25;

  const [search, setSearch] = useState(searchParam);
  const debouncedSearch = useDebouncedValue(search);
  const [selectedStatus, setSelectedStatus] = useState<string>(statusParam);
  const [sortField, setSortField] = useState<'createdAt' | 'amountVnd'>('createdAt');
  const [sortAsc, setSortAsc] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const requestRef = useRef<AbortController | null>(null);

  // --- TAB 2: RESOLUTIONS ---
  const [resolutions, setResolutions] = useState<AdminOrderResolutionDto[]>([]);
  const [resolutionTotalCount, setResolutionTotalCount] = useState(0);
  const [resolutionPage, setResolutionPage] = useState(1);
  const [selectedResolutionStatus, setSelectedResolutionStatus] = useState<string>(resolutionStatusParam);
  const [isOverdueOnly, setIsOverdueOnly] = useState<boolean>(overdueParam);
  const [isResolutionLoading, setIsResolutionLoading] = useState(false);
  const [resolutionError, setResolutionError] = useState<string | null>(null);
  const [isResolutionRefreshing, setIsResolutionRefreshing] = useState(false);

  const [selectedResolutionId, setSelectedResolutionId] = useState<string | null>(null);
  const [resolutionDrawerOpen, setResolutionDrawerOpen] = useState(false);
  const resolutionRequestRef = useRef<AbortController | null>(null);

  // Sync active tab with URL search params
  useEffect(() => {
    setActiveTab(tabParam);
  }, [tabParam]);

  const handleTabChange = (tab: 'orders' | 'resolutions') => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'resolutions') {
      params.set('tab', 'resolutions');
    } else {
      params.delete('tab');
    }
    router.replace(`/orders?${params.toString()}`, { scroll: false });
  };

  // 1. Fetch Orders (Tab 1)
  const fetchOrders = useCallback(
    async (signal?: AbortSignal) => {
      requestRef.current?.abort();
      const controller = new AbortController();
      requestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;
      setIsLoading(true);
      setIsRefreshing(true);
      setError(null);
      try {
        const res = await dataProvider.getOrders(
          {
            page,
            limit,
            status: selectedStatus === 'ALL' ? undefined : selectedStatus,
            search: debouncedSearch.trim() || undefined,
            sort: sortField,
            direction: sortAsc ? 'asc' : 'desc',
          },
          { signal: requestSignal },
        );

        const mapped = res.items.map(orderView);
        if (requestSignal.aborted) return;

        setOrders(mapped);
        setTotalCount(res.total);
        setIsLoading(false);
      } catch (err: unknown) {
        if (requestSignal.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      } finally {
        if (requestRef.current === controller) setIsRefreshing(false);
      }
    },
    [
      dataProvider,
      page,
      limit,
      selectedStatus,
      debouncedSearch,
      sortField,
      sortAsc,
      handleAuthError,
    ],
  );

  // 2. Fetch Resolutions (Tab 2)
  const fetchResolutions = useCallback(
    async (signal?: AbortSignal) => {
      resolutionRequestRef.current?.abort();
      const controller = new AbortController();
      resolutionRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      setIsResolutionLoading(true);
      setIsResolutionRefreshing(true);
      setResolutionError(null);

      try {
        const res = await dataProvider.getOrderResolutions(
          {
            page: resolutionPage,
            limit,
            status: selectedResolutionStatus === 'ALL' ? undefined : selectedResolutionStatus,
            overdue: isOverdueOnly ? true : undefined,
          },
          { signal: requestSignal },
        );

        if (requestSignal.aborted) return;

        setResolutions(res.items);
        setResolutionTotalCount(res.total);
        setIsResolutionLoading(false);
      } catch (err: unknown) {
        if (requestSignal.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setResolutionError(message);
        setIsResolutionLoading(false);
      } finally {
        if (resolutionRequestRef.current === controller) setIsResolutionRefreshing(false);
      }
    },
    [dataProvider, resolutionPage, limit, selectedResolutionStatus, isOverdueOnly, handleAuthError],
  );

  // Trigger fetch for tab 1
  useEffect(() => {
    if (activeTab === 'orders') {
      const controller = new AbortController();
      fetchOrders(controller.signal);
      return () => controller.abort();
    }
  }, [fetchOrders, activeTab]);

  // Trigger fetch for tab 2
  useEffect(() => {
    if (activeTab === 'resolutions') {
      const controller = new AbortController();
      fetchResolutions(controller.signal);
      return () => controller.abort();
    }
  }, [fetchResolutions, activeTab]);

  // Initial load for resolution count to display badge on tab
  useEffect(() => {
    const controller = new AbortController();
    dataProvider
      .getOrderResolutions({ limit: 1 }, { signal: controller.signal })
      .then((res) => {
        setResolutionTotalCount(res.total);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [dataProvider]);

  const handleSelectOrder = async (order: AdminOrder) => {
    setSelectedOrder({ ...order, detailLoading: true });
    setDrawerOpen(true);
    try {
      const detail = await dataProvider.getOrder(order.id);
      setSelectedOrder((prev) => {
        if (!prev || prev.id !== order.id) return prev;
        return orderView(detail);
      });
    } catch (err: unknown) {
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

  const handleOpenResolutionFromOrder = (orderId: string) => {
    setSelectedResolutionId(orderId);
    setResolutionDrawerOpen(true);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const resolutionTotalPages = Math.max(1, Math.ceil(resolutionTotalCount / limit));

  const ordersAttentionCount = orders.filter(
    (o) =>
      o.status === 'RECONCILING' ||
      o.status === 'PURCHASE_FAILED' ||
      o.status === 'DELIVERY_FAILED' ||
      o.status === 'REFUND_PENDING',
  ).length;

  return (
    <AdminShell
      title="Đơn hàng"
      attentionCount={Math.max(ordersAttentionCount, resolutionTotalCount)}
      isLoading={activeTab === 'orders' ? isLoading : isResolutionLoading}
    >
      <div className="space-y-6">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleTabChange('orders')}
            className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'orders'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Tất cả đơn hàng</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('resolutions')}
            className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'resolutions'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Đơn cần xử lý & Hoàn tiền</span>
            {resolutionTotalCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  activeTab === 'resolutions'
                    ? 'bg-white text-brand-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {resolutionTotalCount}
              </span>
            )}
          </button>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: ALL ORDERS CONTENT                                                 */}
        {/* ========================================================================= */}
        {activeTab === 'orders' && (
          <div className="space-y-6 animate-fade-in">
            {/* Controls: Search, Filter, Refresh */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm mã đơn, tên sản phẩm..."
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:border-brand-500 transition-colors"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <Filter className="w-4 h-4 text-slate-400" />
                  <select
                    value={selectedStatus}
                    onChange={(e) => {
                      setSelectedStatus(e.target.value);
                      setPage(1);
                    }}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors"
                  >
                    <option value="ALL">Tất cả trạng thái</option>
                    <option value="PENDING_PAYMENT">Chờ thanh toán</option>
                    <option value="PAID">Đã thanh toán</option>
                    <option value="ATTENTION">Cần chú ý</option>
                    <option value="QUEUED">Đang xếp hàng</option>
                    <option value="PURCHASING">Đang mua hàng</option>
                    <option value="RECONCILING">Cần đối soát</option>
                    <option value="PURCHASE_FAILED">Mua thất bại</option>
                    <option value="DELIVERING">Đang giao tin nhắn</option>
                    <option value="DELIVERED">Đã giao thành công</option>
                    <option value="DELIVERY_FAILED">Giao tin thất bại</option>
                    <option value="DELIVERY_UNCERTAIN">Chưa xác nhận giao</option>
                    <option value="REFUND_PENDING">Chờ hoàn tiền</option>
                    <option value="REFUNDED">Đã hoàn tiền</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">
                  {isLoading ? (
                    <span className="inline-block w-14 h-3.5 bg-slate-200 animate-pulse rounded align-middle" />
                  ) : (
                    <>
                      Tổng: <strong className="text-slate-800">{totalCount}</strong> đơn
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => fetchOrders()}
                  disabled={isRefreshing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`}
                  />
                  <span>Làm mới</span>
                </button>
              </div>
            </div>

            {/* Content Loading / Error / Empty / Table */}
            {error && (
              <ErrorState
                title="Không thể tải danh sách đơn hàng"
                description={error}
                onRetry={() => fetchOrders()}
              />
            )}

            {!error && (
              <div className="space-y-4">
                <OrdersTable
                  orders={orders}
                  isLoading={isLoading}
                  onSelectOrder={handleSelectOrder}
                  searchValue={search}
                  onSearchChange={setSearch}
                  initialFilter={selectedStatus}
                  onStatusChange={(value) => {
                    setSelectedStatus(value);
                    setPage(1);
                  }}
                  sortField={sortField}
                  sortAsc={sortAsc}
                  onSortChange={(field, asc) => {
                    setSortField(field);
                    setSortAsc(asc);
                    setPage(1);
                  }}
                />

                {/* Pagination */}
                {!isLoading && totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 px-2 text-xs text-slate-500">
                    <span>
                      Trang {page} / {totalPages} (hiển thị tối đa {limit} đơn/trang)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Trang trước"
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page <= 1}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Trang sau"
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        disabled={page >= totalPages}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Order Detail Drawer */}
            {selectedOrder && (
              <OrderDetailDrawer
                order={selectedOrder}
                isOpen={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                onOpenResolution={handleOpenResolutionFromOrder}
                onOrderUpdated={async (id) => {
                  await fetchOrders();
                  try {
                    const refreshed = await dataProvider.getOrder(id);
                    setSelectedOrder(orderView(refreshed));
                  } catch {}
                }}
              />
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: ORDER RESOLUTIONS & REFUNDS CONTENT                                */}
        {/* ========================================================================= */}
        {activeTab === 'resolutions' && (
          <div className="space-y-6 animate-fade-in">
            {/* Resolutions Controls: Status, Overdue filter, Refresh */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="flex items-center gap-1.5">
                  <Filter className="w-4 h-4 text-slate-400" />
                  <select
                    value={selectedResolutionStatus}
                    onChange={(e) => {
                      setSelectedResolutionStatus(e.target.value);
                      setResolutionPage(1);
                    }}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors"
                  >
                    <option value="ALL">Tất cả trạng thái xử lý</option>
                    <option value="NEEDS_REVIEW">Cần xử lý (NEEDS_REVIEW)</option>
                    <option value="RECONCILING">Đang đối soát (RECONCILING)</option>
                    <option value="REFUND_REQUESTED">Yêu cầu hoàn tiền (REFUND_REQUESTED)</option>
                    <option value="REFUND_REVIEW">Đang xác minh hoàn (REFUND_REVIEW)</option>
                    <option value="REFUND_PENDING_CONFIRMATION">Đang chờ xác nhận (PENDING_CONFIRMATION)</option>
                    <option value="REFUNDED">Đã hoàn tiền (REFUNDED)</option>
                    <option value="RESOLVED_DELIVERED">Đã giao (RESOLVED_DELIVERED)</option>
                  </select>
                </div>

                {/* Overdue 24h Filter Toggle */}
                <label className="inline-flex items-center gap-2 cursor-pointer select-none bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-700 hover:bg-slate-100 transition-colors">
                  <input
                    type="checkbox"
                    checked={isOverdueOnly}
                    onChange={(e) => {
                      setIsOverdueOnly(e.target.checked);
                      setResolutionPage(1);
                    }}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span className="font-semibold text-rose-700">Chỉ đơn quá hạn 24h</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">
                  {isResolutionLoading ? (
                    <span className="inline-block w-14 h-3.5 bg-slate-200 animate-pulse rounded align-middle" />
                  ) : (
                    <>
                      Tổng: <strong className="text-slate-800">{resolutionTotalCount}</strong> đơn
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => fetchResolutions()}
                  disabled={isResolutionRefreshing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-slate-500 ${isResolutionRefreshing ? 'animate-spin' : ''}`}
                  />
                  <span>Làm mới</span>
                </button>
              </div>
            </div>

            {/* Resolutions Content Loading / Error / Empty / Table */}
            {resolutionError && (
              <ErrorState
                title="Không thể tải danh sách đơn cần xử lý"
                description={resolutionError}
                onRetry={() => fetchResolutions()}
              />
            )}

            {!resolutionError && (
              <div className="space-y-4">
                <OrderResolutionsTable
                  items={resolutions}
                  isLoading={isResolutionLoading}
                  onSelectResolution={(item) => {
                    setSelectedResolutionId(item.orderId);
                    setResolutionDrawerOpen(true);
                  }}
                />

                {/* Resolutions Pagination */}
                {!isResolutionLoading && resolutionTotalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 px-2 text-xs text-slate-500">
                    <span>
                      Trang {resolutionPage} / {resolutionTotalPages} (hiển thị tối đa {limit} đơn/trang)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Trang trước"
                        onClick={() => setResolutionPage((p) => Math.max(1, p - 1))}
                        disabled={resolutionPage <= 1}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Trang sau"
                        onClick={() => setResolutionPage((p) => Math.min(resolutionTotalPages, p + 1))}
                        disabled={resolutionPage >= resolutionTotalPages}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Resolution Drawer */}
            <OrderResolutionDrawer
              orderId={selectedResolutionId}
              isOpen={resolutionDrawerOpen}
              onClose={() => setResolutionDrawerOpen(false)}
              onResolutionUpdated={async () => {
                await fetchResolutions();
                await fetchOrders();
              }}
            />
          </div>
        )}
      </div>
    </AdminShell>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<OrdersLoadingSkeleton rows={8} />}>
      <OrdersContent />
    </Suspense>
  );
}
