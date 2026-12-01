'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FulfillmentUiRow } from '@/types/dashboard-view';
import { useAdminBadges } from './admin-badges-context';
import { friendlyError } from './admin-feedback';
import {
  ADMIN_CHANNELS,
  parsePositiveInt,
  serializeOperationsListUrl,
  useAdminListController,
  validAdminChannel,
} from './admin-list-controller';
import { useAdminAuth, useAdminDataProvider } from './auth-context';
import { fulfillmentView } from './order-view';
import { useDetailRequest } from './use-detail-request';
import { type FulfillmentChannel, useFulfillmentData } from './use-fulfillment-data';

const VALID_FULFILLMENT_STATUSES = new Set<string>([
  'ALL',
  'NOT_STARTED',
  'QUEUED',
  'PURCHASING',
  'RECONCILING',
  'PURCHASE_FAILED',
  'READY_TO_DELIVER',
  'DELIVERING',
  'DELIVERED',
  'DELIVERY_FAILED',
  'DELIVERY_UNCERTAIN',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Coordinates Admin Fulfillment page state: URL-synchronized filters and pagination,
 * deep-link (?orderId= / ?order=) auto-open lookup, detail drawer loading, and cache refresh.
 */
export function useFulfillmentPageController() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges, updateBadges } = useAdminBadges();

  const tabParam = searchParams.get('tab') === 'reconciliation' ? 'reconciliation' : 'all';
  const rawStatus = searchParams.get('status') ?? 'ALL';
  const statusParam = VALID_FULFILLMENT_STATUSES.has(rawStatus) ? rawStatus : 'ALL';
  const orderParam = searchParams.get('order')?.trim() || '';
  const orderIdParam = searchParams.get('orderId')?.trim() || '';
  const searchParam = searchParams.get('search') ?? '';
  const pageParam = parsePositiveInt(searchParams.get('page'), 1);
  const rawChannel = searchParams.get('channel') ?? 'ALL';
  const channelParam = validAdminChannel(rawChannel, ADMIN_CHANNELS, 'ALL') as FulfillmentChannel;

  const {
    search: searchQuery,
    setSearch: setSearchQuery,
    debouncedSearch: debouncedSearchQuery,
    page: currentPage,
    setPage: setCurrentPage,
    filters,
    setFilter,
  } = useAdminListController<{
    activeTab: 'all' | 'reconciliation';
    statusFilter: string;
    channelFilter: FulfillmentChannel;
  }>({
    initial: {
      search: searchParam || orderParam,
      page: pageParam,
      filters: {
        activeTab: tabParam,
        statusFilter: statusParam,
        channelFilter: channelParam,
      },
    },
    currentQuery: searchParams.toString(),
    pathname: '/admin/fulfillment',
    replace: router.replace,
    serialize: (state) =>
      serializeOperationsListUrl({
        activeTab: state.filters.activeTab,
        statusFilter: state.filters.statusFilter,
        channelFilter: state.filters.channelFilter,
        search: state.debouncedSearch,
        page: state.page,
        order: orderParam,
        includeOrderId: orderIdParam,
      }),
  });
  const { activeTab, statusFilter, channelFilter } = filters;
  const pageSize = 15;

  const {
    rows,
    totalCount,
    metrics,
    health,
    isLoading,
    isFetching,
    hasResolvedQuery,
    error,
    hasLoaded,
    fetchFulfillments,
    invalidateCache,
  } = useFulfillmentData({
    dataProvider,
    handleAuthError,
    updateBadges,
    activeTab,
    statusFilter,
    channelFilter,
    search: debouncedSearchQuery,
    page: currentPage,
    pageSize,
  });

  const [selectedRow, setSelectedRow] = useState<FulfillmentUiRow | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const detailRequests = useDetailRequest();
  const handledDeepLinkRef = useRef('');

  useEffect(
    () => () => {
      handledDeepLinkRef.current = '';
    },
    [],
  );

  const loadDetailById = useCallback(
    async (orderId: string, optimisticRow?: FulfillmentUiRow) => {
      const request = detailRequests.begin();
      setSelectedRow(
        optimisticRow
          ? { ...optimisticRow, detailLoading: true, detailError: null }
          : {
              id: orderId,
              orderId,
              publicCode: orderParam || '—',
              productTitle: 'Đang tải...',
              customerTg: null,
              quantity: 0,
              amountVnd: null,
              paymentState: '',
              purchaseState: 'UNKNOWN',
              deliveryState: 'UNKNOWN',
              mode: 'TEST',
              needsAttention: false,
              safeReasonCode: null,
              attempts: 0,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              timeline: [],
              detailLoading: true,
              detailError: null,
            },
      );
      setIsDrawerOpen(true);

      try {
        const detail = await dataProvider.getFulfillment(orderId, { signal: request.signal });
        if (!request.isCurrent()) return;
        setSelectedRow({
          ...fulfillmentView(detail),
          detailLoading: false,
          detailError: null,
        });
        setDeepLinkNotice(null);
      } catch (err) {
        if (!request.isCurrent()) return;
        if (handleAuthError(err)) return;
        if (!optimisticRow) {
          setIsDrawerOpen(false);
          setSelectedRow(null);
          setDeepLinkNotice(
            `Không tìm thấy bản ghi vận hành cho đơn hàng được liên kết (${orderParam || orderId}).`,
          );
          return;
        }
        setSelectedRow((current) =>
          current?.orderId === orderId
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

  // Auto-open drawer from ?orderId=<uuid> or ?order=<publicCode>
  useEffect(() => {
    const deepKey = orderIdParam || orderParam;
    if (!deepKey) {
      handledDeepLinkRef.current = '';
      setDeepLinkNotice(null);
      return;
    }
    if (handledDeepLinkRef.current === deepKey) return;

    if (orderIdParam && UUID_REGEX.test(orderIdParam)) {
      handledDeepLinkRef.current = deepKey;
      const existing = rows.find((r) => r.orderId === orderIdParam);
      void loadDetailById(orderIdParam, existing);
      return;
    }

    if (!hasResolvedQuery || isFetching || error || isLoading || !orderParam) return;
    const match = rows.find((r) => r.publicCode.toUpperCase() === orderParam.toUpperCase());
    handledDeepLinkRef.current = deepKey;
    if (match) {
      setDeepLinkNotice(null);
      void loadDetailById(match.orderId, match);
    } else if (!error) {
      setDeepLinkNotice(`Không tìm thấy đơn vận hành cho mã đơn ${orderParam}.`);
    }
  }, [
    orderIdParam,
    orderParam,
    rows,
    isLoading,
    isFetching,
    hasResolvedQuery,
    error,
    loadDetailById,
  ]);

  const dismissDeepLinkNotice = () => {
    setDeepLinkNotice(null);
    setSearchQuery('');
    router.replace('/admin/fulfillment', { scroll: false });
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setFilter('statusFilter', 'ALL');
    setFilter('channelFilter', 'ALL');
    setCurrentPage(1);
  };

  const handleCloseDrawer = () => {
    detailRequests.cancel();
    setIsDrawerOpen(false);
  };

  const handleFulfillmentUpdated = async (id: string, refreshDetail: boolean) => {
    invalidateCache();
    await Promise.allSettled([
      fetchFulfillments(undefined, { forceRefresh: true }),
      refreshBadges({ force: true }),
      refreshDetail ? loadDetailById(id, selectedRow ?? undefined) : Promise.resolve(),
    ]);
  };

  return {
    activeTab,
    statusFilter,
    channelFilter,
    searchQuery,
    setSearchQuery,
    currentPage,
    setCurrentPage,
    setFilter,
    rows,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    metrics,
    health,
    isLoading,
    isFetching,
    error,
    hasLoaded,
    fetchFulfillments,
    refreshBadges,
    selectedRow,
    isDrawerOpen,
    deepLinkNotice,
    dismissDeepLinkNotice,
    loadDetailById,
    handleClearFilters,
    handleCloseDrawer,
    handleFulfillmentUpdated,
  };
}
