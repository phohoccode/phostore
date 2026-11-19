'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

import { formatDateTimeVi } from '@/lib/formatters';
import type { AdminProduct, CatalogSyncInfo } from '@/types/dashboard-view';
import type { useAdminDataProvider } from '@/lib/auth-context';
import type { useAdminBadges } from '@/lib/admin-badges-context';

import type { SupplierFilter } from '@/lib/catalog-query';
import { syncCatalogSuppliers } from '@/lib/catalog-supplier-sync';

import type { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';
import { pollCatalogSyncRun } from '@/lib/catalog-sync-poll';

import type { CatalogSupplierId } from '@sumistore/contracts';

import type { ProductSupplierHealthMap } from '@/components/products/types';
import type { useProductsData } from '@/lib/use-products-data';
export function useProductSync(options: {
  supplierFilter: SupplierFilter;
  ready: boolean;
  products: AdminProduct[];
  dataProvider: ReturnType<typeof useAdminDataProvider>;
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
  const syncStartingRef = useRef(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const stockAbortRef = useRef<AbortController | null>(null);
  const currentScopeRef = useRef(supplierFilter);
  currentScopeRef.current = supplierFilter;
  const healthSeqRef = useRef(0);
  // Health updates never replace an in-flight sync result or another supplier's status.
  const refreshHealth = useCallback(
    async (targetSupplier: SupplierFilter = currentScopeRef.current, signal?: AbortSignal) => {
      const seq = ++healthSeqRef.current;
      const suppliers: CatalogSupplierId[] =
        targetSupplier === 'ALL' ? await dataProvider.getCatalogSupplierIds() : [targetSupplier];
      const results = await Promise.allSettled(
        suppliers.map((id) => dataProvider.getCatalogSupplierHealth(id, { signal })),
      );
      if (signal?.aborted || seq !== healthSeqRef.current) return;
      const errors: Partial<Record<CatalogSupplierId, string>> = {};
      results.forEach((result, index) => {
        const id = suppliers[index];
        if (result.status === 'fulfilled') {
          setSupplierHealthMap((prev) => ({ ...prev, [id]: result.value }));
        } else {
          handleAuthError(result.reason);
          errors[id] = friendlyError(result.reason);
        }
      });
      if (syncStartingRef.current || targetSupplier !== currentScopeRef.current) return;
      const health = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      );
      const latest =
        health
          .map((h) => h.fetchedAt)
          .filter((v): v is string => Boolean(v))
          .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
      setSyncInfo((prev) => ({
        ...prev,
        lastSyncedAt: latest,
        status:
          Object.keys(errors).length || health.some((h) => h.errorCode)
            ? 'failed'
            : health.some((h) => h.freshness === 'STALE')
              ? 'stale'
              : health.length === suppliers.length && health.every((h) => h.freshness === 'FRESH')
                ? 'success'
                : 'idle',
        message: latest
          ? `Đồng bộ gần nhất: ${formatDateTimeVi(latest)}`
          : 'Chưa có bản ghi đồng bộ.',
      }));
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
    return () => {
      syncAbortRef.current?.abort();
      stockAbortRef.current?.abort();
      syncAbortRef.current = null;
      stockAbortRef.current = null;
      healthSeqRef.current += 1;
    };
  }, [supplierFilter]);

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
    if (syncStartingRef.current || stockAbortRef.current) return;
    syncStartingRef.current = true;
    setIsSyncing(true);
    setSyncInfo((prev) => ({ ...prev, status: 'running', message: 'Đang đồng bộ nguồn hàng...' }));
    const controller = new AbortController();
    syncAbortRef.current = controller;
    const toastId = notifications.pending('catalogSync', 'Đang đồng bộ nguồn hàng...');
    const suppliers: CatalogSupplierId[] =
      supplierFilter === 'ALL' ? await dataProvider.getCatalogSupplierIds() : [supplierFilter];
    try {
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
            message: `${id === 'canboso' ? 'CanBoSo' : id === 'vuavia' ? 'Vuavia' : 'SumiStore'}: Trang ${run.pages}, ${run.productsSeen} sản phẩm.`,
          }));
        },
      });
      controller.signal.throwIfAborted();
      const succeeded = results.filter((r) => r.ok);
      const errors = results.flatMap((r) =>
        r.ok
          ? []
          : [
              `${r.supplierId === 'canboso' ? 'CanBoSo' : r.supplierId === 'vuavia' ? 'Vuavia' : 'SumiStore'}: ${friendlyError(r.error, 'catalogSync')}`,
            ],
      );
      const message = [
        succeeded.length
          ? `Đã đồng bộ: ${succeeded.map((r) => (r.supplierId === 'canboso' ? 'CanBoSo' : r.supplierId === 'vuavia' ? 'Vuavia' : 'SumiStore')).join(', ')}.`
          : '',
        ...errors,
      ]
        .filter(Boolean)
        .join(' ');
      if (!errors.length) notifications.success('catalogSync', message, toastId);
      else {
        notifications.dismiss(toastId);
        if (succeeded.length) notifications.warning('Đồng bộ hoàn tất một phần', message);
        else notifications.warning('Không thể đồng bộ nguồn hàng', message);
        results.forEach((r) => {
          if (!r.ok) handleAuthError(r.error);
        });
      }
      setSyncInfo((prev) => ({
        ...prev,
        status: errors.length ? (succeeded.length ? 'stale' : 'failed') : 'success',
        message,
      }));
      await refreshCurrentCatalog(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) notifications.dismiss(toastId);
      else {
        handleAuthError(error);
        notifications.error(error, 'catalogSync', toastId);
      }
    } finally {
      if (syncAbortRef.current === controller) {
        syncStartingRef.current = false;
        syncAbortRef.current = null;
        if (!controller.signal.aborted) setIsSyncing(false);
      }
    }
  };

  // Native suppliers refresh their own snapshots; only SumiStore uses a legacy source ID.
  const handleCheckStock = async (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product || stockAbortRef.current || syncStartingRef.current) return;
    const controller = new AbortController();
    stockAbortRef.current = controller;
    setCheckingStockId(productId);
    try {
      if (product.supplierId === 'canboso' || product.supplierId === 'vuavia') {
        const [result] = await syncCatalogSuppliers({
          provider: dataProvider,
          suppliers: [product.supplierId],
          health: supplierHealthMap,
          signal: controller.signal,
          onProgress: () => {},
        });
        if (!result.ok) throw result.error;
      } else {
        if (!product.supplier?.externalId)
          throw new Error('Sản phẩm chưa có mã định danh từ nguồn hàng.');
        const started = await dataProvider.triggerCatalogSync(
          { kind: 'PRODUCT', productId: product.supplier.externalId },
          { signal: controller.signal },
        );
        const run = await pollCatalogSyncRun({
          signal: controller.signal,
          read: (signal) => dataProvider.getCatalogSyncRun(started.id, { signal }),
          onProgress: () => {},
        });
        if (run.status !== 'SUCCEEDED') throw new Error('Kiểm tra tồn kho thất bại.');
      }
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
