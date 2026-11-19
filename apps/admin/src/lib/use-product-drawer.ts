'use client';

import { useEffect, useRef, useState } from 'react';
import type { AdminProduct } from '@/types/dashboard-view';
import type { ProductListProps } from '@/components/products/types';
import type { CatalogDataProvider } from './admin-data/catalog';
import type { useProductsData } from './use-products-data';
import { productView } from './product-view';
import { createProductSession } from './product-operation-guards';

export function useProductDrawer(options: {
  dataProvider: Pick<CatalogDataProvider, 'getCatalogProduct'>;
  handleAuthError: (error: unknown) => boolean;
  setProducts: ReturnType<typeof useProductsData>['setProducts'];
}) {
  const [selectedProduct, setSelectedProduct] = useState<AdminProduct | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isRefetchingProduct, setIsRefetchingProduct] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const session = useRef(createProductSession());
  const request = useRef<AbortController | null>(null);
  const invalidate = () => {
    session.current.invalidate();
    request.current?.abort();
  };
  useEffect(() => () => invalidate(), []);

  const captureSession = () => {
    return session.current.capture();
  };
  const closeDrawer = () => {
    invalidate();
    setDrawerOpen(false);
    setSelectedProduct(null);
    setConflictError(null);
    setIsRefetchingProduct(false);
  };
  const openEditDrawer = (product: AdminProduct) => {
    invalidate();
    setSelectedProduct(product);
    setConflictError(null);
    setIsRefetchingProduct(false);
    setDrawerOpen(true);
  };
  const handleRowClick: ProductListProps['handleRowClick'] = (event, product) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-interactive="true"]')) return;
    openEditDrawer(product);
  };
  const refetchLatest = async () => {
    if (!selectedProduct) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const isSessionCurrent = captureSession();
    const isCurrent = () => isSessionCurrent() && !controller.signal.aborted;
    setIsRefetchingProduct(true);
    try {
      const latest = productView(
        await options.dataProvider.getCatalogProduct(selectedProduct.id, {
          signal: controller.signal,
        }),
      );
      if (!isCurrent()) return;
      setSelectedProduct(latest);
      options.setProducts((products) => products.map((p) => (p.id === latest.id ? latest : p)));
      setConflictError(null);
    } catch (error) {
      if (isCurrent() && !options.handleAuthError(error)) {
        setConflictError('Không thể tải lại sản phẩm. Vui lòng thử lại.');
      }
    } finally {
      if (isCurrent()) setIsRefetchingProduct(false);
    }
  };
  return {
    selectedProduct,
    setSelectedProduct,
    drawerOpen,
    isRefetchingProduct,
    conflictError,
    setConflictError,
    captureSession,
    closeDrawer,
    openEditDrawer,
    handleRowClick,
    refetchLatest,
  };
}
