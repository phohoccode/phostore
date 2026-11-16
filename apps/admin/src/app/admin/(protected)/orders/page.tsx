'use client';

import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Filter,
  Search,
  RefreshCw,
  Clock,
  ShieldAlert,
  ShoppingCart,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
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
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { orderView } from '@/lib/order-view';
import { ordersQueryCache, resolutionsQueryCache, createQueryKey } from '@/lib/query-cache';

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
  const channelParam: ChannelFilterType = VALID_CHANNELS.includes(channelParamRaw as any)
    ? (channelParamRaw as any)
    : 'ALL';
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
  const [activeTab, setActiveTab] = useState<'orders' | 'resolutions'>(tabParam);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  // --- TAB 1: ALL ORDERS ---
  const initialOrdKey = createQueryKey('orders', {
    page: pageParam,
    limit: 25,
    status: statusParam === 'ALL' ? undefined : statusParam,
    channel: channelParam === 'ALL' ? undefined : channelParam,
    dateField: dateFieldParam,
    search: searchParam.trim() || undefined,
    sort: sortParam,
    direction: dirParam === 'asc' ? 'asc' : 'desc',
  });
  const cachedInitialOrd = ordersQueryCache.get(initialOrdKey);

  const [orders, setOrders] = useState<AdminOrder[]>(() => cachedInitialOrd?.data ?? []);
  const [totalCount, setTotalCount] = useState<number>(() => cachedInitialOrd?.total ?? 0);
  const [page, setPage] = useState(pageParam);
  const limit = 25;

  const [search, setSearch] = useState(searchParam);
  const debouncedSearch = useDebouncedValue(search);
  const [selectedStatus, setSelectedStatus] = useState<string>(statusParam);
  const [selectedChannel, setSelectedChannel] = useState<ChannelFilterType>(channelParam);
  const [dateField, setDateField] = useState<'createdAt' | 'paidAt'>(dateFieldParam);
  const [sortField, setSortField] = useState<'createdAt' | 'amountVnd'>(sortParam);
  const [sortAsc, setSortAsc] = useState(dirParam === 'asc');

  const [isLoading, setIsLoading] = useState(() => tabParam === 'orders' && !cachedInitialOrd);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const orderRequestIdRef = useRef(0);
  const detailRequestRef = useRef(0);
  const detailAbortRef = useRef<AbortController | null>(null);
  const prevDebouncedSearchRef = useRef(debouncedSearch);
  const handledDeepLinkRef = useRef<string>('');

  // --- TAB 2: RESOLUTIONS ---
  const initialResKey = createQueryKey('resolutions', {
    page: resolutionPageParam,
    limit: 25,
    status: resolutionStatusParam === 'ALL' ? undefined : resolutionStatusParam,
    overdue: overdueParam ? true : undefined,
  });
  const cachedInitialRes = resolutionsQueryCache.get(initialResKey);

  const [resolutions, setResolutions] = useState<AdminOrderResolutionDto[]>(
    () => cachedInitialRes?.data ?? [],
  );
  const [resolutionTotalCount, setResolutionTotalCount] = useState<number>(
    () => cachedInitialRes?.total ?? 0,
  );
  const [resolutionPage, setResolutionPage] = useState(resolutionPageParam);
  const [selectedResolutionStatus, setSelectedResolutionStatus] =
    useState<string>(resolutionStatusParam);
  const [isOverdueOnly, setIsOverdueOnly] = useState<boolean>(overdueParam);
  const [isResolutionLoading, setIsResolutionLoading] = useState(
    () => tabParam === 'resolutions' && !cachedInitialRes,
  );
  const [resolutionError, setResolutionError] = useState<string | null>(null);
  const [isResolutionRefreshing, setIsResolutionRefreshing] = useState(false);

  const [selectedResolutionId, setSelectedResolutionId] = useState<string | null>(null);
  const [resolutionDrawerOpen, setResolutionDrawerOpen] = useState(false);
  const resolutionRequestRef = useRef<AbortController | null>(null);
  const resolutionRequestIdRef = useRef(0);

  // React to URL navigation (Back/Forward or incoming deep links)
  useEffect(() => {
    setActiveTab(tabParam);
    setSelectedStatus(statusParam);
    setSelectedChannel(channelParam);
    setDateField(dateFieldParam);
    setSortField(sortParam);
    setSortAsc(dirParam === 'asc');
    setPage(pageParam);
    setSearch((prev) => (prev === searchParam ? prev : searchParam));
    setSelectedResolutionStatus(resolutionStatusParam);
    setIsOverdueOnly(overdueParam);
    setResolutionPage(resolutionPageParam);
  }, [
    tabParam,
    searchParam,
    statusParam,
    channelParam,
    dateFieldParam,
    sortParam,
    dirParam,
    pageParam,
    resolutionStatusParam,
    overdueParam,
    resolutionPageParam,
  ]);

  // Reset pagination when debounced search text changes
  useEffect(() => {
    if (prevDebouncedSearchRef.current !== debouncedSearch) {
      prevDebouncedSearchRef.current = debouncedSearch;
      setPage(1);
    }
  }, [debouncedSearch]);

  // Synchronize filter/tab/sort/page state back to URL
  useEffect(() => {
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

    const nextStr = next.toString();
    const currStr = searchParams.toString();
    if (nextStr !== currStr) {
      router.replace(nextStr ? `/admin/orders?${nextStr}` : '/admin/orders', { scroll: false });
    }
  }, [
    activeTab,
    debouncedSearch,
    selectedStatus,
    selectedChannel,
    dateField,
    sortField,
    sortAsc,
    page,
    selectedResolutionStatus,
    isOverdueOnly,
    resolutionPage,
    orderParam,
    orderIdParam,
    router,
    searchParams,
  ]);

  const handleTabChange = (tab: 'orders' | 'resolutions') => {
    setActiveTab(tab);
    if (tab === 'resolutions') {
      const resKey = createQueryKey('resolutions', {
        page: resolutionPage,
        limit,
        status: selectedResolutionStatus === 'ALL' ? undefined : selectedResolutionStatus,
        overdue: isOverdueOnly ? true : undefined,
        channel: selectedChannel === 'ALL' ? undefined : selectedChannel,
      });
      const cached = resolutionsQueryCache.get(resKey);
      if (cached) {
        setResolutions(cached.data);
        setResolutionTotalCount(cached.total ?? cached.data.length);
        setIsResolutionLoading(false);
      } else if (resolutions.length === 0) {
        setIsResolutionLoading(true);
      }
    } else {
      const ordKey = createQueryKey('orders', {
        page,
        limit,
        status: selectedStatus === 'ALL' ? undefined : selectedStatus,
        channel: selectedChannel === 'ALL' ? undefined : selectedChannel,
        dateField,
        search: debouncedSearch.trim() || undefined,
        sort: sortField,
        direction: sortAsc ? 'asc' : 'desc',
      });
      const cached = ordersQueryCache.get(ordKey);
      if (cached) {
        setOrders(cached.data);
        setTotalCount(cached.total ?? cached.data.length);
        setIsLoading(false);
      } else if (orders.length === 0) {
        setIsLoading(true);
      }
    }
  };

  // 1. Fetch Orders (Tab 1)
  const fetchOrders = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const currentRequestId = ++orderRequestIdRef.current;
      requestRef.current?.abort();
      const controller = new AbortController();
      requestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      const queryKey = createQueryKey('orders', {
        page,
        limit,
        status: selectedStatus === 'ALL' ? undefined : selectedStatus,
        channel: selectedChannel === 'ALL' ? undefined : selectedChannel,
        dateField,
        search: debouncedSearch.trim() || undefined,
        sort: sortField,
        direction: sortAsc ? 'asc' : 'desc',
      });

      const cached = ordersQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        setOrders(cached.data);
        setTotalCount(cached.total ?? cached.data.length);
        setIsLoading(false);
        return;
      }

      if (orders.length === 0) {
        setIsLoading(true);
      }
      setIsRefreshing(true);
      setError(null);
      try {
        const res = await dataProvider.getOrders(
          {
            page,
            limit,
            status: selectedStatus === 'ALL' ? undefined : selectedStatus,
            channel: selectedChannel === 'ALL' ? undefined : selectedChannel,
            dateField: dateField,
            search: debouncedSearch.trim() || undefined,
            sort: sortField,
            direction: sortAsc ? 'asc' : 'desc',
          },
          { signal: requestSignal },
        );

        if (requestSignal.aborted || currentRequestId !== orderRequestIdRef.current) return;

        const mapped = res.items.map(orderView);
        ordersQueryCache.set(queryKey, mapped, res.total);

        setOrders(mapped);
        setTotalCount(res.total);
        if (
          selectedStatus === 'ATTENTION' &&
          !debouncedSearch.trim() &&
          selectedChannel === 'ALL'
        ) {
          updateBadges({ attentionCount: res.total });
        }
        setIsLoading(false);
      } catch (err: unknown) {
        if (
          requestSignal.aborted ||
          currentRequestId !== orderRequestIdRef.current ||
          (err instanceof Error && err.name === 'AbortError')
        )
          return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      } finally {
        if (requestRef.current === controller && currentRequestId === orderRequestIdRef.current) {
          setIsRefreshing(false);
        }
      }
    },
    [
      dataProvider,
      page,
      limit,
      selectedStatus,
      selectedChannel,
      dateField,
      debouncedSearch,
      sortField,
      sortAsc,
      orders.length,
      handleAuthError,
      updateBadges,
    ],
  );

  // 2. Fetch Resolutions (Tab 2)
  const fetchResolutions = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const currentRequestId = ++resolutionRequestIdRef.current;
      resolutionRequestRef.current?.abort();
      const controller = new AbortController();
      resolutionRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      const queryKey = createQueryKey('resolutions', {
        page: resolutionPage,
        limit,
        status: selectedResolutionStatus === 'ALL' ? undefined : selectedResolutionStatus,
        overdue: isOverdueOnly ? true : undefined,
      });

      const cached = resolutionsQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        setResolutions(cached.data);
        setResolutionTotalCount(cached.total ?? cached.data.length);
        setIsResolutionLoading(false);
        return;
      }

      if (resolutions.length === 0) {
        setIsResolutionLoading(true);
      }
      setIsResolutionRefreshing(true);
      setResolutionError(null);

      try {
        const res = await dataProvider.getOrderResolutions(
          {
            page: resolutionPage,
            limit,
            status: selectedResolutionStatus === 'ALL' ? undefined : selectedResolutionStatus,
            overdue: isOverdueOnly ? true : undefined,
            channel: selectedChannel === 'ALL' ? undefined : selectedChannel,
          },
          { signal: requestSignal },
        );

        if (requestSignal.aborted || currentRequestId !== resolutionRequestIdRef.current) return;

        resolutionsQueryCache.set(queryKey, res.items, res.total);

        setResolutions(res.items);
        setResolutionTotalCount(res.total);
        setIsResolutionLoading(false);
      } catch (err: unknown) {
        if (
          requestSignal.aborted ||
          currentRequestId !== resolutionRequestIdRef.current ||
          (err instanceof Error && err.name === 'AbortError')
        )
          return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setResolutionError(message);
        setIsResolutionLoading(false);
      } finally {
        if (
          resolutionRequestRef.current === controller &&
          currentRequestId === resolutionRequestIdRef.current
        ) {
          setIsResolutionRefreshing(false);
        }
      }
    },
    [
      dataProvider,
      resolutionPage,
      limit,
      selectedResolutionStatus,
      isOverdueOnly,
      selectedChannel,
      resolutions.length,
      handleAuthError,
    ],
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

  const refreshGlobalCounts = useCallback(
    async (signal?: AbortSignal) => {
      if (activeTab === 'resolutions') return;
      try {
        const res = await dataProvider.getOrderResolutions(
          { limit: 1, channel: selectedChannel === 'ALL' ? undefined : selectedChannel },
          { signal },
        );
        if (!signal?.aborted) {
          setResolutionTotalCount(res.total);
        }
      } catch {
        // Non-fatal badge count fallback
      }
    },
    [dataProvider, activeTab, selectedChannel],
  );

  // Load resolution tab badge count when on orders tab
  useEffect(() => {
    const controller = new AbortController();
    refreshGlobalCounts(controller.signal);
    return () => controller.abort();
  }, [refreshGlobalCounts]);

  const fetchOrderDetailById = useCallback(
    async (id: string, fallbackOrder?: AdminOrder) => {
      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;
      const reqId = ++detailRequestRef.current;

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
        const detail = await dataProvider.getOrder(id, { signal: controller.signal });
        if (detailRequestRef.current !== reqId || controller.signal.aborted) return;
        setSelectedOrder(orderView(detail));
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (detailRequestRef.current !== reqId) return;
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
      }
    },
    [dataProvider, handleAuthError, orderParam],
  );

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
          await fetchOrderDetailById(uuidLookupKey);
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
        await fetchOrderDetailById(exactMatch.id, orderView(exactMatch));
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

  useEffect(() => {
    return () => {
      detailAbortRef.current?.abort();
    };
  }, []);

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
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 ${(activeTab === 'orders' ? isRefreshing : isResolutionRefreshing) ? 'animate-spin' : ''}`}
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
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleTabChange('orders')}
            className={`inline-flex items-center gap-2 h-9 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'orders'
                ? 'bg-brand-500 text-white shadow-xs'
                : 'text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Tất cả đơn hàng</span>
            {!isLoading && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
                  activeTab === 'orders' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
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
                : 'text-slate-600 border border-slate-200 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Đơn cần xử lý & Hoàn tiền</span>
            {resolutionTotalCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
                  activeTab === 'resolutions'
                    ? 'bg-white/20 text-white'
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
                    setSelectedStatus(value);
                    setPage(1);
                  }}
                  channelFilter={selectedChannel}
                  onChannelChange={(channel) => {
                    setSelectedChannel(channel);
                    setPage(1);
                  }}
                  dateField={dateField}
                  onDateFieldChange={(df) => {
                    setDateField(df);
                    setPage(1);
                  }}
                  sortField={sortField}
                  sortAsc={sortAsc}
                  onSortChange={(field, asc) => {
                    setSortField(field);
                    setSortAsc(asc);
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
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-white border border-slate-200 shadow-subtle">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedResolutionStatus}
                    onChange={(e) => {
                      setSelectedResolutionStatus(e.target.value);
                      setResolutionPage(1);
                    }}
                    className="h-9 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 transition-colors cursor-pointer"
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
                      ? 'bg-rose-50/90 border-rose-300 text-rose-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Checkbox
                    checked={isOverdueOnly}
                    onChange={(e) => {
                      setIsOverdueOnly(e.target.checked);
                      setResolutionPage(1);
                    }}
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
                      Tổng:{' '}
                      <strong className="text-slate-800 tabular-nums">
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
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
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
                          onPageChange: setResolutionPage,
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
            ordersQueryCache.clear();
            resolutionsQueryCache.clear();
            await Promise.allSettled([
              activeTab === 'resolutions'
                ? fetchResolutions(undefined, { forceRefresh: true })
                : fetchOrders(undefined, { forceRefresh: true }),
              refreshGlobalCounts(),
              refreshBadges({ force: true }),
              selectedOrder?.id === updatedOrderId
                ? dataProvider
                    .getOrder(updatedOrderId)
                    .then((detail) => setSelectedOrder(orderView(detail)))
                : Promise.resolve(),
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
