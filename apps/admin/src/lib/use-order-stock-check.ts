'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminOrder, AdminProduct } from '@/types/dashboard-view';
import type { AdminDataProvider } from './admin-data-provider';
import { AdminApiError } from './admin-errors';
import { friendlyError } from './admin-feedback';
import { pollCatalogSyncRun } from './catalog-sync-poll';
import { productView } from './product-view';

interface UseOrderStockCheckOptions {
  order: AdminOrder | null;
  isOpen: boolean;
  userRole: string | undefined;
  dataProvider: AdminDataProvider;
  handleAuthError: (err: unknown) => boolean;
}

/**
 * Handles on-demand catalog product stock lookup and owner-initiated live sync polling for OrderDetailDrawer.
 */
export function useOrderStockCheck({
  order,
  isOpen,
  userRole,
  dataProvider,
  handleAuthError,
}: UseOrderStockCheckOptions) {
  const [stockPanelOpen, setStockPanelOpen] = useState(false);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockSyncing, setStockSyncing] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockResult, setStockResult] = useState<{
    product: AdminProduct;
    supplierExternalId: string | null;
  } | null>(null);

  const stockRequestRef = useRef<AbortController | null>(null);
  const stockSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    stockRequestRef.current?.abort();
    stockRequestRef.current = null;
    setStockPanelOpen(false);
    setStockLoading(false);
    setStockSyncing(false);
    setStockError(null);
    setStockResult(null);
  }, [order?.id, isOpen]);

  useEffect(() => () => stockRequestRef.current?.abort(), []);

  const handleCheckStock = useCallback(async () => {
    if (!order) return;
    setStockPanelOpen(true);
    setStockError(null);
    if (!order.storeProductId) {
      setStockResult(null);
      setStockError('Đơn hàng không gắn mã sản phẩm để tra cứu tồn kho.');
      return;
    }

    stockRequestRef.current?.abort();
    const controller = new AbortController();
    stockRequestRef.current = controller;
    setStockLoading(true);
    try {
      const dto = await dataProvider.getCatalogProduct(order.storeProductId, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setStockResult({
        product: productView(dto),
        supplierExternalId: dto.supplier?.externalId ?? null,
      });
      setTimeout(() => {
        stockSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (handleAuthError(err)) return;
      setStockError(friendlyError(err));
    } finally {
      if (stockRequestRef.current === controller) {
        setStockLoading(false);
      }
    }
  }, [order, dataProvider, handleAuthError]);

  const handleLiveSyncStock = useCallback(async () => {
    if (!order?.storeProductId || !stockResult?.supplierExternalId || userRole !== 'OWNER') {
      return;
    }
    stockRequestRef.current?.abort();
    const controller = new AbortController();
    stockRequestRef.current = controller;
    setStockSyncing(true);
    setStockError(null);
    try {
      let runId: string | null = null;
      try {
        const started = await dataProvider.triggerCatalogSync(
          { kind: 'PRODUCT', productId: stockResult.supplierExternalId },
          { signal: controller.signal },
        );
        runId = started.id;
      } catch (err: unknown) {
        if (err instanceof AdminApiError && err.code === 'SYNC_ALREADY_RUNNING') {
          const runs = await dataProvider.getCatalogSyncRuns({ signal: controller.signal });
          const running = runs.find((r) => r.status === 'RUNNING');
          runId = running?.id ?? null;
        } else {
          throw err;
        }
      }

      if (runId) {
        const finalRun = await pollCatalogSyncRun({
          read: (sig) => dataProvider.getCatalogSyncRun(runId!, { signal: sig }),
          onProgress: () => undefined,
          signal: controller.signal,
          timeoutMs: 60_000,
        });
        if (finalRun.status === 'FAILED') {
          setStockError('Đồng bộ tồn kho từ nguồn thất bại. Vui lòng thử lại sau.');
        }
      }

      const refreshed = await dataProvider.getCatalogProduct(order.storeProductId, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setStockResult({
          product: productView(refreshed),
          supplierExternalId: refreshed.supplier?.externalId ?? stockResult.supplierExternalId,
        });
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (handleAuthError(err)) return;
      setStockError(friendlyError(err));
    } finally {
      if (stockRequestRef.current === controller) {
        setStockSyncing(false);
      }
    }
  }, [
    order?.storeProductId,
    stockResult?.supplierExternalId,
    userRole,
    dataProvider,
    handleAuthError,
  ]);

  return {
    stockPanelOpen,
    stockLoading,
    stockSyncing,
    stockError,
    stockResult,
    stockSectionRef,
    handleCheckStock,
    handleLiveSyncStock,
  };
}
