'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Package,
  Search,
  Filter,
  Edit3,
  Power,
  RefreshCw,
  AlertCircle,
  TrendingUp,
  Sparkles,
  Clock,
  Lock,
  ArrowUpDown,
  Tag,
  CheckCircle2,
  AlertTriangle,
  Layers,
  ChevronDown,
  Loader2,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import {
  ActionBadge,
  CategoryBadge,
  FilterChip,
  ProductStatusBadge,
  StatusBadge,
  SupplierStockBadge,
  SupplierBadge,
  ProductTypeBadge,
  inferBadgeToneFromClasses,
  type BadgeTone,
} from '@/components/StatusBadge';
import { ProductPriceDrawer } from '@/components/ProductPriceDrawer';
import { KpiCard } from '@/components/KpiCard';
import { ProductsLoadingSkeleton, ProductsTableSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { TablePagination } from '@/components/TablePagination';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatRelativeTimeVi,
  formatShortDateTimeVi,
  SYNC_STATE_META,
} from '@/lib/formatters';
import { AdminProduct, ProductStatus, SyncState, CatalogSyncInfo } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useCatalogQuery } from '@/lib/use-catalog-query';
import type { FilterTab, SortField, SupplierFilter } from '@/lib/catalog-query';
import { syncCatalogSuppliers } from '@/lib/catalog-supplier-sync';
import { productView } from '@/lib/product-view';
import {
  CatalogCategory,
  AdminConflictError,
  AdminAuthRequiredError,
  AdminSupplierConsentMissingError,
  AdminApiError,
} from '@/lib/admin-data-provider';
import { useNotifications } from '@/lib/notifications';
import { friendlyError } from '@/lib/admin-feedback';
import { pollCatalogSyncRun } from '@/lib/catalog-sync-poll';
import type { CatalogSupplierHealth, CatalogSupplierId } from '@sumistore/contracts';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';
export default function ProductsPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { refreshBadges } = useAdminBadges();
  const notifications = useNotifications();

  const [viewMode, setViewMode] = useState<ViewMode>('LOADING');
  const [isTableLoading, setIsTableLoading] = useState(false);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [productStats, setProductStats] = useState<{
    total: number;
    active: number;
    disabled: number;
    inStock?: number;
    outOfStock: number;
    unpriced: number;
    attention: number;
  } | null>(null);
  const {
    query,
    search,
    setSearch,
    update: updateQuery,
    reset: resetFilters,
    ready,
  } = useCatalogQuery();
  const {
    page,
    limit,
    search: debouncedSearch,
    category: selectedCategory,
    status: statusFilter,
    supplier: supplierFilter,
    sort: sortField,
  } = query;
  const setPage = (page: number) => updateQuery({ page });
  const [categoriesList, setCategoriesList] = useState<CatalogCategory[]>([]);

  const [syncInfo, setSyncInfo] = useState<CatalogSyncInfo>({
    status: 'idle',
    lastSyncedAt: null,
    totalItems: 0,
    activeItems: 0,
    outOfStockItems: 0,
    attentionItems: 0,
    message: 'Chưa chạy đồng bộ danh mục trong phiên này.',
  });

  const [selectedProduct, setSelectedProduct] = useState<AdminProduct | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefetchingProduct, setIsRefetchingProduct] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const mutationLocks = useRef(new Set<string>());
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [checkingStockId, setCheckingStockId] = useState<string | null>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [productsError, setProductsError] = useState<string | null>(null);

  // Unified supplier health tracking
  const [supplierHealthMap, setSupplierHealthMap] = useState<{
    sumistore?: CatalogSupplierHealth | null;
    canboso?: CatalogSupplierHealth | null;
  }>({});

  const syncAbortRef = useRef<AbortController | null>(null);
  const syncStartingRef = useRef(false);
  const hasLoadedProductsRef = useRef(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const stockAbortRef = useRef<AbortController | null>(null);
  const currentScopeRef = useRef(supplierFilter);
  currentScopeRef.current = supplierFilter;
  const statsSeqRef = useRef(0);
  const healthSeqRef = useRef(0);
  const [loadedQueryKey, setLoadedQueryKey] = useState('');
  const [loadedStatsKey, setLoadedStatsKey] = useState('');
  const scopeKey = JSON.stringify([supplierFilter, debouncedSearch.trim(), selectedCategory]);
  const currentStatsKeyRef = useRef(scopeKey);
  currentStatsKeyRef.current = scopeKey;
  const [healthErrors, setHealthErrors] = useState<Partial<Record<CatalogSupplierId, string>>>({});
  const activeRequestSeqRef = useRef(0);
  const fetchProductsAbortRef = useRef<AbortController | null>(null);

  // Load categories only when supplierFilter changes
  useEffect(() => {
    if (!ready) return;
    setCategoriesList([]);
    const controller = new AbortController();
    const supplierParam = supplierFilter === 'ALL' ? undefined : supplierFilter;
    dataProvider
      .getCatalogCategories(supplierParam ? { supplierId: supplierParam } : undefined, {
        signal: controller.signal,
      })
      .then((cats) => {
        if (controller.signal.aborted) return;
        setCategoriesList(cats);
        setMetadataError(null);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        handleAuthError(err);
        setMetadataError('Không thể tải danh mục phân loại. Tải lại trang để thử lại.');
      });

    return () => {
      controller.abort();
    };
  }, [dataProvider, supplierFilter, handleAuthError, ready]);

  // Health updates never replace an in-flight sync result or another supplier's status.
  const refreshHealth = useCallback(
    async (targetSupplier: SupplierFilter = currentScopeRef.current, signal?: AbortSignal) => {
      const seq = ++healthSeqRef.current;
      const suppliers: CatalogSupplierId[] =
        targetSupplier === 'ALL' ? ['sumistore', 'canboso'] : [targetSupplier];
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
      setHealthErrors(errors);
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

  // Product stats depend only on scope: supplierFilter, debouncedSearch, selectedCategory (NO status)
  const refreshProductStats = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++statsSeqRef.current;
      try {
        const stats = await dataProvider.getCatalogProductStats(
          {
            supplierId: supplierFilter === 'ALL' ? undefined : supplierFilter,
            search: debouncedSearch.trim() || undefined,
            categoryId: selectedCategory === 'ALL' ? undefined : selectedCategory,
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
            categoryId: selectedCategory === 'ALL' ? undefined : selectedCategory,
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

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      syncAbortRef.current?.abort();
      stockAbortRef.current?.abort();
      fetchProductsAbortRef.current?.abort();
    };
  }, []);

  const handleSupplierChange = (supplier: SupplierFilter) =>
    updateQuery({ supplier, category: 'ALL', page: 1 });
  const handleSearchChange = (value: string) => setSearch(value);
  const handleCategoryChange = (category: string) => updateQuery({ category, page: 1 });
  const handleStatusChange = (status: FilterTab) => updateQuery({ status, page: 1 });
  const handleSortChange = (sort: SortField) => updateQuery({ sort, page: 1 });
  const scopedStats = loadedStatsKey === scopeKey ? productStats : null;
  const tableLoading = isTableLoading || loadedQueryKey !== JSON.stringify(query);

  // Derived KPI calculations
  const totalProducts = scopedStats?.total ?? null;
  const activeProducts = scopedStats?.active ?? null;
  const inStockProducts = scopedStats?.inStock ?? null;
  const outOfStockProducts = scopedStats?.outOfStock ?? null;
  const attentionProducts = scopedStats?.attention ?? null;

  const latestRefreshRef = useRef({ fetchProducts, refreshProductStats, refreshHealth });
  latestRefreshRef.current = { fetchProducts, refreshProductStats, refreshHealth };
  const refreshCurrentCatalog = async (signal?: AbortSignal) => {
    const latest = latestRefreshRef.current;
    await Promise.allSettled([
      latest.fetchProducts(signal),
      latest.refreshProductStats(signal),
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
      supplierFilter === 'ALL' ? ['sumistore', 'canboso'] : [supplierFilter];
    try {
      const results = await syncCatalogSuppliers({
        provider: dataProvider,
        suppliers,
        health: supplierHealthMap,
        signal: controller.signal,
        onProgress: (id, run) =>
          setSyncInfo((prev) => ({
            ...prev,
            status: 'running',
            message: `${id === 'canboso' ? 'CanBoSo' : 'SumiStore'}: Trang ${run.pages}, ${run.productsSeen} sản phẩm.`,
          })),
      });
      controller.signal.throwIfAborted();
      const succeeded = results.filter((r) => r.ok);
      const errors = results.flatMap((r) =>
        r.ok
          ? []
          : [
              `${r.supplierId === 'canboso' ? 'CanBoSo' : 'SumiStore'}: ${friendlyError(r.error, 'catalogSync')}`,
            ],
      );
      const message = [
        succeeded.length
          ? `Đã đồng bộ: ${succeeded.map((r) => (r.supplierId === 'canboso' ? 'CanBoSo' : 'SumiStore')).join(', ')}.`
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
      syncStartingRef.current = false;
      syncAbortRef.current = null;
      if (!controller.signal.aborted) setIsSyncing(false);
    }
  };

  // A CanBoSo row refreshes its snapshot; only SumiStore receives the legacy source ID.
  const handleCheckStock = async (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product || stockAbortRef.current || syncStartingRef.current) return;
    const controller = new AbortController();
    stockAbortRef.current = controller;
    setCheckingStockId(productId);
    try {
      if (product.supplierId === 'canboso') {
        const [result] = await syncCatalogSuppliers({
          provider: dataProvider,
          suppliers: ['canboso'],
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
      stockAbortRef.current = null;
      if (!controller.signal.aborted) setCheckingStockId(null);
    }
  };

  // Toggle status
  const handleToggleStatus = async (productId: string) => {
    const target = products.find((p) => p.id === productId);
    if (!target || mutationLocks.current.has(productId) || !target.version) return;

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
    mutationLocks.current.add(productId);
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
      mutationLocks.current.delete(productId);
      setMutatingId(null);
    }
  };

  // Save changes from Drawer (with version & 409 conflict detection)
  const handleSaveProduct = async (
    productId: string,
    data: {
      salePriceVnd: number | null;
      customTitle?: string;
      description?: string;
      status?: ProductStatus;
      version?: number;
    },
  ) => {
    if (mutationLocks.current.has(productId)) throw new Error('MUTATION_IN_PROGRESS');
    mutationLocks.current.add(productId);
    setIsSaving(true);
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
      setDrawerOpen(false);
      setSelectedProduct(null);
    } catch (err: unknown) {
      if (err instanceof AdminConflictError) {
        setConflictError(friendlyError(err, 'productSave'));
      }
      if (!handleAuthError(err)) notifications.error(err, 'productSave');
      throw err;
    } finally {
      mutationLocks.current.delete(productId);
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

  const openEditDrawer = (product: AdminProduct) => {
    setSelectedProduct(product);
    setConflictError(null);
    setDrawerOpen(true);
  };

  const handleRowClick = (e: React.MouseEvent, product: AdminProduct) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-interactive="true"]')) {
      return;
    }
    openEditDrawer(product);
  };

  const sortedProducts = products;

  const syncMeta = SYNC_STATE_META[syncInfo.status];
  const totalPages = Math.ceil(totalCount / limit) || 1;

  return (
    <AdminShell title="Sản phẩm" isLoading={viewMode === 'LOADING'}>
      <div className="space-y-5">
        {metadataError && (
          <p
            role="alert"
            className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200"
          >
            {metadataError}
          </p>
        )}

        {/* Unified Page Header */}
        <PageHeader
          title="Kho Hàng & Bảng Giá"
          subtitle={
            syncInfo.lastSyncedAt
              ? `Đồng bộ gần nhất: ${formatDateTimeVi(syncInfo.lastSyncedAt)}`
              : 'Quản lý bảng giá, biên lãi và nguồn cung cấp'
          }
          badge={
            <StatusBadge
              tone={
                isSyncing
                  ? 'info'
                  : syncInfo.status === 'failed'
                    ? 'danger'
                    : syncInfo.status === 'stale'
                      ? 'warning'
                      : syncInfo.status === 'success'
                        ? 'success'
                        : 'neutral'
              }
              dot={syncInfo.status !== 'running'}
              icon={isSyncing ? <RefreshCw className="w-3 h-3 animate-spin" /> : undefined}
              title={syncInfo.message || syncMeta.description}
            >
              {isSyncing
                ? 'Đang đồng bộ...'
                : syncInfo.status === 'failed'
                  ? 'Lỗi đồng bộ'
                  : syncInfo.status === 'stale'
                    ? 'Dữ liệu cũ'
                    : syncInfo.status === 'success'
                      ? 'Đã đồng bộ'
                      : 'Chờ đồng bộ'}
            </StatusBadge>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  void refreshCurrentCatalog();
                }}
                disabled={tableLoading || !ready}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${isTableLoading ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>

              <button
                type="button"
                onClick={() => handleTriggerSync()}
                disabled={isSyncing || checkingStockId !== null || !ready}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ nguồn hàng'}</span>
              </button>
            </>
          }
        />

        <div
          className="grid gap-2 sm:grid-cols-2"
          aria-label="Trạng thái nguồn hàng"
          aria-live="polite"
        >
          {(supplierFilter === 'ALL' ? (['sumistore', 'canboso'] as const) : [supplierFilter]).map(
            (id) => {
              const health = supplierHealthMap[id];
              const name = id === 'canboso' ? 'CanBoSo' : 'SumiStore';
              const cooldown =
                health?.refreshAvailableAt && Date.parse(health.refreshAvailableAt) > Date.now();
              return (
                <div
                  key={id}
                  className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600"
                >
                  <strong className="text-slate-900">{name}: </strong>
                  {healthErrors[id]
                    ? `Không thể tải trạng thái. ${healthErrors[id]}`
                    : !health
                      ? 'Đang tải trạng thái...'
                      : !health.configured
                        ? 'Chưa cấu hình kết nối.'
                        : !health.fetchedAt
                          ? 'Chưa có dữ liệu đồng bộ.'
                          : health.errorCode
                            ? 'Lần đồng bộ gần nhất lỗi; đang giữ dữ liệu đã lưu.'
                            : health.freshness === 'STALE'
                              ? 'Dữ liệu cũ, cần đồng bộ lại.'
                              : health.freshness === 'FRESH'
                                ? 'Dữ liệu đã cập nhật.'
                                : 'Chưa xác minh độ mới của dữ liệu.'}
                  {health?.fetchedAt && (
                    <span className="block mt-1">
                      Dữ liệu lúc: {formatDateTimeVi(health.fetchedAt)}
                    </span>
                  )}
                  {health?.lastAttemptAt && (
                    <span className="block mt-1">
                      Lần thử: {formatDateTimeVi(health.lastAttemptAt)}
                    </span>
                  )}
                  {cooldown && (
                    <span className="block mt-1">
                      Có thể đồng bộ lại lúc: {formatDateTimeVi(health!.refreshAvailableAt!)}
                    </span>
                  )}
                </div>
              );
            },
          )}
        </div>

        {viewMode === 'LOADING' ? (
          <ProductsLoadingSkeleton />
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Không thể tải danh mục sản phẩm"
            message={productsError || 'Thao tác chưa hoàn tất. Vui lòng thử lại.'}
            onRetry={() => fetchProducts()}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có sản phẩm."
            actionText="Kích hoạt đồng bộ ngay"
            onAction={handleTriggerSync}
          />
        ) : (
          <>
            {/* 4 Product KPI Metric Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Tổng sản phẩm từ kho"
                value={totalProducts === null ? '—' : `${totalProducts} gói`}
                subValue="Danh mục đối tác cung ứng"
                icon={Layers}
                variant="default"
              />
              <KpiCard
                title="Đang bật bán"
                value={activeProducts === null ? '—' : `${activeProducts} gói`}
                subValue="Hiển thị cho khách mua"
                icon={Package}
                variant="success"
              />
              <KpiCard
                title="Hết hàng kho gốc"
                value={outOfStockProducts === null ? '—' : `${outOfStockProducts} gói`}
                subValue="Tạm dừng bán tự động"
                icon={AlertCircle}
                variant={
                  outOfStockProducts !== null && outOfStockProducts > 0 ? 'danger' : 'default'
                }
              />
              <KpiCard
                title="Cần thiết lập / Chú ý"
                value={attentionProducts === null ? '—' : `${attentionProducts} gói`}
                subValue="Chưa đặt giá / Lãi mỏng"
                icon={Sparkles}
                variant={
                  attentionProducts !== null && attentionProducts > 0 ? 'warning' : 'default'
                }
              />
            </div>

            {/* Filter and Search Bar */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-subtle space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {/* Search Box */}
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => handleSearchChange(e.target.value)}
                    aria-label="Tìm sản phẩm"
                    maxLength={200}
                    placeholder="Tìm theo tên sản phẩm, gói dịch vụ..."
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:border-brand-500 transition-colors"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => handleSearchChange('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                    >
                      Xóa
                    </button>
                  )}
                </div>

                {/* Category Selector */}
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-slate-400 font-medium whitespace-nowrap shrink-0">
                    Danh mục:
                  </span>
                  <select
                    aria-label="Danh mục"
                    value={selectedCategory}
                    disabled={categoriesList.length === 0}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="min-w-0 flex-1 sm:flex-none max-w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="ALL">
                      {categoriesList.length === 0
                        ? 'Tất cả danh mục'
                        : `Tất cả danh mục (${categoriesList.length})`}
                    </option>
                    {categoriesList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.productCount})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Supplier Selector */}
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-slate-400 font-medium whitespace-nowrap shrink-0">
                    Nguồn hàng:
                  </span>
                  <select
                    aria-label="Nguồn hàng"
                    value={supplierFilter}
                    onChange={(e) =>
                      handleSupplierChange(e.target.value as 'ALL' | 'sumistore' | 'canboso')
                    }
                    className="min-w-0 flex-1 sm:flex-none max-w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 cursor-pointer transition-colors"
                  >
                    <option value="ALL">Tất cả nguồn hàng</option>
                    <option value="sumistore">SumiStore</option>
                    <option value="canboso">CanBoSo</option>
                  </select>
                </div>

                {/* Sort Field */}
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-slate-400 font-medium whitespace-nowrap shrink-0">
                    Sắp xếp:
                  </span>
                  <select
                    aria-label="Sắp xếp"
                    value={sortField}
                    onChange={(e) => handleSortChange(e.target.value as SortField)}
                    className="min-w-0 flex-1 sm:flex-none max-w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 cursor-pointer transition-colors"
                  >
                    <option value="default">Mặc định kho gốc</option>
                    <option value="price_desc">Giá bán: Cao đến thấp</option>
                    <option value="price_asc">Giá bán: Thấp đến cao</option>
                    <option value="profit_desc">Lợi nhuận gộp cao nhất</option>
                    <option value="stock_desc">Tồn kho nhiều nhất</option>
                  </select>
                </div>
              </div>

              {/* Status Tabs */}
              <div
                role="group"
                aria-label="Lọc trạng thái sản phẩm"
                className="flex overflow-y-auto items-center gap-1.5 pt-2 border-t border-slate-100"
              >
                {[
                  {
                    id: 'ALL' as FilterTab,
                    label: 'Tất cả',
                    count: totalProducts ?? '—',
                    countTone: 'neutral' as BadgeTone,
                  },
                  {
                    id: 'ACTIVE' as FilterTab,
                    label: 'Đang bán',
                    count: activeProducts ?? '—',
                    countTone: 'success' as BadgeTone,
                  },
                  {
                    id: 'DISABLED' as FilterTab,
                    label: 'Tạm ẩn',
                    count: scopedStats?.disabled ?? '—',
                    countTone: 'neutral' as BadgeTone,
                  },
                  {
                    id: 'IN_STOCK' as FilterTab,
                    label: 'Còn hàng',
                    count: inStockProducts ?? '—',
                    countTone: 'success' as BadgeTone,
                  },
                  {
                    id: 'OUT_OF_STOCK' as FilterTab,
                    label: 'Hết hàng',
                    count: outOfStockProducts ?? '—',
                    countTone: 'danger' as BadgeTone,
                  },
                  {
                    id: 'UNPRICED' as FilterTab,
                    label: 'Chưa đặt giá',
                    count: scopedStats?.unpriced ?? '—',
                    countTone: 'warning' as BadgeTone,
                  },
                  {
                    id: 'ATTENTION' as FilterTab,
                    label: 'Cần chú ý',
                    count: attentionProducts ?? '—',
                    countTone: 'warning' as BadgeTone,
                  },
                ].map((tab) => (
                  <FilterChip
                    key={tab.id}
                    label={tab.label}
                    count={tab.count}
                    countTone={tab.countTone}
                    selected={statusFilter === tab.id}
                    onClick={() => handleStatusChange(tab.id)}
                  />
                ))}
              </div>
            </div>

            {/* Results counter & pagination indicators */}
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span>
                Hiển thị <strong>{sortedProducts.length}</strong> / {totalCount} sản phẩm (Trang{' '}
                {page} / {totalPages})
              </span>
              {(search ||
                selectedCategory !== 'ALL' ||
                statusFilter !== 'ALL' ||
                supplierFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    resetFilters();
                  }}
                  className="text-brand-600 hover:underline text-xs font-medium"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>

            {/* Product Table & Mobile Cards */}
            {tableLoading ? (
              <ProductsTableSkeleton rows={8} />
            ) : sortedProducts.length === 0 ? (
              <EmptyState
                title="Không tìm thấy sản phẩm"
                description="Thử đổi từ khóa hoặc bộ lọc."
                actionText="Xóa toàn bộ bộ lọc"
                onAction={() => {
                  resetFilters();
                }}
              />
            ) : (
              <>
                {/* Desktop Table View */}
                <div className="hidden md:block rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs">
                      <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px] whitespace-nowrap">
                        <tr>
                          <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                            Tên sản phẩm
                          </th>
                          <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                            Danh mục
                          </th>
                          <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                            <span className="flex items-center gap-1" title="Chỉ admin xem">
                              <span>Giá vốn</span>
                              <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                            </span>
                          </th>
                          <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                            Giá bán Bot
                          </th>
                          <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                            Lãi gộp (VND / %)
                          </th>
                          <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">
                            Nguồn hàng
                          </th>
                          <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">
                            Kinh doanh
                          </th>
                          <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            Tác vụ
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sortedProducts.map((product) => {
                          const cost = product.supplierCostVnd;
                          const isUnpriced =
                            product.isPriceConfigured === false ||
                            product.salePriceVnd === null ||
                            product.salePriceVnd === 0;
                          const profit =
                            isUnpriced || cost === null ? null : (product.salePriceVnd ?? 0) - cost;
                          const marginPercent =
                            !isUnpriced && profit !== null && (product.salePriceVnd ?? 0) > 0
                              ? ((profit / (product.salePriceVnd ?? 1)) * 100).toFixed(0)
                              : null;

                          return (
                            <tr
                              key={product.id}
                              onClick={(e) => handleRowClick(e, product)}
                              className={`cursor-pointer hover:bg-slate-50/80 transition-colors ${
                                isUnpriced ? 'bg-amber-50/20' : ''
                              }`}
                            >
                              {/* Product Title */}
                              <td className="py-2.5 px-3.5 font-semibold text-slate-900 max-w-xs">
                                <div className="space-y-1">
                                  <div className="leading-snug">{product.title}</div>
                                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                    <SupplierBadge
                                      supplierId={
                                        product.supplierId || product.supplier?.id || 'sumistore'
                                      }
                                      supplierTitle={product.supplier?.title}
                                    />
                                    {product.productType && (
                                      <ProductTypeBadge productType={product.productType} />
                                    )}
                                  </div>
                                  {product.customTitle && product.customTitle !== product.title && (
                                    <div className="text-[11px] text-brand-700 font-medium flex items-center gap-1">
                                      <Tag className="w-3 h-3 text-brand-500" />
                                      Tên bot: {product.customTitle}
                                    </div>
                                  )}
                                  {product.supplierPriceChangeNote && (
                                    <ActionBadge
                                      tone="warning"
                                      title={product.supplierPriceChangeNote}
                                      maxWidthClass="max-w-[260px]"
                                    >
                                      {product.supplierPriceChangeNote}
                                    </ActionBadge>
                                  )}
                                </div>
                              </td>

                              {/* Category */}
                              <td className="py-2.5 px-3.5 align-middle whitespace-nowrap">
                                <CategoryBadge label={product.categoryName} />
                              </td>

                              {/* Supplier Cost (Admin Only) */}
                              <td className="py-2.5 px-3.5 align-middle text-slate-600 whitespace-nowrap font-medium tabular-nums">
                                {formatCurrencyVnd(cost, 'Chưa xác định')}
                              </td>

                              {/* Sale Price */}
                              <td className="py-2.5 px-3.5 align-middle whitespace-nowrap tabular-nums">
                                {isUnpriced ? (
                                  <ActionBadge
                                    tone="warning"
                                    title="Sản phẩm mới đồng bộ, chưa thiết lập giá bán"
                                  >
                                    Chưa đặt giá
                                  </ActionBadge>
                                ) : (
                                  <span className="font-bold text-slate-900 text-sm">
                                    {formatCurrencyVnd(product.salePriceVnd)}
                                  </span>
                                )}
                              </td>

                              {/* Margin */}
                              <td className="py-2.5 px-3.5 align-middle whitespace-nowrap tabular-nums">
                                {isUnpriced ? (
                                  <span className="text-slate-400">—</span>
                                ) : (
                                  <span
                                    className={`font-semibold text-xs ${
                                      profit !== null && profit > 0
                                        ? marginPercent !== null && Number(marginPercent) < 15
                                          ? 'text-amber-700'
                                          : 'text-brand-700'
                                        : 'text-rose-600'
                                    }`}
                                  >
                                    {profit === null
                                      ? 'Chưa xác định'
                                      : `${profit > 0 ? '+' : ''}${formatCurrencyVnd(profit)} (${marginPercent}%)`}
                                  </span>
                                )}
                              </td>

                              {/* Supplier Stock */}
                              <td className="py-2.5 px-3.5 align-middle text-center whitespace-nowrap">
                                <SupplierStockBadge
                                  stale={
                                    product.warnings?.includes('SUPPLIER_DATA_STALE') ||
                                    Boolean(
                                      product.supplierAvailability?.checkedAt &&
                                      product.lastSyncedAt &&
                                      Date.parse(product.supplierAvailability.checkedAt) >=
                                        Date.parse(product.lastSyncedAt) &&
                                      product.supplierAvailability.freshness === 'STALE',
                                    )
                                  }
                                  status={
                                    checkingStockId === product.id
                                      ? 'UPDATING'
                                      : (product.stockStatus ??
                                        (product.availableStock === 0
                                          ? 'OUT_OF_STOCK'
                                          : product.availableStock !== null
                                            ? 'IN_STOCK'
                                            : 'UNKNOWN'))
                                  }
                                  availableStock={product.availableStock}
                                  checkedAt={
                                    product.supplierAvailability?.checkedAt || product.lastSyncedAt
                                  }
                                  reason={product.supplierAvailability?.reason}
                                />
                              </td>

                              {/* Owner Status */}
                              <td className="py-2.5 px-3.5 align-middle whitespace-nowrap">
                                {isUnpriced ? (
                                  <ActionBadge
                                    tone="warning"
                                    title="Sản phẩm chờ đặt giá trước khi mở bán"
                                  >
                                    Chờ đặt giá
                                  </ActionBadge>
                                ) : product.isPublished ? (
                                  product.effectiveSellable === false ? (
                                    <StatusBadge
                                      tone="warning"
                                      dot
                                      maxWidthClass="max-w-[210px]"
                                      title={
                                        product.warnings?.includes('TITLE_APPROVAL_REQUIRED')
                                          ? 'Cần duyệt tên hiển thị trước khi hiện trên bot'
                                          : 'Chủ shop đang bật bán nhưng nguồn hàng tạm dừng hoặc hết'
                                      }
                                    >
                                      {product.warnings?.includes('TITLE_APPROVAL_REQUIRED')
                                        ? 'Đang bán (Chưa duyệt tên)'
                                        : 'Đang bán (Tạm ngừng do nguồn)'}
                                    </StatusBadge>
                                  ) : (
                                    <StatusBadge tone="success" dot title="Đang mở bán trên bot">
                                      Đang bán
                                    </StatusBadge>
                                  )
                                ) : (
                                  <StatusBadge tone="neutral" dot title="Chủ shop đã tắt bán">
                                    Tắt bán
                                  </StatusBadge>
                                )}
                              </td>

                              {/* Actions */}
                              <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCheckStock(product.id);
                                    }}
                                    disabled={
                                      checkingStockId !== null ||
                                      isSyncing ||
                                      mutatingId === product.id
                                    }
                                    aria-label="Kiểm tra lại tồn kho nguồn"
                                    title="Kiểm tra lại tồn kho nguồn"
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-brand-600 hover:bg-brand-50 transition-colors disabled:opacity-50"
                                  >
                                    <RefreshCw
                                      className={`w-3.5 h-3.5 ${
                                        checkingStockId === product.id
                                          ? 'animate-spin text-brand-600'
                                          : ''
                                      }`}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleStatus(product.id);
                                    }}
                                    disabled={
                                      mutatingId === product.id || checkingStockId === product.id
                                    }
                                    aria-label={
                                      product.isPublished ? 'Tạm ẩn sản phẩm' : 'Bật bán sản phẩm'
                                    }
                                    title={
                                      product.isPublished
                                        ? 'Tạm ẩn gói khỏi bot'
                                        : 'Bật bán trên bot'
                                    }
                                    className={`p-1.5 rounded-lg border transition-colors ${
                                      product.isPublished
                                        ? 'border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                                        : 'border-slate-200 text-slate-500 hover:text-brand-600 hover:bg-brand-50'
                                    }`}
                                  >
                                    <Power className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEditDrawer(product);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors shadow-xs"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{isUnpriced ? 'Đặt giá' : 'Sửa giá'}</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Desktop Pagination Bar */}
                  <TablePagination
                    page={page}
                    totalPages={totalPages}
                    totalCount={totalCount}
                    itemLabel="sản phẩm"
                    onPageChange={setPage}
                  />
                </div>

                {/* Mobile Cards View */}
                <div className="grid grid-cols-1 gap-3 md:hidden">
                  {sortedProducts.map((product) => {
                    const cost = product.supplierCostVnd;
                    const isUnpriced =
                      product.isPriceConfigured === false ||
                      product.salePriceVnd === null ||
                      product.salePriceVnd === 0;
                    const profit =
                      isUnpriced || cost === null ? null : (product.salePriceVnd ?? 0) - cost;

                    return (
                      <div
                        key={product.id}
                        onClick={(e) => handleRowClick(e, product)}
                        className={`p-4 rounded-2xl border bg-white shadow-subtle space-y-3 cursor-pointer hover:border-slate-300 transition-colors ${
                          isUnpriced ? 'border-amber-200 bg-amber-50/10' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                              <CategoryBadge label={product.categoryName} />
                              <SupplierBadge
                                supplierId={
                                  product.supplierId || product.supplier?.id || 'sumistore'
                                }
                                supplierTitle={product.supplier?.title}
                              />
                              {product.productType && (
                                <ProductTypeBadge productType={product.productType} />
                              )}
                            </div>
                            <h4 className="text-sm font-bold text-slate-900 leading-snug break-all">
                              {product.title}
                            </h4>
                            {product.customTitle && (
                              <p className="text-[11px] text-brand-700 font-medium mt-0.5 break-all">
                                Tên bot: {product.customTitle}
                              </p>
                            )}
                          </div>
                          {isUnpriced ? (
                            <ActionBadge
                              tone="warning"
                              title="Sản phẩm mới đồng bộ, chưa thiết lập giá bán"
                            >
                              Chưa đặt giá
                            </ActionBadge>
                          ) : (
                            <ProductStatusBadge status={product.status} />
                          )}
                        </div>

                        {product.supplierPriceChangeNote && (
                          <div className="p-2 rounded-lg bg-amber-50 text-[11px] text-amber-800 font-medium">
                            {product.supplierPriceChangeNote}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100">
                          <div className="min-w-0">
                            <span className="text-slate-400 text-[11px] flex items-center gap-1">
                              <Lock className="w-3 h-3 shrink-0" /> Giá vốn:
                            </span>
                            <div className="font-semibold text-slate-700 truncate">
                              {formatCurrencyVnd(cost, 'Chưa xác định')}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <span className="text-slate-400 text-[11px]">Giá bán Bot:</span>
                            <div className="font-bold text-brand-700 text-sm truncate">
                              {isUnpriced
                                ? 'Chưa đặt giá'
                                : formatCurrencyVnd(product.salePriceVnd)}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <span className="text-slate-400 text-[11px]">Nguồn hàng:</span>
                            <div className="mt-0.5 min-w-0">
                              <SupplierStockBadge
                                stale={
                                  product.warnings?.includes('SUPPLIER_DATA_STALE') ||
                                  Boolean(
                                    product.supplierAvailability?.checkedAt &&
                                    product.lastSyncedAt &&
                                    Date.parse(product.supplierAvailability.checkedAt) >=
                                      Date.parse(product.lastSyncedAt) &&
                                    product.supplierAvailability.freshness === 'STALE',
                                  )
                                }
                                status={
                                  checkingStockId === product.id
                                    ? 'UPDATING'
                                    : (product.stockStatus ??
                                      (product.availableStock === 0
                                        ? 'OUT_OF_STOCK'
                                        : product.availableStock !== null
                                          ? 'IN_STOCK'
                                          : 'UNKNOWN'))
                                }
                                availableStock={product.availableStock}
                                checkedAt={
                                  product.supplierAvailability?.checkedAt || product.lastSyncedAt
                                }
                                reason={product.supplierAvailability?.reason}
                              />
                            </div>
                          </div>
                          <div className="min-w-0">
                            <span className="text-slate-400 text-[11px]">Lãi gộp:</span>
                            <div className="font-semibold text-slate-800 truncate">
                              {isUnpriced || profit === null
                                ? 'Chưa xác định'
                                : `${profit > 0 ? '+' : ''}${formatCurrencyVnd(profit)}`}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditDrawer(product);
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-slate-900 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-xs"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{isUnpriced ? 'Thiết lập giá' : 'Chỉnh sửa giá'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCheckStock(product.id);
                            }}
                            disabled={
                              checkingStockId !== null || isSyncing || mutatingId === product.id
                            }
                            aria-label="Kiểm tra lại tồn kho nguồn"
                            title="Kiểm tra lại tồn kho nguồn"
                            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                checkingStockId === product.id ? 'animate-spin text-brand-600' : ''
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleStatus(product.id);
                            }}
                            disabled={mutatingId === product.id || checkingStockId === product.id}
                            className={`py-2 px-3 rounded-xl border text-xs font-semibold ${
                              product.isPublished
                                ? 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                : 'border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100'
                            }`}
                          >
                            {product.isPublished ? 'Tạm ẩn' : 'Bật bán'}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Mobile Pagination */}
                  <TablePagination
                    variant="standalone"
                    page={page}
                    totalPages={totalPages}
                    totalCount={totalCount}
                    itemLabel="sản phẩm"
                    onPageChange={setPage}
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Product Drawer */}
      <ProductPriceDrawer
        product={selectedProduct}
        isOpen={drawerOpen}
        isLoading={isRefetchingProduct}
        isSaving={isSaving}
        conflictError={conflictError}
        onRefetchLatest={async () => {
          if (!selectedProduct) return;
          setIsRefetchingProduct(true);
          try {
            const latest = productView(await dataProvider.getCatalogProduct(selectedProduct.id));
            setSelectedProduct((current) => (current?.id === latest.id ? latest : current));
            setProducts((current) => current.map((p) => (p.id === latest.id ? latest : p)));
            setConflictError(null);
          } catch (err) {
            if (!handleAuthError(err))
              setConflictError('Không thể tải lại sản phẩm. Vui lòng thử lại.');
          } finally {
            setIsRefetchingProduct(false);
          }
        }}
        onClose={() => {
          setDrawerOpen(false);
          setSelectedProduct(null);
          setConflictError(null);
        }}
        onSave={handleSaveProduct}
        onImageUpdated={handleImageUpdated}
      />
    </AdminShell>
  );
}
