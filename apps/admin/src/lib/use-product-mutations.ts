'use client';

import { useState, useRef } from 'react';

import { formatCurrencyVnd } from '@/lib/formatters';
import type { AdminProduct } from '@/types/dashboard-view';
import type { useAdminDataProvider } from '@/lib/auth-context';

import { productView } from '@/lib/product-view';
import { AdminConflictError } from '@/lib/admin-data-provider';
import type { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';

import type { ProductSaveInput } from '@/components/products/types';
import type { useProductsData } from '@/lib/use-products-data';
import type { useProductDrawer } from './use-product-drawer';
import { createProductMutationLock } from './product-operation-guards';
export function useProductMutations(options: {
  products: AdminProduct[];
  setProducts: ReturnType<typeof useProductsData>['setProducts'];
  setMetadataError: ReturnType<typeof useProductsData>['setMetadataError'];
  dataProvider: ReturnType<typeof useAdminDataProvider>;
  handleAuthError: (error: unknown) => boolean;
  notifications: ReturnType<typeof useNotifications>;
  fetchProducts: ReturnType<typeof useProductsData>['fetchProducts'];
  refreshProductStats: ReturnType<typeof useProductsData>['refreshProductStats'];
  drawer: ReturnType<typeof useProductDrawer>;
}) {
  const {
    products,
    setProducts,
    setMetadataError,
    dataProvider,
    handleAuthError,
    notifications,
    fetchProducts,
    refreshProductStats,
    drawer,
  } = options;
  const { selectedProduct, setSelectedProduct, setConflictError } = drawer;
  const [isSaving, setIsSaving] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const mutationLocks = useRef(createProductMutationLock());
  const latestRefreshRef = useRef({ fetchProducts, refreshProductStats });
  latestRefreshRef.current = { fetchProducts, refreshProductStats };
  // Toggle status
  const handleToggleStatus = async (productId: string) => {
    const target = products.find((p) => p.id === productId);
    if (!target || !target.version) return;

    if (
      !target.isPublished &&
      (target.salePriceVnd === null ||
        target.salePriceVnd <= 0 ||
        target.isPriceConfigured === false)
    ) {
      notifications.info('Chưa thể bật bán sản phẩm', 'Hãy đặt giá bán hợp lệ trước khi bật.');
      return;
    }

    const nextPublished = !target.isPublished;
    if (!mutationLocks.current.acquire(productId)) return;
    setMutatingId(productId);
    try {
      const updated = await dataProvider.updateCatalogProduct(productId, {
        version: target.version,
        isPublished: nextPublished,
      });
      setProducts((prev) => prev.map((p) => (p.id === productId ? productView(updated) : p)));
      await latestRefreshRef.current
        .refreshProductStats()
        .catch(() => setMetadataError('Đã lưu nhưng chưa tải lại được thống kê.'));
      void latestRefreshRef.current.fetchProducts();
      notifications.success('productPublish', updated.isPublished ? undefined : 'disabled');
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      notifications.error(err, 'productPublish');
    } finally {
      mutationLocks.current.release(productId);
      setMutatingId(null);
    }
  };

  // Save changes from Drawer (with version & 409 conflict detection)
  const handleSaveProduct = async (productId: string, data: ProductSaveInput) => {
    if (!mutationLocks.current.acquire(productId)) throw new Error('MUTATION_IN_PROGRESS');
    setIsSaving(true);
    const isCurrent = drawer.captureSession();
    setConflictError(null);

    const target = products.find((p) => p.id === productId);
    const productVersion = data.version ?? target?.version;
    const originalPublished =
      selectedProduct?.id === productId ? selectedProduct.isPublished : target?.isPublished;

    try {
      if (!productVersion) throw new Error('PRODUCT_VERSION_REQUIRED');
      const updated = await dataProvider.updateCatalogProduct(productId, {
        version: productVersion,
        title: data.customTitle,
        description: data.description,
        salePriceVnd: data.salePriceVnd,
        // Only send a publish mutation when the operator actually changed
        // the publish toggle. Re-saving price/text on an already published
        // product must not re-run the activation gate just because supplier
        // freshness changed between reads.
        ...(data.status !== undefined && (data.status === 'ACTIVE') !== originalPublished
          ? { isPublished: data.status === 'ACTIVE' }
          : {}),
      });

      setProducts((prev) => prev.map((p) => (p.id === productId ? productView(updated) : p)));
      await latestRefreshRef.current
        .refreshProductStats()
        .catch(() => setMetadataError('Đã lưu nhưng chưa tải lại được thống kê.'));

      notifications.success(
        'productSave',
        data.salePriceVnd !== null
          ? `Giá bán ${formatCurrencyVnd(data.salePriceVnd)} đã được lưu.`
          : undefined,
      );

      void latestRefreshRef.current.fetchProducts();
      if (isCurrent()) drawer.closeDrawer();
    } catch (err: unknown) {
      if (isCurrent() && err instanceof AdminConflictError) {
        setConflictError(friendlyError(err, 'productSave'));
      }
      if (!handleAuthError(err)) notifications.error(err, 'productSave');
      throw err;
    } finally {
      mutationLocks.current.release(productId);
      setIsSaving(false);
    }
  };

  const handleImageUpdated = (
    productId: string,
    newImageUrl: string | null,
    newVersion: number,
  ) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, websiteImageUrl: newImageUrl, version: newVersion } : p,
      ),
    );
    setSelectedProduct((prev) =>
      prev && prev.id === productId
        ? { ...prev, websiteImageUrl: newImageUrl, version: newVersion }
        : prev,
    );
  };

  return { isSaving, mutatingId, handleToggleStatus, handleSaveProduct, handleImageUpdated };
}
