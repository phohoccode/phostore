'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AdminOrder, AdminOverview } from '@/types/dashboard-view';
import { useAdminBadges } from './admin-badges-context';
import { friendlyError } from './admin-feedback';
import { createRequestFence, isAbortError } from './admin-request';
import { useAdminAuth, useAdminDataProvider } from './auth-context';
import { loadDashboardSections } from './dashboard-sections';
import { orderView } from './order-view';
import type { SupplierWalletStatusTone, SupplierWalletViewModel } from './supplier-wallet';
import { supplierWalletsVnd } from './supplier-wallet-vnd';

export type OperationalAlerts = {
  paidUndeliveredCount: number | null;
  reconcilingCount: number | null;
  outOfStockCount: number | null;
};

/**
 * Orchestrates Dashboard overview data loading (progressive section streaming),
 * system status popover outside-click/Escape handling, supplier wallet sorting,
 * and on-demand recent order detail inspection.
 */
export function useDashboardOverview() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges, updateBadges } = useAdminBadges();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [walletsLoading, setWalletsLoading] = useState(true);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentOrders, setRecentOrders] = useState<AdminOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const detailAbortRef = useRef<AbortController | null>(null);
  const detailFenceRef = useRef(createRequestFence());
  const [paymentMode, setPaymentMode] = useState<string | null>(null);
  const [supplierWallets, setSupplierWallets] = useState<SupplierWalletViewModel[]>([]);
  const [operationalAlerts, setOperationalAlerts] = useState<OperationalAlerts>({
    paidUndeliveredCount: null,
    reconcilingCount: null,
    outOfStockCount: null,
  });
  const [statusDetailsOpen, setStatusDetailsOpen] = useState(false);
  const statusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (statusRef.current && !statusRef.current.contains(e.target as Node)) {
        setStatusDetailsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStatusDetailsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const fetchData = useCallback(
    async (signal?: AbortSignal) => {
      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) controller.abort();
      setIsLoading(true);
      setIsRefreshing(true);
      setOrdersLoading(true);
      setWalletsLoading(true);
      setError(null);
      setOrdersError(null);
      setPaymentMode(null);
      setOperationalAlerts({
        paidUndeliveredCount: null,
        reconcilingCount: null,
        outOfStockCount: null,
      });
      try {
        await loadDashboardSections(dataProvider, {
          signal: controller.signal,
          overview: (data) => {
            setOverview(data);
            setIsLoading(false);
          },
          orders: (data) => {
            setRecentOrders(data.items.map(orderView));
            setOrdersLoading(false);
          },
          paymentHealth: (data) => setPaymentMode(data.mode),
          fulfillmentHealth: (data) =>
            setOperationalAlerts((previous) => ({
              ...previous,
              paidUndeliveredCount:
                typeof data.paidUndeliveredCount === 'number' ? data.paidUndeliveredCount : null,
              reconcilingCount:
                typeof data.purchaseReconciling === 'number' ? data.purchaseReconciling : null,
            })),
          catalogStats: (data) =>
            setOperationalAlerts((previous) => ({ ...previous, outOfStockCount: data.outOfStock })),
          wallets: (data) => {
            const walletErrors = Object.fromEntries(
              Object.entries(data.errors).map(([source, failure]) => [
                source,
                friendlyError(failure),
              ]),
            );
            const views = supplierWalletsVnd({
              sumi: data.sumi,
              canboso: data.canboso?.snapshot ?? null,
              vuavia: data.vuavia?.snapshot ?? null,
              nghienai: data.nghienai?.snapshot ?? null,
              lehai: data.lehai?.snapshot ?? null,
              errors: walletErrors,
            });
            const loaded = [views.sumi, views.canboso, views.vuavia, views.nghienai, views.lehai];
            setSupplierWallets(loaded);
            setWalletsLoading(false);
            updateBadges({
              isLowBalance: loaded.some(
                (wallet) => wallet.threshold?.isBelowThreshold || wallet.isPrimaryZero,
              ),
            });
          },
          error: (section, failure) => {
            if (isAbortError(failure)) return;
            if (handleAuthError(failure)) {
              controller.abort();
              return;
            }
            if (section === 'overview') {
              setError(friendlyError(failure));
              setIsLoading(false);
            }
            if (section === 'orders') {
              setOrdersError(friendlyError(failure));
              setOrdersLoading(false);
            }
          },
        });
      } finally {
        signal?.removeEventListener('abort', abort);
        if (fetchAbortRef.current === controller && !controller.signal.aborted)
          setIsRefreshing(false);
      }
    },
    [dataProvider, handleAuthError, updateBadges],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchData(controller.signal);
    return () => {
      controller.abort();
      fetchAbortRef.current?.abort();
    };
  }, [fetchData]);

  // Sort supplier wallets: prioritize warnings/errors, then alphabetical
  const sortedSupplierWallets = useMemo(() => {
    const toneRank = (tone: SupplierWalletStatusTone) => {
      switch (tone) {
        case 'danger':
          return 0;
        case 'warning':
          return 1;
        case 'neutral':
          return 2;
        case 'success':
          return 3;
        default:
          return 4;
      }
    };
    return [...supplierWallets].sort((a, b) => {
      const diff = toneRank(a.statusTone) - toneRank(b.statusTone);
      if (diff !== 0) return diff;
      return a.supplierName.localeCompare(b.supplierName);
    });
  }, [supplierWallets]);

  const displayedWallets = sortedSupplierWallets.slice(0, 5);
  const hasMoreWallets = sortedSupplierWallets.length > 5;

  const handleSelectOrder = useCallback(
    async (order: AdminOrder) => {
      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;
      const requestId = detailFenceRef.current.next();
      setSelectedOrder({ ...order, detailLoading: true });
      setDrawerOpen(true);
      try {
        const detail = await dataProvider.getOrder(order.id, { signal: controller.signal });
        if (controller.signal.aborted || !detailFenceRef.current.isCurrent(requestId)) return;
        setSelectedOrder((current) => (current?.id === order.id ? orderView(detail) : current));
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        if (!detailFenceRef.current.isCurrent(requestId)) return;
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
    },
    [dataProvider, handleAuthError],
  );

  useEffect(() => {
    return () => detailAbortRef.current?.abort();
  }, []);

  const isWorkerHealthy = overview?.botHealth === 'ONLINE';
  const isPaymentHealthy = paymentMode === 'LIVE';
  const isSystemHealthy = isWorkerHealthy && isPaymentHealthy;
  const hasSystemError = overview?.botHealth === 'OFFLINE' || paymentMode === 'DISABLED';
  const hasSystemWarning =
    !hasSystemError && (overview?.botHealth === 'DEGRADED' || paymentMode === 'TEST');

  const activeWallets = supplierWallets.filter((w) => w.configured);
  const lowBalanceWallets = activeWallets.filter(
    (w) => w.threshold?.isBelowThreshold || w.isPrimaryZero,
  );
  const errorWallets = activeWallets.filter((w) => w.statusTone === 'danger');

  const walletAlertSummary =
    lowBalanceWallets.length > 0 && errorWallets.length > 0
      ? `${lowBalanceWallets.length} ví sắp hết tiền, ${errorWallets.length} ví lỗi kết nối`
      : lowBalanceWallets.length > 0
        ? `${lowBalanceWallets.length} ví sắp hết tiền (${lowBalanceWallets.map((w) => w.supplierName).join(', ')})`
        : errorWallets.length > 0
          ? `${errorWallets.length} ví lỗi kết nối (${errorWallets.map((w) => w.supplierName).join(', ')})`
          : null;

  return {
    isLoading,
    error,
    isRefreshing,
    ordersLoading,
    ordersError,
    walletsLoading,
    overview,
    recentOrders,
    selectedOrder,
    drawerOpen,
    setDrawerOpen,
    paymentMode,
    supplierWallets,
    displayedWallets,
    hasMoreWallets,
    operationalAlerts,
    walletAlertSummary,
    statusDetailsOpen,
    setStatusDetailsOpen,
    statusRef,
    isSystemHealthy,
    hasSystemError,
    hasSystemWarning,
    fetchData,
    handleSelectOrder,
    refreshBadges,
  };
}
