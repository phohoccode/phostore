'use client';

import { SYNC_STATE_META } from '@/lib/formatters';

import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useProductsQuery } from '@/lib/use-products-query';

import { useNotifications } from '@/lib/notifications';

import { useProductsData } from '@/lib/use-products-data';
import { useProductDrawer } from './use-product-drawer';
import { useProductSync } from './use-product-sync';
import { useProductMutations } from './use-product-mutations';
export function useProductsController() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges } = useAdminBadges();
  const notifications = useNotifications();
  const query = useProductsQuery();
  const data = useProductsData({
    query: query.query,
    ready: query.ready,
    dataProvider,
    handleAuthError,
    updateQuery: query.update,
  });
  const drawer = useProductDrawer({ dataProvider, handleAuthError, setProducts: data.setProducts });
  const sync = useProductSync({
    supplierFilter: query.supplierFilter,
    ready: query.ready,
    products: data.products,
    dataProvider,
    handleAuthError,
    notifications,
    refreshBadges,
    fetchProducts: data.fetchProducts,
    refreshProductStats: data.refreshProductStats,
    refreshCategories: data.refreshCategories,
  });
  const mutations = useProductMutations({
    products: data.products,
    setProducts: data.setProducts,
    setMetadataError: data.setMetadataError,
    dataProvider,
    handleAuthError,
    notifications,
    fetchProducts: data.fetchProducts,
    refreshProductStats: data.refreshProductStats,
    drawer,
  });
  return {
    ...query,
    ...data,
    ...drawer,
    ...sync,
    ...mutations,
    resetFilters: query.reset,
    sortedProducts: data.products,
    totalProducts: data.scopedStats?.total ?? null,
    activeProducts: data.scopedStats?.active ?? null,
    inStockProducts: data.scopedStats?.inStock ?? null,
    outOfStockProducts: data.scopedStats?.outOfStock ?? null,
    attentionProducts: data.scopedStats?.attention ?? null,
    syncMeta: SYNC_STATE_META[sync.syncInfo.status],
    totalPages: Math.ceil(data.totalCount / query.limit) || 1,
  };
}
