'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Filter, Search, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { OrdersTable } from '@/components/OrdersTable';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import { OrdersLoadingSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminOrder } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { orderView } from '@/lib/order-view';

function OrdersContent() {
  const searchParams = useSearchParams();
  const searchParam = searchParams.get('search') || '';
  const statusParam = searchParams.get('status') || 'ALL';

  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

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

  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const hasLoadedOrdersRef = React.useRef(false);
  const previousSearchRef = React.useRef(debouncedSearch);
  const requestRef = React.useRef<AbortController | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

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
        hasLoadedOrdersRef.current = true;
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

  useEffect(() => {
    if (previousSearchRef.current !== debouncedSearch) {
      previousSearchRef.current = debouncedSearch;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const controller = new AbortController();
    fetchOrders(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchOrders, debouncedSearch, page]);

  useEffect(() => {
    setSearch(searchParam);
    setSelectedStatus(statusParam);
    setPage(1);
  }, [searchParam, statusParam]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const handleSelectOrder = async (order: AdminOrder) => {
    setSelectedOrder({ ...order, detailLoading: true });
    setDrawerOpen(true);

    // Fetch full order detail from server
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

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));

  return (
    <AdminShell
      title="Đơn hàng"
      attentionCount={
        orders.filter(
          (o) =>
            o.status === 'RECONCILING' ||
            o.status === 'PURCHASE_FAILED' ||
            o.status === 'DELIVERY_FAILED',
        ).length
      }
      isLoading={isLoading}
    >
      <div className="space-y-6">
        {/* Controls: Search, Filter, Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                }}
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

        {/* Detail Drawer */}
        {selectedOrder && (
          <OrderDetailDrawer
            order={selectedOrder}
            isOpen={drawerOpen}
            onClose={() => setDrawerOpen(false)}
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
