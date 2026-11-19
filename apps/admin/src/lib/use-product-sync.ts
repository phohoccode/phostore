'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

import type { AdminProduct, CatalogSyncInfo } from '@/types/dashboard-view';
import type { AdminDataProvider } from '@/lib/admin-data-provider';
import type { useAdminBadges } from '@/lib/admin-badges-context';

import { syncCatalogSuppliers, syncCatalogProductStock } from '@/lib/catalog-supplier-sync';
import {
  catalogSyncSuppliersForScope,
  readCatalogSyncHealth,
  catalogSyncProgressMessage,
  summarizeCatalogSync,
  type CatalogSyncScope,
} from '@/lib/catalog-sync-state';

import type { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';

import type { ProductSupplierHealthMap } from '@/components/products/types';
import type { useProductsData } from '@/lib/use-products-data';
export function useProductSync(options: {
  supplierFilter: CatalogSyncScope;
  ready: boolean;
  products: AdminProduct[];
  dataProvider: Pick<
    AdminDataProvider,
    | 'getCatalogSupplierIds'
    | 'getCatalogSupplierHealth'
    | 'syncCatalogSupplier'
    | 'getCatalogSyncRun'
    | 'triggerCatalogSync'
  >;
  handleAuthError: (error: unknown) => boolean;
  notifications: ReturnType<typeof useNotifications>;
  refreshBadges: ReturnType<typeof useAdminBadges>['refreshBadges'];
  fetchProducts: ReturnType<typeof useProductsData>['fetchProducts'];
  refreshProductStats: ReturnType<typeof useProductsData>['refreshProductStats'];
  refreshCategories: ReturnType<typeof useProductsData>['refreshCategories'];
}) {
  const {
    supplierFilter,
    ready,
    products,
    dataProvider,
    handleAuthError,
    notifications,
    refreshBadges,
    fetchProducts,
    refreshProductStats,
    refreshCategories,
  } = options;
  const [syncInfo, setSyncInfo] = useState<CatalogSyncInfo>({
    status: 'idle',
    lastSyncedAt: null,
    totalItems: 0,
    activeItems: 0,
    outOfStockItems: 0,
    attentionItems: 0,
    message: 'Chưa chạy đồng bộ danh mục trong phiên này.',
  });

  const [checkingStockId, setCheckingStockId] = useState<string | null>(null);
  // Unified supplier health tracking
  const [supplierHealthMap, setSupplierHealthMap] = useState<ProductSupplierHealthMap>({});

  const syncAbortRef = useRef<AbortController | null>(null);
  const dismissPendingRef = useRef<(() => void) | null>(null);
  const syncStartingRef = useRef(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const stockAbortRef = useRef<AbortController | null>(null);
  const currentScopeRef = useRef(supplierFilter);
  currentScopeRef.current = supplierFilter;
  const healthSeqRef = useRef(0);
  // Health updates never replace an in-flight sync result or another supplier's status.
  const refreshHealth = useCallback(
    async (targetSupplier: CatalogSyncScope = currentScopeRef.current, signal?: AbortSignal) => {
      const seq = ++healthSeqRef.current;
      const isCurrent = () => !signal?.aborted && seq === healthSeqRef.current;
      try {
        const result = await readCatalogSyncHealth(dataProvider, targetSupplier, signal);
        if (!isCurrent()) return;
        setSupplierHealthMap((prev) => ({ ...prev, ...result.healthMap }));
        result.errors.forEach(handleAuthError);
        if (!syncStartingRef.current && targetSupplier === currentScopeRef.current)
          setSyncInfo((prev) => ({ ...prev, ...result.summary }));
      } catch (error) {
        if (!isCurrent()) return;
        handleAuthError(error);
        if (!syncStartingRef.current && targetSupplier === currentScopeRef.current)
          setSyncInfo((prev) => ({
            ...prev,
            status: 'failed',
            message: friendlyError(error, 'catalogSync'),
          }));
      }
    },
    [dataProvider, handleAuthError],
  );

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    void refreshHealth(supplierFilter, controller.signal);
    return () => controller.abort();
  }, [ready, refreshHealth, supplierFilter]);

  // Changing supplier starts a new scope; old completions must not release its locks.
  useEffect(() => {
    setIsSyncing(false);
    setCheckingStockId(null);
    syncStartingRef.current = false;
    setSyncInfo((prev) => ({
      ...prev,
      status: 'idle',
      lastSyncedAt: null,
      message: 'Đang kiểm tra trạng thái đồng bộ.',
    }));
    return () => {
      dismissPendingRef.current?.();
      dismissPendingRef.current = null;
      syncAbortRef.current?.abort();
      stockAbortRef.current?.abort();
      syncAbortRef.current = null;
      stockAbortRef.current = null;
      healthSeqRef.current += 1;
    };
  }, [supplierFilter, ready]);

  const latestRefreshRef = useRef({
    fetchProducts,
    refreshProductStats,
    refreshHealth,
    refreshCategories,
  });
  latestRefreshRef.current = {
    fetchProducts,
    refreshProductStats,
    refreshHealth,
    refreshCategories,
  };
  const refreshCurrentCatalog = async (signal?: AbortSignal) => {
    const latest = latestRefreshRef.current;
    await Promise.allSettled([
      latest.fetchProducts(signal),
      latest.refreshProductStats(signal),
      latest.refreshCategories(signal),
      latest.refreshHealth(currentScopeRef.current, signal),
    ]);
    if (!signal?.aborted) void refreshBadges({ force: true });
  };

  const handleTriggerSync = async () => {
    if (!ready || syncStartingRef.current || stockAbortRef.current) return;
    healthSeqRef.current += 1;
    syncStartingRef.current = true;
    setIsSyncing(true);
    setSyncInfo((prev) => ({ ...prev, status: 'running', message: 'Đang đồng bộ nguồn hàng...' }));
    const controller = new AbortController();
    syncAbortRef.current = controller;
    const toastId = notifications.pending('catalogSync', 'Đang đồng bộ nguồn hàng...');
    dismissPendingRef.current = () => notifications.dismiss(toastId);
    try {
      const suppliers = await catalogSyncSuppliersForScope(
        dataProvider,
        supplierFilter,
        controller.signal,
      );
      const results = await syncCatalogSuppliers({
        provider: dataProvider,
        suppliers,
        health: supplierHealthMap,
        signal: controller.signal,
        onProgress: (id, run) => {
          if (controller.signal.aborted) return;
          setSyncInfo((prev) => ({
            ...prev,
            status: 'running',
            message: catalogSyncProgressMessage(id, run),
          }));
        },
      });
      controller.signal.throwIfAborted();
      const summary = summarizeCatalogSync(results);
      dismissPendingRef.current = null;
      if (summary.status === 'success')
        notifications.success('catalogSync', summary.message, toastId);
      else {
        notifications.dismiss(toastId);
        notifications.warning(
          summary.succeededCount ? 'Đồng bộ hoàn tất một phần' : 'Không thể đồng bộ nguồn hàng',
          summary.message,
        );
        summary.errors.forEach(handleAuthError);
      }
      setSyncInfo((prev) => ({ ...prev, status: summary.status, message: summary.message }));
      await refreshCurrentCatalog(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) notifications.dismiss(toastId);
      else {
        handleAuthError(error);
        notifications.error(error, 'catalogSync', toastId);
        setSyncInfo((prev) => ({
          ...prev,
          status: 'failed',
          message: friendlyError(error, 'catalogSync'),
        }));
      }
    } finally {
      if (syncAbortRef.current === controller) {
        dismissPendingRef.current = null;
        syncStartingRef.current = false;
        syncAbortRef.current = null;
        if (!controller.signal.aborted) setIsSyncing(false);
      }
    }
  };

  const handleCheckStock = async (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!ready || !product || stockAbortRef.current || syncStartingRef.current) return;
    const controller = new AbortController();
    stockAbortRef.current = controller;
    setCheckingStockId(productId);
    try {
      await syncCatalogProductStock({
        product,
        provider: dataProvider,
        health: supplierHealthMap,
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      notifications.info('Đã kiểm tra tồn kho', 'Dữ liệu tồn kho từ nguồn hàng đã được cập nhật.');
      await refreshCurrentCatalog(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted && !handleAuthError(error))
        notifications.error(error, 'stockCheck');
    } finally {
      if (stockAbortRef.current === controller) {
        stockAbortRef.current = null;
        if (!controller.signal.aborted) setCheckingStockId(null);
      }
    }
  };

  return {
    syncInfo,
    checkingStockId,
    isSyncing,
    refreshCurrentCatalog,
    handleTriggerSync,
    handleCheckStock,
  };
}
