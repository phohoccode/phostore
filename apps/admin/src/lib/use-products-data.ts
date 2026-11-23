'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import type { AdminProduct } from '@/types/dashboard-view';
import type { CatalogCategory } from './admin-data-provider';
import type {
  ProductsDataOptions,
  ProductsStats,
  ProductsViewMode,
} from '@/components/products/types';
import { productView } from './product-view';
import { friendlyError } from './admin-feedback';

export function useProductsData(options: ProductsDataOptions) {
  const { ready, dataProvider, handleAuthError, updateQuery } = options;
  const {
    page,
    limit,
    search: debouncedSearch,
    category: selectedCategory,
    status: statusFilter,
    supplier: supplierFilter,
    sort: sortField,
  } = options.query;
  const [viewMode, setViewMode] = useState<ProductsViewMode>('LOADING');
  const [isTableLoading, setIsTableLoading] = useState(false);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [productStats, setProductStats] = useState<ProductsStats | null>(null);
  const [categoriesList, setCategoriesList] = useState<CatalogCategory[]>([]);

  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [productsError, setProductsError] = useState<string | null>(null);

  const hasLoadedProductsRef = useRef(false);
  const statsSeqRef = useRef(0);
  const [loadedQueryKey, setLoadedQueryKey] = useState('');
  const [loadedStatsKey, setLoadedStatsKey] = useState('');
  const scopeKey = JSON.stringify([supplierFilter, debouncedSearch.trim(), selectedCategory]);
  const currentStatsKeyRef = useRef(scopeKey);
  currentStatsKeyRef.current = scopeKey;
  const activeRequestSeqRef = useRef(0);
  const fetchProductsAbortRef = useRef<AbortController | null>(null);
  const categoriesSeqRef = useRef(0);
  const categorySupplierRef = useRef(supplierFilter);
  categorySupplierRef.current = supplierFilter;

  // Reload after sync as well as supplier changes; ignore previous scope's reads.
  const refreshCategories = useCallback(async (signal?: AbortSignal) => {
    const sequence = ++categoriesSeqRef.current;
    const supplierParam = supplierFilter === 'ALL' ? undefined : supplierFilter;
    try {
      const cats = await dataProvider.getCatalogCategories(
        supplierParam ? { supplierId: supplierParam } : undefined, { signal },
      );
      if (signal?.aborted || sequence !== categoriesSeqRef.current || categorySupplierRef.current !== supplierFilter) return;
      setCategoriesList(cats);
      setMetadataError(null);
    } catch (err) {
      if (signal?.aborted || sequence !== categoriesSeqRef.current || categorySupplierRef.current !== supplierFilter) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      handleAuthError(err);
      setMetadataError('Không thể tải danh mục phân loại. Tải lại trang để thử lại.');
    }
  }, [dataProvider, supplierFilter, handleAuthError]);
  useEffect(() => {
    if (!ready) return;
    setCategoriesList([]);
    const controller = new AbortController();
    void refreshCategories(controller.signal);
    return () => {
      controller.abort();
    };
  }, [refreshCategories, ready]);

  // Product stats depend only on scope: supplierFilter, debouncedSearch, selectedCategory (NO status)
  const refreshProductStats = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++statsSeqRef.current;
      try {
        const stats = await dataProvider.getCatalogProductStats(
          {
            supplierId: supplierFilter === 'ALL' ? undefined : supplierFilter,
            search: debouncedSearch.trim() || undefined,
            categoryGroupId: selectedCategory === 'ALL' ? undefined : selectedCategory,
          },
          { signal },
        );
        if (
          signal?.aborted ||
          seq !== statsSeqRef.current ||
          scopeKey !== currentStatsKeyRef.current
        )
          return null;
        setProductStats(stats);
        setLoadedStatsKey(scopeKey);
        return stats;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return null;
        if (handleAuthError(err)) return null;
        throw err;
      }
    },
    [dataProvider, supplierFilter, debouncedSearch, selectedCategory, scopeKey, handleAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    if (ready)
      refreshProductStats(controller.signal).catch(() =>
        setMetadataError('Không thể tải thống kê sản phẩm. Vui lòng làm mới.'),
      );
    return () => {
      controller.abort();
    };
  }, [ready, refreshProductStats]);

  // Load products from data provider
  const fetchProducts = useCallback(
    async (signal?: AbortSignal) => {
      if (!ready) return;
      const currentSeq = ++activeRequestSeqRef.current;
      fetchProductsAbortRef.current?.abort();
      const controller = new AbortController();
      fetchProductsAbortRef.current = controller;

      if (signal?.aborted) controller.abort();
      signal?.addEventListener('abort', () => controller.abort(), { once: true });

      if (!hasLoadedProductsRef.current) {
        setViewMode('LOADING');
      } else {
        setIsTableLoading(true);
      }

      try {
        const res = await dataProvider.getCatalogProducts(
          {
            page,
            limit,
            search: debouncedSearch.trim() || undefined,
            categoryGroupId: selectedCategory === 'ALL' ? undefined : selectedCategory,
            status: statusFilter === 'ALL' ? undefined : statusFilter,
            sort: sortField,
            supplierId: supplierFilter === 'ALL' ? undefined : supplierFilter,
          },
          { signal: controller.signal },
        );

        if (controller.signal.aborted || currentSeq !== activeRequestSeqRef.current) return;

        // Transform CatalogProductDto to AdminProduct
        const mapped = res.items.map(productView);

        if (page > Math.max(1, Math.ceil(res.total / limit))) {
          updateQuery({ page: Math.max(1, Math.ceil(res.total / limit)) });
          return;
        }
        setProducts(mapped);
        setLoadedQueryKey(
          JSON.stringify([
            page,
            limit,
            debouncedSearch.trim(),
            selectedCategory,
            statusFilter,
            sortField,
            supplierFilter,
          ]),
        );
        setProductsError(null);
        setTotalCount(res.total);
        hasLoadedProductsRef.current = true;
        setIsTableLoading(false);

        if (
          res.total === 0 &&
          !debouncedSearch &&
          selectedCategory === 'ALL' &&
          statusFilter === 'ALL' &&
          supplierFilter === 'ALL'
        ) {
          setViewMode('EMPTY');
        } else {
          setViewMode('NORMAL');
        }
        return true;
      } catch (err: unknown) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError'))
          return;
        if (currentSeq !== activeRequestSeqRef.current) return;
        if (handleAuthError(err)) return;
        setIsTableLoading(false);
        setProductsError(friendlyError(err));
        setViewMode('ERROR');
        return false;
      }
    },
    [
      dataProvider,
      ready,
      page,
      limit,
      debouncedSearch,
      selectedCategory,
      statusFilter,
      sortField,
      supplierFilter,
      handleAuthError,
      updateQuery,
    ],
  );

  // Trigger fetchProducts when query key changes
  const queryKey = JSON.stringify([
    page,
    limit,
    debouncedSearch.trim(),
    selectedCategory,
    statusFilter,
    sortField,
    supplierFilter,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    if (ready) void fetchProducts(controller.signal);
    return () => {
      controller.abort();
    };
  }, [ready, fetchProducts, queryKey]);

  const scopedStats = loadedStatsKey === scopeKey ? productStats : null;
  // The fetched key uses the same tuple as the request. Comparing it with the
  // query object would never match and kept the table skeleton visible forever.
  const tableLoading = isTableLoading || loadedQueryKey !== queryKey;

  useEffect(
    () => () => {
      fetchProductsAbortRef.current?.abort();
    },
    [],
  );
  return {
    isTableLoading,
    viewMode,
    products,
    setProducts,
    totalCount,
    categoriesList,
    metadataError,
    setMetadataError,
    productsError,
    fetchProducts,
    refreshProductStats,
    refreshCategories,
    scopedStats,
    tableLoading,
  };
}
