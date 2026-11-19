'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminPayment, PaymentState, PaymentsSummary } from '@/types/dashboard-view';
import type { PaymentDataProvider } from './admin-data/payment';
import type { useAdminBadges } from './admin-badges-context';
import { friendlyError } from './admin-feedback';
import { mapPaymentsSummary, paymentView } from './order-view';
import { paymentsQueryCache, createQueryKey } from './query-cache';
import { useListRequest } from './use-list-query';

export type PaymentChannel = 'ALL' | 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';

export function usePaymentsData(options: {
  dataProvider: Pick<
    PaymentDataProvider,
    'getPayments' | 'getPaymentReconciliation' | 'getPaymentSummary' | 'getPaymentHealth'
  >;
  handleAuthError: (error: unknown) => boolean;
  updateBadges: ReturnType<typeof useAdminBadges>['updateBadges'];
  activeTab: 'all' | 'reconciliation';
  statusFilter: PaymentState | 'ALL';
  channelFilter: PaymentChannel;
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
  const queryKey = createQueryKey('payments', {
    tab: activeTab,
    status: activeTab === 'all' && statusFilter !== 'ALL' ? statusFilter : undefined,
    channel: channelFilter === 'ALL' ? undefined : channelFilter,
    search: search.trim() || undefined,
    page,
    limit: pageSize,
  });
  const initialData = paymentsQueryCache.get(queryKey);
  const [payments, setPayments] = useState<AdminPayment[]>(() => initialData?.data ?? []);
  const [totalCount, setTotalCount] = useState(() => initialData?.total ?? 0);
  const [summary, setSummary] = useState<PaymentsSummary | null>(null);
  const [healthMode, setHealthMode] = useState<'DISABLED' | 'TEST' | 'LIVE' | null>(null);
  const [isLoading, setIsLoading] = useState(() => !initialData);
  const [isFetching, setIsFetching] = useState(false);
  const [resolvedKey, setResolvedKey] = useState<string | null>(initialData ? queryKey : null);
  const [error, setError] = useState<string | null>(null);
  const loadedRef = useRef(Boolean(initialData));
  const requests = useListRequest();
  const rowCount = useRef(payments.length);
  rowCount.current = payments.length;
  const metadataLoaded = useRef(false);

  const fetchPayments = useCallback(
    async (signal?: AbortSignal, options?: { forceRefresh?: boolean }) => {
      const { id, controller, signal: requestSignal } = requests.begin(signal);
      const cached = paymentsQueryCache.get(queryKey);
      if (cached && !options?.forceRefresh && metadataLoaded.current) {
        if (requestSignal.aborted) return;
        setPayments(cached.data);
        setTotalCount(cached.total ?? cached.data.length);
        setResolvedKey(queryKey);
        setIsLoading(false);
        setIsFetching(false);
        setError(null);
        loadedRef.current = true;
        requests.finish(id, controller);
        return;
      }
      if (rowCount.current === 0) setIsLoading(true);
      setIsFetching(true);
      setError(null);
      try {
        const [pageRes, metricsRes, healthRes] = await Promise.all([
          activeTab === 'reconciliation'
            ? dataProvider.getPaymentReconciliation(
                {
                  page,
                  limit: pageSize,
                  search: search.trim() || undefined,
                  channel: channelFilter === 'ALL' ? undefined : channelFilter,
                },
                { signal: requestSignal },
              )
            : dataProvider.getPayments(
                {
                  page,
                  limit: pageSize,
                  status: statusFilter === 'ALL' ? undefined : statusFilter,
                  search: search.trim() || undefined,
                  channel: channelFilter === 'ALL' ? undefined : channelFilter,
                },
                { signal: requestSignal },
              ),
          dataProvider.getPaymentSummary({ signal: requestSignal }),
          dataProvider.getPaymentHealth({ signal: requestSignal }),
        ]);
        if (requestSignal.aborted || !requests.isCurrent(id, controller)) return;
        const mapped = pageRes.items.map(paymentView);
        paymentsQueryCache.set(queryKey, mapped, pageRes.total);
        setPayments(mapped);
        setTotalCount(pageRes.total);
        loadedRef.current = true;
        const nextSummary = mapPaymentsSummary(metricsRes);
        setSummary(nextSummary);
        updateBadges({ paymentReviewCount: nextSummary.reviewCount });
        setHealthMode(healthRes.mode);
        metadataLoaded.current = true;
        setResolvedKey(queryKey);
        setIsLoading(false);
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
      page,
      pageSize,
      queryKey,
      requests,
      search,
      statusFilter,
      updateBadges,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchPayments(controller.signal);
    return () => controller.abort();
  }, [fetchPayments]);

  return {
    hasResolvedQuery: resolvedKey === queryKey,
    payments,
    totalCount,
    summary,
    healthMode,
    isLoading,
    isFetching,
    error,
    hasLoaded: loadedRef.current,
    fetchPayments,
  };
}
