'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminOrder } from '@/types/dashboard-view';
import type { AdminDataProvider } from './admin-data-provider';
import { friendlyError } from './admin-feedback';
import { orderView } from './order-view';
import { ordersQueryCache, createQueryKey } from './query-cache';
import { useListRequest } from './use-list-query';

export function useOrdersData(options: {
  enabled: boolean;
  dataProvider: Pick<AdminDataProvider, 'getOrders'>;
  handleAuthError: (error: unknown) => boolean;
  updateBadges: (value: { attentionCount: number }) => void;
  page: number;
  limit: number;
  status: string;
  channel: 'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  dateField: 'createdAt' | 'paidAt';
  search: string;
  sort: 'createdAt' | 'amountVnd';
  direction: 'asc' | 'desc';
}) {
  const {
    dataProvider,
    handleAuthError,
    updateBadges,
    page,
    limit,
    status,
    channel,
    dateField,
    search,
    sort,
    direction,
  } = options;
  const { enabled } = options;
  const key = createQueryKey('orders', {
    page,
    limit,
    status: status === 'ALL' ? undefined : status,
    channel: channel === 'ALL' ? undefined : channel,
    dateField,
    search: search.trim() || undefined,
    sort,
    direction,
  });
  const initial = ordersQueryCache.get(key);
  const [orders, setOrders] = useState<AdminOrder[]>(initial?.data ?? []);
  const [totalCount, setTotalCount] = useState(initial?.total ?? 0);
  const [isLoading, setIsLoading] = useState(enabled && !initial);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requests = useListRequest();
  const rowCount = useRef(orders.length);
  rowCount.current = orders.length;
  const fetchOrders = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const { id, controller, signal: requestSignal } = requests.begin(signal);
      const cached = ordersQueryCache.get(key);
      if (cached && !options?.forceRefresh) {
        if (!requestSignal.aborted) {
          setOrders(cached.data);
          setTotalCount(cached.total ?? cached.data.length);
          setIsLoading(false);
          setIsRefreshing(false);
          setError(null);
        }
        requests.finish(id, controller);
        return;
      }
      setIsRefreshing(true);
      setError(null);
      if (!rowCount.current) setIsLoading(true);
      try {
        const result = await dataProvider.getOrders(
          {
            page,
            limit,
            status: status === 'ALL' ? undefined : status,
            channel: channel === 'ALL' ? undefined : channel,
            dateField,
            search: search.trim() || undefined,
            sort,
            direction,
          },
          { signal: requestSignal },
        );
        if (requestSignal.aborted || !requests.isCurrent(id, controller)) return;
        const mapped = result.items.map(orderView);
        ordersQueryCache.set(key, mapped, result.total);
        setOrders(mapped);
        setTotalCount(result.total);
        setIsLoading(false);
        if (status === 'ATTENTION' && !search.trim() && channel === 'ALL')
          updateBadges({ attentionCount: result.total });
      } catch (error: unknown) {
        if (
          requestSignal.aborted ||
          !requests.isCurrent(id, controller) ||
          (error instanceof Error && error.name === 'AbortError')
        )
          return;
        if (!handleAuthError(error)) {
          setError(friendlyError(error));
          setIsLoading(false);
        }
      } finally {
        if (!requestSignal.aborted && requests.isCurrent(id, controller)) setIsRefreshing(false);
        requests.finish(id, controller);
      }
    },
    [
      channel,
      dataProvider,
      dateField,
      direction,
      handleAuthError,
      key,
      limit,
      page,
      requests,
      search,
      sort,
      status,
      updateBadges,
    ],
  );
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetchOrders(controller.signal);
    return () => {
      controller.abort();
      requests.abort();
    };
  }, [fetchOrders, enabled, requests]);
  const invalidateCache = useCallback(() => ordersQueryCache.clear(), []);
  return {
    invalidateCache,
    orders,
    totalCount,
    isLoading,
    isRefreshing,
    error,
    fetchOrders,
  };
}
