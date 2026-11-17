'use client';

import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { RefreshCw, ShieldAlert, ShoppingCart, AlertTriangle } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { OrdersTable } from '@/components/OrdersTable';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import { OrderResolutionsTable } from '@/components/OrderResolutionsTable';
import { OrderResolutionDrawer } from '@/components/OrderResolutionDrawer';
import { OrdersLoadingSkeleton, PageHeaderSkeleton } from '@/components/LoadingSkeleton';
import { Checkbox } from '@/components/Checkbox';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminOrder } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useListQuery, useListUrlSync } from '@/lib/use-list-query';
import { useDetailRequest } from '@/lib/use-detail-request';
import { orderView } from '@/lib/order-view';
import { useOrderResolutionsData } from '@/lib/use-order-resolutions-data';
import { useOrdersData } from '@/lib/use-orders-data';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parsePositiveInt(raw: string | null, fallback = 1): number {
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

const VALID_CHANNELS = ['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN'] as const;
type ChannelFilterType = 'ALL' | (typeof VALID_CHANNELS)[number];

function OrdersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get('tab') === 'resolutions' ? 'resolutions' : 'orders';
  const searchParam = searchParams.get('search') || '';
  const statusParam = searchParams.get('status') || 'ALL';
  const channelParamRaw = searchParams.get('channel') || 'ALL';
  const channelParam: ChannelFilterType =
    VALID_CHANNELS.find((channel) => channel === channelParamRaw) ?? 'ALL';
  const dateFieldParam: 'createdAt' | 'paidAt' =
    searchParams.get('dateField') === 'paidAt' ? 'paidAt' : 'createdAt';
  const sortParam = searchParams.get('sort') === 'amountVnd' ? 'amountVnd' : 'createdAt';
  const dirParam = searchParams.get('dir') === 'asc' ? 'asc' : 'desc';
  const pageParam = parsePositiveInt(searchParams.get('page'), 1);
  const resolutionStatusParam = searchParams.get('resolutionStatus') || 'ALL';
  const overdueParam = searchParams.get('overdue') === 'true';
  const resolutionPageParam = parsePositiveInt(searchParams.get('resolutionPage'), 1);
  const orderParam = searchParams.get('order')?.trim() || '';
  const orderIdParam = searchParams.get('orderId')?.trim() || '';

  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const {
    attentionCount: badgeAttentionCount,
    hasLoaded: badgesLoaded,
    refreshBadges,
    updateBadges,
  } = useAdminBadges();

  // Tab switch
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  // --- TAB 1: ALL ORDERS ---
  const limit = 25;

  const { search, setSearch, debouncedSearch, page, setPage, filters, setFilter, restore } =
    useListQuery<{
      activeTab: 'orders' | 'resolutions';
      selectedStatus: string;
      selectedChannel: ChannelFilterType;
      dateField: 'createdAt' | 'paidAt';
      sortField: 'createdAt' | 'amountVnd';
      sortAsc: boolean;
      selectedResolutionStatus: string;
      isOverdueOnly: boolean;
      resolutionPage: number;
    }>(searchParam, pageParam, {
      activeTab: tabParam,
      selectedStatus: statusParam,
      selectedChannel: channelParam,
      dateField: dateFieldParam,
      sortField: sortParam,
      sortAsc: dirParam === 'asc',
      selectedResolutionStatus: resolutionStatusParam,
      isOverdueOnly: overdueParam,
      resolutionPage: resolutionPageParam,
    });
  const {
    activeTab,
    selectedStatus,
    selectedChannel,
    dateField,
    sortField,
    sortAsc,
    selectedResolutionStatus,
    isOverdueOnly,
    resolutionPage,
  } = filters;

  const {
    orders,
    totalCount,
    isLoading,
    isRefreshing,
    error,
    fetchOrders,
    invalidateCache: invalidateOrdersCache,
  } = useOrdersData({
    dataProvider,
    handleAuthError,
    updateBadges,
    page,
    limit,
    status: selectedStatus,
    channel: selectedChannel,
    dateField,
    search: debouncedSearch,
    sort: sortField,
    direction: sortAsc ? 'asc' : 'desc',
    enabled: activeTab === 'orders',
  });

  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const detailRequests = useDetailRequest();
  const handledDeepLinkRef = useRef<string>('');

  const {
    resolutions,
    resolutionTotalCount,
    isResolutionLoading,
    resolutionError,
    isResolutionRefreshing,
    fetchResolutions,
    invalidateCache: invalidateResolutionsCache,
    refreshGlobalCounts,
  } = useOrderResolutionsData({
    dataProvider,
    activeTab,
    resolutionPage,
    limit,
    selectedResolutionStatus,
    isOverdueOnly,
    selectedChannel,
    handleAuthError,
  });

  const [selectedResolutionId, setSelectedResolutionId] = useState<string | null>(null);
  const [resolutionDrawerOpen, setResolutionDrawerOpen] = useState(false);

  const next = new URLSearchParams();
  if (activeTab === 'resolutions') next.set('tab', 'resolutions');
  if (debouncedSearch.trim()) next.set('search', debouncedSearch.trim());
  if (selectedStatus !== 'ALL') next.set('status', selectedStatus);
  if (selectedChannel !== 'ALL') next.set('channel', selectedChannel);
  if (dateField !== 'createdAt') next.set('dateField', dateField);
  if (sortField !== 'createdAt') next.set('sort', sortField);
  if (sortAsc) next.set('dir', 'asc');
  if (page > 1) next.set('page', String(page));
  if (selectedResolutionStatus !== 'ALL') next.set('resolutionStatus', selectedResolutionStatus);
  if (isOverdueOnly) next.set('overdue', 'true');
  if (resolutionPage > 1) next.set('resolutionPage', String(resolutionPage));
  if (orderParam) next.set('order', orderParam);
  if (orderIdParam) next.set('orderId', orderIdParam);

  useListUrlSync({
    pathname: '/admin/orders',
    currentQuery: searchParams.toString(),
    nextQuery: next.toString(),
    restore: () =>
      restore(searchParam, pageParam, {
        activeTab: tabParam,
        selectedStatus: statusParam,
        selectedChannel: channelParam,
        dateField: dateFieldParam,
        sortField: sortParam,
        sortAsc: dirParam === 'asc',
        selectedResolutionStatus: resolutionStatusParam,
        isOverdueOnly: overdueParam,
        resolutionPage: resolutionPageParam,
      }),
    replace: router.replace,
  });

  const handleTabChange = (tab: 'orders' | 'resolutions') => setFilter('activeTab', tab);

  const fetchOrderDetailById = useCallback(
    async (id: string, fallbackOrder?: AdminOrder, signal?: AbortSignal) => {
      const request = detailRequests.begin(signal);

      setSelectedOrder(
        fallbackOrder
          ? { ...fallbackOrder, detailLoading: true, detailError: undefined }
          : {
              id,
              publicCode: orderParam || id.slice(0, 8),
              customerLabel: '—',
              productTitle: 'Đang tải thông tin...',
              quantity: 1,
              amountVnd: null,
              status: 'UNKNOWN',
              createdAt: new Date().toISOString(),
              detailLoading: true,
            },
      );
      setDrawerOpen(true);

      try {
        const detail = await dataProvider.getOrder(id, { signal: request.signal });
        if (!request.isCurrent()) return;
        setSelectedOrder(orderView(detail));
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!request.isCurrent()) return;
        if (handleAuthError(err)) return;
        setSelectedOrder((current) =>
          current?.id === id
            ? {
                ...current,
                detailLoading: false,
                detailError: friendlyError(err),
              }
            : current,
        );
      } finally {
        request.finish();
      }
    },
    [dataProvider, handleAuthError, orderParam, detailRequests],
  );

  const latestOrderDetail = useRef({ drawerOpen, selectedOrder, fetchOrderDetailById });
  latestOrderDetail.current = { drawerOpen, selectedOrder, fetchOrderDetailById };
  const latestListRefresh = useRef({
    activeTab,
    fetchOrders,
    fetchResolutions,
    refreshGlobalCounts,
  });
  latestListRefresh.current = {
    activeTab,
    fetchOrders,
    fetchResolutions,
    refreshGlobalCounts,
  };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const refreshVisibleOrderDetail = (id: string) => {
    const current = latestOrderDetail.current;
    if (!mounted.current || !current.drawerOpen || current.selectedOrder?.id !== id) return;
    return current.fetchOrderDetailById(id, current.selectedOrder);
  };

  const handleSelectOrder = (order: AdminOrder) => {
    setDeepLinkNotice(null);
    void fetchOrderDetailById(order.id, order);
  };

  const clearOrderDeepLinkParams = useCallback(() => {
    if (!searchParams.get('order') && !searchParams.get('orderId')) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete('order');
    next.delete('orderId');
    const nextStr = next.toString();
    router.replace(nextStr ? `/admin/orders?${nextStr}` : '/admin/orders', { scroll: false });
  }, [router, searchParams]);

  // Auto-open OrderDetailDrawer or OrderResolutionDrawer when navigated via deep link (?order= / ?orderId=)
  useEffect(() => {
    if (!orderParam && !orderIdParam) {
      handledDeepLinkRef.current = '';
      setDeepLinkNotice(null);
      return;
    }

    const deepKey = `${tabParam}|${orderIdParam}|${orderParam}`;
    if (handledDeepLinkRef.current === deepKey) return;
    handledDeepLinkRef.current = deepKey;

    if (tabParam === 'resolutions' && orderIdParam && UUID_REGEX.test(orderIdParam)) {
      setSelectedResolutionId(orderIdParam);
      setResolutionDrawerOpen(true);
      setDeepLinkNotice(null);
      return;
    }

    const controller = new AbortController();
    (async () => {
      setDeepLinkNotice(null);
      try {
        const uuidLookupKey = [orderParam, orderIdParam].find((value) => UUID_REGEX.test(value));
        const lookupKey = uuidLookupKey || orderParam || orderIdParam;
        if (uuidLookupKey) {
          await fetchOrderDetailById(uuidLookupKey, undefined, controller.signal);
          return;
        }
        const found = await dataProvider.getOrders(
          { publicCode: lookupKey, limit: 2 },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const exactMatch =
          found.items.length === 1
            ? found.items.find(
                (o) => o.id === lookupKey || o.publicCode.toLowerCase() === lookupKey.toLowerCase(),
              )
            : undefined;

        if (!exactMatch) {
          setDeepLinkNotice(
            `Không tìm thấy đơn hàng "${lookupKey}" trong hệ thống (có thể đã bị xóa hoặc liên kết không hợp lệ).`,
          );
          return;
        }
        await fetchOrderDetailById(exactMatch.id, orderView(exactMatch), controller.signal);
      } catch (err: unknown) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError'))
          return;
        if (handleAuthError(err)) return;
        setDeepLinkNotice(
          `Không thể mở chi tiết đơn từ liên kết "${orderParam || orderIdParam}": ${friendlyError(err)}`,
        );
      }
    })();

    return () => {
      controller.abort();
      // A canceled lookup must be retryable when Strict Mode replays this effect.
      if (handledDeepLinkRef.current === deepKey) handledDeepLinkRef.current = '';
    };
  }, [tabParam, orderParam, orderIdParam, dataProvider, fetchOrderDetailById, handleAuthError]);

  const handleOpenResolutionFromOrder = (orderId: string) => {
    setSelectedResolutionId(orderId);
    setResolutionDrawerOpen(true);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const resolutionTotalPages = Math.max(1, Math.ceil(resolutionTotalCount / limit));

  return (
    <AdminShell
      title="Đơn hàng"
      isLoading={activeTab === 'orders' ? isLoading : isResolutionLoading}
    >
      <div className="space-y-5">
        {/* Page Header */}
        <PageHeader
          title="Quản lý Đơn hàng"
          subtitle="Theo dõi đơn hàng và giải quyết các trường hợp bất thường / đối soát / hoàn tiền"
          actions={
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'orders') void fetchOrders(undefined, { forceRefresh: true });
                else void fetchResolutions(undefined, { forceRefresh: true });
                void refreshBadges({ force: true });
              }}
              disabled={activeTab === 'orders' ? isRefreshing : isResolutionRefreshing}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${(activeTab === 'orders' ? isRefreshing : isResolutionRefreshing) ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          }
        />

        {/* Deep-link lookup warning if order missing/gone */}
        {deepLinkNotice && (
          <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 flex items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{deepLinkNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDeepLinkNotice(null);
                clearOrderDeepLinkParams();
              }}
              className="text-xs font-semibold text-amber-800 hover:underline shrink-0"
            >
              Đóng thông báo
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleTabChange('orders')}
            className={`inline-flex items-center gap-2 h-9 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'orders'
                ? 'bg-brand-500 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Tất cả đơn hàng</span>
            {!isLoading && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
                  activeTab === 'orders' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {totalCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('resolutions')}
            className={`inline-flex items-center gap-2 h-9 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'resolutions'
                ? 'bg-brand-500 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Đơn cần xử lý & Hoàn tiền</span>
            {resolutionTotalCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
                  activeTab === 'resolutions'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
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
          <div className="space-y-4 animate-fade-in">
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
                  isFetching={isRefreshing}
                  onSelectOrder={handleSelectOrder}
                  searchValue={search}
                  onSearchChange={setSearch}
                  initialFilter={selectedStatus}
                  attentionCount={badgesLoaded ? badgeAttentionCount : undefined}
                  onStatusChange={(value) => {
                    setFilter('selectedStatus', value);
                    setPage(1);
                  }}
                  channelFilter={selectedChannel}
                  onChannelChange={(channel) => {
                    setFilter('selectedChannel', channel);
                    setPage(1);
                  }}
                  dateField={dateField}
                  onDateFieldChange={(df) => {
                    setFilter('dateField', df);
                    setPage(1);
                  }}
                  sortField={sortField}
                  sortAsc={sortAsc}
                  onSortChange={(field, asc) => {
                    setFilter('sortField', field);
                    setFilter('sortAsc', asc);
                    setPage(1);
                  }}
                  pagination={
                    orders.length > 0
                      ? {
                          page,
                          totalPages,
                          totalCount,
                          itemLabel: 'đơn',
                          onPageChange: setPage,
                        }
                      : undefined
                  }
                />
              </div>
            )}

            {/* Order Detail Drawer */}
            {selectedOrder && (
              <OrderDetailDrawer
                order={selectedOrder}
                isOpen={drawerOpen}
                onClose={() => {
                  detailRequests.cancel();
                  setDrawerOpen(false);
                  clearOrderDeepLinkParams();
                }}
                onOpenResolution={handleOpenResolutionFromOrder}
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
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-subtle">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedResolutionStatus}
                    onChange={(e) => {
                      setFilter('selectedResolutionStatus', e.target.value);
                      setFilter('resolutionPage', 1);
                    }}
                    className="h-9 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 text-xs text-slate-700 dark:text-slate-200 font-medium focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 transition-colors cursor-pointer"
                  >
                    <option value="ALL">Tất cả trạng thái xử lý</option>
                    <option value="NEEDS_REVIEW">Cần xem xét xử lý</option>
                    <option value="RECONCILING">Đang đối soát nguồn</option>
                    <option value="REFUND_REQUESTED">Yêu cầu hoàn tiền</option>
                    <option value="REFUND_REVIEW">Đang xác minh hoàn tiền</option>
                    <option value="REFUND_PENDING_CONFIRMATION">Đang chờ xác nhận hoàn</option>
                    <option value="REFUNDED">Đã hoàn tiền</option>
                    <option value="RESOLVED_DELIVERED">Đã giải quyết giao hàng</option>
                  </select>
                </div>

                {/* Overdue 24h Filter Toggle */}
                <label
                  className={`inline-flex items-center gap-2 cursor-pointer select-none h-9 px-3 rounded-xl border text-xs transition-colors ${
                    isOverdueOnly
                      ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Checkbox
                    checked={isOverdueOnly}
                    onChange={(e) => {
                      setFilter('isOverdueOnly', e.target.checked);
                      setFilter('resolutionPage', 1);
                    }}
                  />
                  <span className="font-semibold text-rose-700 dark:text-rose-400">Chỉ đơn quá hạn 24h</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {isResolutionLoading ? (
                    <span className="inline-block w-14 h-3.5 bg-slate-200 dark:bg-slate-700 animate-pulse rounded align-middle" />
                  ) : (
                    <>
                      Tổng:{' '}
                      <strong className="text-slate-800 dark:text-slate-200 tabular-nums">
                        {resolutionTotalCount}
                      </strong>{' '}
                      đơn
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void fetchResolutions(undefined, { forceRefresh: true });
                    void refreshBadges({ force: true });
                  }}
                  disabled={isResolutionRefreshing}
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-xs disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isResolutionRefreshing ? 'animate-spin' : ''}`}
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
                onRetry={() => fetchResolutions(undefined, { forceRefresh: true })}
              />
            )}

            {!resolutionError && (
              <div className="space-y-4">
                <OrderResolutionsTable
                  items={resolutions}
                  isLoading={isResolutionLoading}
                  isFetching={isResolutionRefreshing}
                  onSelectResolution={(item) => {
                    setSelectedResolutionId(item.orderId);
                    setResolutionDrawerOpen(true);
                  }}
                  pagination={
                    resolutions.length > 0
                      ? {
                          page: resolutionPage,
                          totalPages: resolutionTotalPages,
                          totalCount: resolutionTotalCount,
                          itemLabel: 'đơn',
                          onPageChange: (value) => setFilter('resolutionPage', value),
                        }
                      : undefined
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* Resolution Drawer (accessible from both Tab 1 OrderDetailDrawer and Tab 2 list) */}
        <OrderResolutionDrawer
          orderId={selectedResolutionId}
          isOpen={resolutionDrawerOpen}
          onClose={() => {
            setResolutionDrawerOpen(false);
            if (tabParam === 'resolutions' && orderIdParam) {
              clearOrderDeepLinkParams();
            }
          }}
          onResolutionUpdated={async (updatedOrderId) => {
            if (!mounted.current) return;
            const latest = latestListRefresh.current;
            invalidateOrdersCache();
            invalidateResolutionsCache();
            await Promise.allSettled([
              latest.activeTab === 'resolutions'
                ? latest.fetchResolutions(undefined, { forceRefresh: true })
                : latest.fetchOrders(undefined, { forceRefresh: true }),
              latest.refreshGlobalCounts(),
              refreshBadges({ force: true }),
              refreshVisibleOrderDetail(updatedOrderId),
            ]);
          }}
        />
      </div>
    </AdminShell>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <AdminShell title="Đơn hàng" isLoading={true}>
          <div className="space-y-5">
            <PageHeaderSkeleton actionWidths={['w-24']} />
            <OrdersLoadingSkeleton rows={8} />
          </div>
        </AdminShell>
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
