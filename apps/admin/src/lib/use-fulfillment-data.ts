'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FulfillmentHealth, FulfillmentMetrics } from '@sumistore/contracts';
import type { FulfillmentUiRow } from '@/types/dashboard-view';
import type { FulfillmentDataProvider } from './admin-data/fulfillment';
import { friendlyError } from './admin-feedback';
import { fulfillmentView } from './order-view';
import { fulfillmentQueryCache, createQueryKey } from './query-cache';
import { useListRequest } from './use-list-query';

export type FulfillmentChannel = 'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';

export function useFulfillmentData(options: {
  dataProvider: Pick<
    FulfillmentDataProvider,
    | 'getFulfillments'
    | 'getFulfillmentReconciliation'
    | 'getFulfillmentMetrics'
    | 'getFulfillmentHealth'
  >;
  handleAuthError: (error: unknown) => boolean;
  updateBadges: (value: { fulfillmentAttentionCount: number }) => void;
  activeTab: 'all' | 'reconciliation';
  statusFilter: string;
  channelFilter: FulfillmentChannel;
  search: string;
  page: number;
  pageSize: number;
}) {
  const {
    dataProvider,
    handleAuthError,
    updateBadges,
    activeTab,
    statusFilter,
    channelFilter,
    search,
    page,
    pageSize,
  } = options;
  const key = createQueryKey('fulfillment', {
    tab: activeTab,
    status: activeTab === 'all' && statusFilter !== 'ALL' ? statusFilter : undefined,
    channel: channelFilter === 'ALL' ? undefined : channelFilter,
    search: search.trim() || undefined,
    page,
    limit: pageSize,
  });
  const initial = fulfillmentQueryCache.get(key);
  const [rows, setRows] = useState<FulfillmentUiRow[]>(initial?.data ?? []);
  const [totalCount, setTotalCount] = useState(initial?.total ?? 0);
  const [metrics, setMetrics] = useState<FulfillmentMetrics | null>(null);
  const [health, setHealth] = useState<FulfillmentHealth | null>(null);
  const [isLoading, setIsLoading] = useState(!initial);
  const [isFetching, setIsFetching] = useState(false);
  const [resolvedKey, setResolvedKey] = useState<string | null>(initial ? key : null);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(Boolean(initial));
  const requests = useListRequest();
  const rowCount = useRef(rows.length);
  rowCount.current = rows.length;
  const metadataLoaded = useRef(false);
  const fetchFulfillments = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const { id, controller, signal: requestSignal } = requests.begin(signal);
      const cached = fulfillmentQueryCache.get(key);
      if (cached && !options?.forceRefresh && metadataLoaded.current) {
        if (requestSignal.aborted) return;
        setRows(cached.data);
        setTotalCount(cached.total ?? cached.data.length);
        setResolvedKey(key);
        setIsLoading(false);
        setIsFetching(false);
        setError(null);
        loaded.current = true;
        requests.finish(id, controller);
        return;
      }
      if (rowCount.current === 0) setIsLoading(true);
      setIsFetching(true);
      setError(null);
      try {
        const [pageRes, metricsRes, healthRes] = await Promise.all([
          activeTab === 'reconciliation'
            ? dataProvider.getFulfillmentReconciliation(
                {
                  page,
                  limit: pageSize,
                  search: search.trim() || undefined,
                  channel: channelFilter === 'ALL' ? undefined : channelFilter,
                },
                { signal: requestSignal },
              )
            : dataProvider.getFulfillments(
                {
                  page,
                  limit: pageSize,
                  status: statusFilter === 'ALL' ? undefined : statusFilter,
                  search: search.trim() || undefined,
                  channel: channelFilter === 'ALL' ? undefined : channelFilter,
                },
                { signal: requestSignal },
              ),
          dataProvider.getFulfillmentMetrics({ signal: requestSignal }),
          dataProvider.getFulfillmentHealth({ signal: requestSignal }),
        ]);
        if (requestSignal.aborted || !requests.isCurrent(id, controller)) return;
        const mapped = pageRes.items.map(fulfillmentView);
        fulfillmentQueryCache.set(key, mapped, pageRes.total);
        setRows(mapped);
        setTotalCount(pageRes.total);
        setMetrics(metricsRes);
        setHealth(healthRes);
        metadataLoaded.current = true;
        loaded.current = true;
        setResolvedKey(key);
        setIsLoading(false);
        updateBadges({ fulfillmentAttentionCount: metricsRes.reviewCount });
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
        if (!requestSignal.aborted && requests.isCurrent(id, controller)) setIsFetching(false);
        requests.finish(id, controller);
      }
    },
    [
      activeTab,
      channelFilter,
      dataProvider,
      handleAuthError,
      key,
      page,
      pageSize,
      requests,
      search,
      statusFilter,
      updateBadges,
    ],
  );
  useEffect(() => {
    const controller = new AbortController();
    void fetchFulfillments(controller.signal);
    return () => controller.abort();
  }, [fetchFulfillments]);
  const invalidateCache = useCallback(() => fulfillmentQueryCache.clear(), []);
  return {
    hasResolvedQuery: resolvedKey === key,
    invalidateCache,
    rows,
    totalCount,
    metrics,
    health,
    isLoading,
    isFetching,
    error,
    hasLoaded: loaded.current,
    fetchFulfillments,
  };
}
