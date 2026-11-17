'use client';
import { useState, useRef, useCallback, useEffect } from 'react';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import type { AdminDataProvider } from './admin-data-provider';
import { resolutionsQueryCache, createQueryKey } from './query-cache';
import { useListRequest } from './use-list-query';
import { friendlyError } from './admin-feedback';
export function useOrderResolutionsData(options: {
  dataProvider: Pick<AdminDataProvider, 'getOrderResolutions'>;
  activeTab: 'orders' | 'resolutions';
  resolutionPage: number;
  limit: number;
  selectedResolutionStatus: string;
  isOverdueOnly: boolean;
  selectedChannel: 'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  handleAuthError: (error: unknown) => boolean;
}) {
  const {
    dataProvider,
    activeTab,
    resolutionPage,
    limit,
    selectedResolutionStatus,
    isOverdueOnly,
    selectedChannel,
    handleAuthError,
  } = options;
  const resolutionRequests = useListRequest();
  const countRequests = useListRequest();
  // --- TAB 2: RESOLUTIONS ---
  const initialResKey = createQueryKey('resolutions', {
    page: resolutionPage,
    limit,
    status: selectedResolutionStatus === 'ALL' ? undefined : selectedResolutionStatus,
    overdue: isOverdueOnly ? true : undefined,
    channel: selectedChannel === 'ALL' ? undefined : selectedChannel,
  });
  const cachedInitialRes = resolutionsQueryCache.get(initialResKey);

  const [resolutions, setResolutions] = useState<AdminOrderResolutionDto[]>(
    () => cachedInitialRes?.data ?? [],
  );
  const [resolutionTotalCount, setResolutionTotalCount] = useState<number>(
    () => cachedInitialRes?.total ?? 0,
  );
  const [isResolutionLoading, setIsResolutionLoading] = useState(
    () => activeTab === 'resolutions' && !cachedInitialRes,
  );
  const [resolutionError, setResolutionError] = useState<string | null>(null);
  const [isResolutionRefreshing, setIsResolutionRefreshing] = useState(false);

  const rowCount = useRef(resolutions.length);
  rowCount.current = resolutions.length;
  // 2. Fetch Resolutions (Tab 2)
  const fetchResolutions = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const {
        id: currentRequestId,
        controller,
        signal: requestSignal,
      } = resolutionRequests.begin(signal);

      const queryKey = createQueryKey('resolutions', {
        page: resolutionPage,
        limit,
        status: selectedResolutionStatus === 'ALL' ? undefined : selectedResolutionStatus,
        overdue: isOverdueOnly ? true : undefined,
        channel: selectedChannel === 'ALL' ? undefined : selectedChannel,
      });

      const cached = resolutionsQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh) {
        if (requestSignal.aborted) return;
        setIsResolutionRefreshing(false);
        setResolutionError(null);
        resolutionRequests.finish(currentRequestId, controller);
        setResolutions(cached.data);
        setResolutionTotalCount(cached.total ?? cached.data.length);
        setIsResolutionLoading(false);
        return;
      }

      if (rowCount.current === 0) {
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

        if (requestSignal.aborted || !resolutionRequests.isCurrent(currentRequestId, controller))
          return;

        resolutionsQueryCache.set(queryKey, res.items, res.total);

        setResolutions(res.items);
        setResolutionTotalCount(res.total);
        setIsResolutionLoading(false);
      } catch (err: unknown) {
        if (
          requestSignal.aborted ||
          !resolutionRequests.isCurrent(currentRequestId, controller) ||
          (err instanceof Error && err.name === 'AbortError')
        )
          return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setResolutionError(message);
        setIsResolutionLoading(false);
      } finally {
        if (!requestSignal.aborted && resolutionRequests.isCurrent(currentRequestId, controller)) {
          setIsResolutionRefreshing(false);
        }
        resolutionRequests.finish(currentRequestId, controller);
      }
    },
    [
      resolutionRequests,
      dataProvider,
      resolutionPage,
      limit,
      selectedResolutionStatus,
      isOverdueOnly,
      selectedChannel,
      handleAuthError,
    ],
  );

  // Trigger fetch for tab 2
  useEffect(() => {
    if (activeTab === 'resolutions') {
      const controller = new AbortController();
      fetchResolutions(controller.signal);
      return () => {
        controller.abort();
        resolutionRequests.abort();
      };
    }
  }, [fetchResolutions, activeTab, resolutionRequests]);

  const refreshGlobalCounts = useCallback(
    async (signal?: AbortSignal) => {
      if (activeTab === 'resolutions') return;
      const { id, controller, signal: requestSignal } = countRequests.begin(signal);
      try {
        const res = await dataProvider.getOrderResolutions(
          { limit: 1, channel: selectedChannel === 'ALL' ? undefined : selectedChannel },
          { signal: requestSignal },
        );
        if (!requestSignal.aborted && countRequests.isCurrent(id, controller)) {
          setResolutionTotalCount(res.total);
        }
      } catch {
        // Non-fatal badge count fallback
      } finally {
        countRequests.finish(id, controller);
      }
    },
    [dataProvider, activeTab, selectedChannel, countRequests],
  );

  // Load resolution tab badge count when on orders tab
  useEffect(() => {
    const controller = new AbortController();
    void refreshGlobalCounts(controller.signal);
    return () => {
      controller.abort();
      countRequests.abort();
    };
  }, [refreshGlobalCounts, countRequests]);

  const invalidateCache = useCallback(() => resolutionsQueryCache.clear(), []);
  return {
    invalidateCache,
    resolutions,
    resolutionTotalCount,
    isResolutionLoading,
    resolutionError,
    isResolutionRefreshing,
    fetchResolutions,
    refreshGlobalCounts,
  };
}
