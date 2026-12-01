'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { AdminOrder } from '@/types/dashboard-view';
import { useAdminBadges } from './admin-badges-context';
import { friendlyError } from './admin-feedback';
import {
  ADMIN_CHANNELS,
  parsePositiveInt,
  serializeOrdersListUrl,
  useAdminListController,
  validAdminChannel,
} from './admin-list-controller';
import { useAdminAuth, useAdminDataProvider } from './auth-context';
import { orderView } from './order-view';
import { useDetailRequest } from './use-detail-request';
import { useOrderResolutionsData } from './use-order-resolutions-data';
import { useOrdersData } from './use-orders-data';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type OrdersChannelFilterType = (typeof ADMIN_CHANNELS)[number];

/**
 * Coordinates Admin Orders page state: URL-synchronized filters and pagination for both
 * Orders and Resolutions tabs, deep-link (?order= / ?orderId=) lookup, detail drawers,
 * and cross-tab cache invalidation after resolution updates.
 */
export function useOrdersPageController() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get('tab') === 'resolutions' ? 'resolutions' : 'orders';
  const searchParam = searchParams.get('search') || '';
  const statusParam = searchParams.get('status') || 'ALL';
  const channelParamRaw = searchParams.get('channel') || 'ALL';
  const channelParam = validAdminChannel(channelParamRaw, ADMIN_CHANNELS, 'ALL');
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

  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const limit = 25;

  const { search, setSearch, debouncedSearch, page, setPage, filters, setFilter } =
    useAdminListController<{
      activeTab: 'orders' | 'resolutions';
      selectedStatus: string;
      selectedChannel: OrdersChannelFilterType;
      dateField: 'createdAt' | 'paidAt';
      sortField: 'createdAt' | 'amountVnd';
      sortAsc: boolean;
      selectedResolutionStatus: string;
      isOverdueOnly: boolean;
      resolutionPage: number;
    }>({
      initial: {
        search: searchParam,
        page: pageParam,
        filters: {
          activeTab: tabParam,
          selectedStatus: statusParam,
          selectedChannel: channelParam,
          dateField: dateFieldParam,
          sortField: sortParam,
          sortAsc: dirParam === 'asc',
          selectedResolutionStatus: resolutionStatusParam,
          isOverdueOnly: overdueParam,
          resolutionPage: resolutionPageParam,
        },
      },
      currentQuery: searchParams.toString(),
      pathname: '/admin/orders',
      replace: router.replace,
      serialize: (state) =>
        serializeOrdersListUrl({
          activeTab: state.filters.activeTab,
          search: state.debouncedSearch,
          selectedStatus: state.filters.selectedStatus,
          selectedChannel: state.filters.selectedChannel,
          dateField: state.filters.dateField,
          sortField: state.filters.sortField,
          sortAsc: state.filters.sortAsc,
          page: state.page,
          selectedResolutionStatus: state.filters.selectedResolutionStatus,
          isOverdueOnly: state.filters.isOverdueOnly,
          resolutionPage: state.filters.resolutionPage,
          order: orderParam,
          orderId: orderIdParam,
        }),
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
  const handledDeepLinkRef = useRef('');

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
            ? { ...current, detailLoading: false, detailError: friendlyError(err) }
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

  const refreshVisibleOrderDetail = useCallback((id: string) => {
    const current = latestOrderDetail.current;
    if (!mounted.current || !current.drawerOpen || current.selectedOrder?.id !== id) return;
    return current.fetchOrderDetailById(id, current.selectedOrder);
  }, []);

  const handleSelectOrder = useCallback(
    (order: AdminOrder) => {
      setDeepLinkNotice(null);
      void fetchOrderDetailById(order.id, order);
    },
    [fetchOrderDetailById],
  );

  const clearOrderDeepLinkParams = useCallback(() => {
    if (!searchParams.get('order') && !searchParams.get('orderId')) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete('order');
    next.delete('orderId');
    const nextStr = next.toString();
    router.replace(nextStr ? `/admin/orders?${nextStr}` : '/admin/orders', { scroll: false });
  }, [router, searchParams]);

  // Auto-open OrderDetailDrawer or OrderResolutionDrawer when navigated via deep link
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
      if (handledDeepLinkRef.current === deepKey) handledDeepLinkRef.current = '';
    };
  }, [tabParam, orderParam, orderIdParam, dataProvider, fetchOrderDetailById, handleAuthError]);

  const handleOpenResolutionFromOrder = (orderId: string) => {
    setSelectedResolutionId(orderId);
    setResolutionDrawerOpen(true);
  };

  const handleRefreshActiveTab = () => {
    if (activeTab === 'orders') void fetchOrders(undefined, { forceRefresh: true });
    else void fetchResolutions(undefined, { forceRefresh: true });
    void refreshBadges({ force: true });
  };

  const handleCloseOrderDrawer = () => {
    detailRequests.cancel();
    setDrawerOpen(false);
    clearOrderDeepLinkParams();
  };

  const handleCloseResolutionDrawer = () => {
    setResolutionDrawerOpen(false);
    if (tabParam === 'resolutions' && orderIdParam) {
      clearOrderDeepLinkParams();
    }
  };

  const handleResolutionUpdated = useCallback(
    async (updatedOrderId: string) => {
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
    },
    [invalidateOrdersCache, invalidateResolutionsCache, refreshBadges, refreshVisibleOrderDetail],
  );

  return {
    activeTab,
    handleTabChange,
    deepLinkNotice,
    dismissDeepLinkNotice: () => {
      setDeepLinkNotice(null);
      clearOrderDeepLinkParams();
    },
    search,
    setSearch,
    page,
    setPage,
    selectedStatus,
    selectedChannel,
    dateField,
    sortField,
    sortAsc,
    selectedResolutionStatus,
    isOverdueOnly,
    resolutionPage,
    setFilter,
    orders,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    isLoading,
    isRefreshing,
    error,
    fetchOrders,
    badgeAttentionCount,
    badgesLoaded,
    selectedOrder,
    drawerOpen,
    handleSelectOrder,
    handleCloseOrderDrawer,
    handleOpenResolutionFromOrder,
    resolutions,
    resolutionTotalCount,
    resolutionTotalPages: Math.max(1, Math.ceil(resolutionTotalCount / limit)),
    isResolutionLoading,
    resolutionError,
    isResolutionRefreshing,
    fetchResolutions,
    selectedResolutionId,
    setSelectedResolutionId,
    resolutionDrawerOpen,
    setResolutionDrawerOpen,
    handleCloseResolutionDrawer,
    handleResolutionUpdated,
    handleRefreshActiveTab,
    refreshBadges,
  };
}
