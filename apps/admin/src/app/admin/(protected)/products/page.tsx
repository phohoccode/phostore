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
import { useDebouncedValue } from '@/lib/use-debounced-value';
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
type FilterTab =
  | 'ALL'
  | 'ACTIVE'
  | 'DISABLED'
  | 'IN_STOCK'
  | 'OUT_OF_STOCK'
  | 'UNPRICED'
  | 'ATTENTION';
type SortField = 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';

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
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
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

  // Filters & Search
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('ALL');
  const [supplierFilter, setSupplierFilter] = useState<'ALL' | 'sumistore' | 'canboso'>('ALL');
  const [sortField, setSortField] = useState<SortField>('default');

  // Unified supplier health tracking
  const [supplierHealthMap, setSupplierHealthMap] = useState<{
    sumistore?: CatalogSupplierHealth | null;
    canboso?: CatalogSupplierHealth | null;
  }>({});

  const syncAbortRef = useRef<AbortController | null>(null);
  const syncStartingRef = useRef(false);
  const hasLoadedProductsRef = useRef(false);
  const isInitializedRef = useRef(false);
  const activeRequestSeqRef = useRef(0);
  const fetchProductsAbortRef = useRef<AbortController | null>(null);

  // Sync state from current URL
  const readStateFromUrl = useCallback(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const supplier = params.get('supplier')?.toLowerCase();
    if (supplier === 'sumistore' || supplier === 'canboso') {
      setSupplierFilter(supplier);
    } else {
      setSupplierFilter('ALL');
    }

    const s = params.get('search') ?? '';
    setSearch(s);

    const cat = params.get('category');
    setSelectedCategory(cat && cat !== 'ALL' ? cat : 'ALL');

    const status = params.get('status');
    if (
      status &&
      ['ACTIVE', 'DISABLED', 'IN_STOCK', 'OUT_OF_STOCK', 'UNPRICED', 'ATTENTION'].includes(status)
    ) {
      setStatusFilter(status as FilterTab);
    } else {
      setStatusFilter('ALL');
    }

    const sort = params.get('sort');
    if (
      sort &&
      ['default', 'price_desc', 'price_asc', 'profit_desc', 'stock_desc'].includes(sort)
    ) {
      setSortField(sort as SortField);
    } else {
      setSortField('default');
    }

    const p = parseInt(params.get('page') || '1', 10);
    setPage(Number.isSafeInteger(p) && p > 0 ? p : 1);
  }, []);

  // Listen to popstate (browser back/forward)
  useEffect(() => {
    const handlePopState = () => {
      readStateFromUrl();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [readStateFromUrl]);

  // Read URL once on mount
  useEffect(() => {
    readStateFromUrl();
    isInitializedRef.current = true;
  }, [readStateFromUrl]);

  // Synchronize state changes to URL
  useEffect(() => {
    if (!isInitializedRef.current || typeof window === 'undefined') return;

    const params = new URLSearchParams();
    if (supplierFilter !== 'ALL') params.set('supplier', supplierFilter);
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    if (selectedCategory !== 'ALL') params.set('category', selectedCategory);
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    if (sortField !== 'default') params.set('sort', sortField);
    if (page > 1) params.set('page', String(page));

    const newQuery = params.toString();
    const newUrl = window.location.pathname + (newQuery ? `?${newQuery}` : '');
    const currentUrl = window.location.pathname + window.location.search;

    if (currentUrl !== newUrl) {
      window.history.pushState(null, '', newUrl);
    }
  }, [supplierFilter, debouncedSearch, selectedCategory, statusFilter, sortField, page]);

  // Load categories only when supplierFilter changes
  useEffect(() => {
    const controller = new AbortController();
    const supplierParam = supplierFilter === 'ALL' ? undefined : supplierFilter;
    dataProvider
      .getCatalogCategories(supplierParam ? { supplierId: supplierParam } : undefined, {
        signal: controller.signal,
      })
      .then((cats) => {
        if (controller.signal.aborted) return;
        setCategoriesList(cats);
        // If current selected category is not in the new category list, reset to ALL
        if (selectedCategory !== 'ALL' && !cats.some((c) => c.id === selectedCategory)) {
          setSelectedCategory('ALL');
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        handleAuthError(err);
        setMetadataError('Không thể tải danh mục phân loại. Tải lại trang để thử lại.');
      });

    return () => {
      controller.abort();
    };
  }, [dataProvider, supplierFilter, handleAuthError, selectedCategory]);

  // Refresh supplier health
  const refreshHealth = useCallback(
    async (targetSupplier?: 'ALL' | 'sumistore' | 'canboso', signal?: AbortSignal) => {
      const scope = targetSupplier || supplierFilter;
      try {
        if (scope === 'sumistore') {
          const h = await dataProvider.getCatalogSupplierHealth('sumistore', { signal });
          if (signal?.aborted) return;
          setSupplierHealthMap((prev) => ({ ...prev, sumistore: h }));
          setSyncInfo((prev) => ({
            ...prev,
            lastSyncedAt: h.fetchedAt,
            status: h.errorCode
              ? 'failed'
              : h.freshness === 'STALE'
              ? 'stale'
              : h.freshness === 'FRESH'
              ? 'success'
              : 'idle',
            message: h.errorCode
              ? `Lỗi: ${h.errorCode}`
              : h.fetchedAt
              ? `Đồng bộ lúc: ${formatDateTimeVi(h.fetchedAt)}`
              : 'Chưa có bản ghi đồng bộ.',
          }));
        } else if (scope === 'canboso') {
          const h = await dataProvider.getCatalogSupplierHealth('canboso', { signal });
          if (signal?.aborted) return;
          setSupplierHealthMap((prev) => ({ ...prev, canboso: h }));
          setSyncInfo((prev) => ({
            ...prev,
            lastSyncedAt: h.fetchedAt,
            status: h.errorCode
              ? 'failed'
              : h.freshness === 'STALE'
              ? 'stale'
              : h.freshness === 'FRESH'
              ? 'success'
              : 'idle',
            message: h.errorCode
              ? `Lỗi: ${h.errorCode}`
              : h.fetchedAt
              ? `Đồng bộ lúc: ${formatDateTimeVi(h.fetchedAt)}`
              : 'Chưa có bản ghi đồng bộ.',
          }));
        } else {
          // ALL
          const [sRes, cRes] = await Promise.allSettled([
            dataProvider.getCatalogSupplierHealth('sumistore', { signal }),
            dataProvider.getCatalogSupplierHealth('canboso', { signal }),
          ]);
          if (signal?.aborted) return;
          const sHealth = sRes.status === 'fulfilled' ? sRes.value : null;
          const cHealth = cRes.status === 'fulfilled' ? cRes.value : null;
          setSupplierHealthMap({ sumistore: sHealth, canboso: cHealth });

          const latestDate = [sHealth?.fetchedAt, cHealth?.fetchedAt]
            .filter((d): d is string => Boolean(d))
            .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

          const hasError = sHealth?.errorCode || cHealth?.errorCode;
          const isStale = sHealth?.freshness === 'STALE' || cHealth?.freshness === 'STALE';
          const isFresh = sHealth?.freshness === 'FRESH' && cHealth?.freshness === 'FRESH';

          setSyncInfo((prev) => ({
            ...prev,
            lastSyncedAt: latestDate,
            status: hasError ? 'failed' : isStale ? 'stale' : isFresh ? 'success' : 'idle',
            message: latestDate
              ? `Đồng bộ gần nhất: ${formatDateTimeVi(latestDate)}`
              : 'Chưa có bản ghi đồng bộ.',
          }));
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        handleAuthError(err);
      }
    },
    [dataProvider, supplierFilter, handleAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    refreshHealth(supplierFilter, controller.signal);
    return () => {
      controller.abort();
    };
  }, [refreshHealth, supplierFilter]);

  // Product stats depend only on scope: supplierFilter, debouncedSearch, selectedCategory (NO status)
  const refreshProductStats = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const stats = await dataProvider.getCatalogProductStats(
          {
            supplierId: supplierFilter === 'ALL' ? undefined : supplierFilter,
            search: debouncedSearch.trim() || undefined,
            categoryId: selectedCategory === 'ALL' ? undefined : selectedCategory,
          },
          { signal },
        );
        if (signal?.aborted) return stats;
        setProductStats(stats);
        return stats;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return null;
        if (handleAuthError(err)) return null;
        throw err;
      }
    },
    [dataProvider, supplierFilter, debouncedSearch, selectedCategory, handleAuthError],
  );

  useEffect(() => {
    const controller = new AbortController();
    refreshProductStats(controller.signal).catch(() => {});
    return () => {
      controller.abort();
    };
  }, [refreshProductStats]);

  // Load products from data provider
  const fetchProducts = useCallback(
    async (signal?: AbortSignal) => {
      const currentSeq = ++activeRequestSeqRef.current;
      fetchProductsAbortRef.current?.abort();
      const controller = new AbortController();
      fetchProductsAbortRef.current = controller;

      if (signal) {
        signal.addEventListener('abort', () => controller.abort());
      }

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

        setProducts(mapped);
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
        if (err instanceof Error && err.name === 'AbortError') return;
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
      page,
      limit,
      debouncedSearch,
      selectedCategory,
      statusFilter,
      sortField,
      supplierFilter,
      handleAuthError,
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
    fetchProducts(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchProducts, queryKey]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      syncAbortRef.current?.abort();
      fetchProductsAbortRef.current?.abort();
    };
  }, []);

  // Filter change handlers that reset page
  const handleSupplierChange = (val: 'ALL' | 'sumistore' | 'canboso') => {
    setSupplierFilter(val);
    setSelectedCategory('ALL');
    setPage(1);
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
    setPage(1);
  };

  const handleCategoryChange = (val: string) => {
    setSelectedCategory(val);
    setPage(1);
  };

  const handleStatusChange = (val: FilterTab) => {
    setStatusFilter(val);
    setPage(1);
  };

  const handleSortChange = (val: SortField) => {
    setSortField(val);
    setPage(1);
  };

  // Derived KPI calculations
  const totalProducts = productStats?.total ?? null;
  const activeProducts = productStats?.active ?? null;
  const inStockProducts = productStats?.inStock ?? null;
  const outOfStockProducts = productStats?.outOfStock ?? null;
  const attentionProducts = productStats?.attention ?? null;

  // Categories list names
  const categoryNames = ['ALL', ...categoriesList.map((c) => c.name)];

  // POST /api/admin/catalog/suppliers/:supplierId/sync
  const handleTriggerSync = async () => {
    if (syncStartingRef.current || syncInfo.status === 'running') return;
    syncStartingRef.current = true;
    setSyncInfo((prev) => ({ ...prev, status: 'running', message: 'Đang bắt đầu đồng bộ...' }));

    const controller = new AbortController();
    syncAbortRef.current = controller;

    const finish = () => {
      syncStartingRef.current = false;
      syncAbortRef.current = null;
    };

    try {
      if (supplierFilter === 'canboso') {
        // CanBoSo only
        const health = supplierHealthMap.canboso;
        if (health?.refreshAvailableAt && Date.parse(health.refreshAvailableAt) > Date.now()) {
          const waitSec = Math.ceil((Date.parse(health.refreshAvailableAt) - Date.now()) / 1000);
          notifications.info('CanBoSo đang trong thời gian chờ', `Vui lòng thử lại sau ${waitSec} giây.`);
          finish();
          setSyncInfo((prev) => ({ ...prev, status: 'idle' }));
          return;
        }

        const toastId = notifications.pending('catalogSync', 'Đang đồng bộ danh mục CanBoSo...');
        try {
          await dataProvider.syncCatalogSupplier('canboso', { signal: controller.signal });
          notifications.success('catalogSync', 'Đã cập nhật danh mục CanBoSo từ nguồn hàng.', toastId);
          setSyncInfo((prev) => ({
            ...prev,
            status: 'success',
            lastSyncedAt: new Date().toISOString(),
            message: 'Đồng bộ CanBoSo hoàn tất.',
          }));
          await Promise.allSettled([
            fetchProducts(controller.signal),
            refreshProductStats(controller.signal),
            refreshHealth('canboso', controller.signal),
          ]);
          void refreshBadges({ force: true });
        } catch (err: unknown) {
          notifications.error(err, 'catalogSync', toastId);
          setSyncInfo((prev) => ({
            ...prev,
            status: 'failed',
            message: friendlyError(err, 'catalogSync'),
          }));
        } finally {
          finish();
        }
      } else if (supplierFilter === 'sumistore') {
        // SumiStore only
        const health = supplierHealthMap.sumistore;
        if (health?.refreshAvailableAt && Date.parse(health.refreshAvailableAt) > Date.now()) {
          const waitSec = Math.ceil((Date.parse(health.refreshAvailableAt) - Date.now()) / 1000);
          notifications.info('SumiStore đang trong thời gian chờ', `Vui lòng thử lại sau ${waitSec} giây.`);
          finish();
          setSyncInfo((prev) => ({ ...prev, status: 'idle' }));
          return;
        }

        const toastId = notifications.pending('catalogSync', 'Đang bắt đầu đồng bộ danh mục SumiStore...');
        try {
          const res = await dataProvider.syncCatalogSupplier('sumistore', { signal: controller.signal });
          if (res.mode === 'RUN') {
            setSyncInfo((prev) => ({
              ...prev,
              status: 'running',
              message: 'Đang đồng bộ dữ liệu SumiStore...',
            }));
            const run = await pollCatalogSyncRun({
              signal: controller.signal,
              read: (signal) => dataProvider.getCatalogSyncRun(res.id, { signal }),
              onProgress: (p) =>
                setSyncInfo((prev) => ({
                  ...prev,
                  status: 'running',
                  message: `Đang đồng bộ SumiStore... Trang ${p.pages}, ${p.productsSeen} sản phẩm.`,
                })),
            });
            if (run.status === 'SUCCEEDED') {
              notifications.success(
                'catalogSync',
                `${run.productsWritten} sản phẩm SumiStore đã được cập nhật.`,
                toastId,
              );
              setSyncInfo((prev) => ({
                ...prev,
                status: 'success',
                lastSyncedAt: run.completedAt,
                message: `Đồng bộ SumiStore hoàn tất: ${run.productsWritten} sản phẩm đã cập nhật.`,
              }));
              await Promise.allSettled([
                fetchProducts(controller.signal),
                refreshProductStats(controller.signal),
                refreshHealth('sumistore', controller.signal),
              ]);
              void refreshBadges({ force: true });
            } else {
              throw new AdminApiError('', 422, 'SYNC_FAILED');
            }
          }
        } catch (err: unknown) {
          notifications.error(err, 'catalogSync', toastId);
          setSyncInfo((prev) => ({
            ...prev,
            status: 'failed',
            message: friendlyError(err, 'catalogSync'),
          }));
        } finally {
          finish();
        }
      } else {
        // ALL suppliers: trigger both independently
        const toastId = notifications.pending('catalogSync', 'Đang đồng bộ tất cả nguồn hàng (SumiStore & CanBoSo)...');
        let canbosoOk = false;
        let sumistoreOk = false;
        const errors: string[] = [];

        // 1. CanBoSo
        try {
          await dataProvider.syncCatalogSupplier('canboso', { signal: controller.signal });
          canbosoOk = true;
        } catch (cErr) {
          errors.push(`CanBoSo: ${friendlyError(cErr, 'catalogSync')}`);
        }

        // 2. SumiStore
        try {
          const res = await dataProvider.syncCatalogSupplier('sumistore', { signal: controller.signal });
          if (res.mode === 'RUN') {
            const run = await pollCatalogSyncRun({
              signal: controller.signal,
              read: (signal) => dataProvider.getCatalogSyncRun(res.id, { signal }),
              onProgress: (p) =>
                setSyncInfo((prev) => ({
                  ...prev,
                  status: 'running',
                  message: `Đang đồng bộ SumiStore... Trang ${p.pages}, ${p.productsSeen} sản phẩm.`,
                })),
            });
            if (run.status === 'SUCCEEDED') {
              sumistoreOk = true;
            } else {
              errors.push('SumiStore: Tiến trình đồng bộ thất bại');
            }
          }
        } catch (sErr) {
          errors.push(`SumiStore: ${friendlyError(sErr, 'catalogSync')}`);
        }

        finish();

        if (canbosoOk && sumistoreOk) {
          notifications.success('catalogSync', 'Đã đồng bộ thành công cả SumiStore và CanBoSo.', toastId);
          setSyncInfo((prev) => ({
            ...prev,
            status: 'success',
            lastSyncedAt: new Date().toISOString(),
            message: 'Đồng bộ toàn bộ nguồn hàng thành công.',
          }));
        } else if (canbosoOk || sumistoreOk) {
          notifications.warning(
            'Đồng bộ hoàn tất một phần',
            `Thành công: ${canbosoOk ? 'CanBoSo' : 'SumiStore'}. Lỗi: ${errors.join('; ')}`,
          );
          setSyncInfo((prev) => ({
            ...prev,
            status: 'stale',
            lastSyncedAt: new Date().toISOString(),
            message: `Một số nguồn gặp lỗi: ${errors.join('; ')}`,
          }));
        } else {
          notifications.error(new Error(errors.join('; ')), 'catalogSync', toastId);
          setSyncInfo((prev) => ({
            ...prev,
            status: 'failed',
            message: errors.join('; '),
          }));
        }

        await Promise.allSettled([
          fetchProducts(controller.signal),
          refreshProductStats(controller.signal),
          refreshHealth('ALL', controller.signal),
        ]);
        void refreshBadges({ force: true });
      }
    } finally {
      finish();
    }
  };

  // Check supplier stock for a single product without routing CanBoSo to SumiStore legacy sync
  const handleCheckStock = async (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product || checkingStockId === productId) return;

    const supplierId = (product.supplierId || product.supplier?.id || 'sumistore').toLowerCase();
    setCheckingStockId(productId);
    const controller = new AbortController();

    try {
      if (supplierId === 'canboso') {
        // CanBoSo is snapshot-based
        await dataProvider.syncCatalogSupplier('canboso', { signal: controller.signal });
        notifications.info('Đã kiểm tra tồn kho CanBoSo', 'Dữ liệu tồn kho CanBoSo đã được làm mới.');
        await Promise.allSettled([
          fetchProducts(controller.signal),
          refreshProductStats(controller.signal),
          refreshHealth('canboso', controller.signal),
        ]);
      } else {
        // SumiStore
        if (!product.supplier?.externalId) {
          notifications.info('Chưa có mã nguồn', 'Sản phẩm chưa có mã định danh từ nguồn hàng.');
          return;
        }
        const started = await dataProvider.triggerCatalogSync(
          { kind: 'PRODUCT', productId: product.supplier.externalId },
          { signal: controller.signal },
        );
        if (started.id && started.status === 'RUNNING') {
          const run = await pollCatalogSyncRun({
            signal: controller.signal,
            read: (signal) => dataProvider.getCatalogSyncRun(started.id, { signal }),
            onProgress: () => {},
          });
          if (run.status === 'SUCCEEDED') {
            notifications.info('Đã kiểm tra tồn kho SumiStore', 'Dữ liệu tồn kho sản phẩm đã được cập nhật.');
            await Promise.allSettled([
              fetchProducts(controller.signal),
              refreshProductStats(controller.signal),
              refreshHealth('sumistore', controller.signal),
            ]);
          }
        }
      }
    } catch (err) {
      if (!handleAuthError(err)) {
        notifications.error(err, 'stockCheck');
      }
    } finally {
      setCheckingStockId(null);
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
      await refreshProductStats().catch(() =>
        setMetadataError('Đã lưu nhưng chưa tải lại được thống kê.'),
      );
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
        ...(data.status !== undefined && (data.status === 'ACTIVE') !== target?.isPublished
          ? { isPublished: data.status === 'ACTIVE' }
          : {}),
      });

      setProducts((prev) => prev.map((p) => (p.id === productId ? productView(updated) : p)));
      await refreshProductStats().catch(() =>
        setMetadataError('Đã lưu nhưng chưa tải lại được thống kê.'),
      );

      notifications.success(
        'productSave',
        data.salePriceVnd !== null
          ? `Giá bán ${formatCurrencyVnd(data.salePriceVnd)} đã được lưu.`
          : undefined,
      );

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

  const handleImageUpdated = (productId: string, newImageUrl: string | null, newVersion: number) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId ? { ...p, websiteImageUrl: newImageUrl, version: newVersion } : p
      )
    );
    setSelectedProduct((prev) =>
      prev && prev.id === productId ? { ...prev, websiteImageUrl: newImageUrl, version: newVersion } : prev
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
          <p role="alert" className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200">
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
                syncInfo.status === 'running'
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
              icon={
                syncInfo.status === 'running' ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : undefined
              }
              title={syncInfo.message || syncMeta.description}
            >
              {syncInfo.status === 'running'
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
                  fetchProducts();
                  refreshProductStats();
                  refreshHealth();
                  void refreshBadges({ force: true });
                }}
                disabled={isTableLoading}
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
                disabled={syncInfo.status === 'running'}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncInfo.status === 'running' ? 'animate-spin' : ''}`}
                />
                <span>{syncInfo.status === 'running' ? 'Đang đồng bộ...' : 'Đồng bộ nguồn hàng'}</span>
              </button>
            </>
          }
        />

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
                    value={selectedCategory}
                    disabled={categoriesList.length === 0}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="min-w-0 flex-1 sm:flex-none max-w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="ALL">
                      {categoriesList.length === 0 ? 'Tất cả danh mục' : `Tất cả danh mục (${categoriesList.length})`}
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
                    value={supplierFilter}
                    onChange={(e) => handleSupplierChange(e.target.value as 'ALL' | 'sumistore' | 'canboso')}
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
                {(
                  [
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
                      count: productStats?.disabled ?? '—',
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
                      count: productStats?.unpriced ?? '—',
                      countTone: 'warning' as BadgeTone,
                    },
                    {
                      id: 'ATTENTION' as FilterTab,
                      label: 'Cần chú ý',
                      count: attentionProducts ?? '—',
                      countTone: 'warning' as BadgeTone,
                    },
                  ]
                ).map((tab) => (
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
              {(search || selectedCategory !== 'ALL' || statusFilter !== 'ALL' || supplierFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSelectedCategory('ALL');
                    setStatusFilter('ALL');
                    setSupplierFilter('ALL');
                    setSortField('default');
                    setPage(1);
                  }}
                  className="text-brand-600 hover:underline text-xs font-medium"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>

            {/* Product Table & Mobile Cards */}
            {isTableLoading ? (
              <ProductsTableSkeleton rows={8} />
            ) : sortedProducts.length === 0 ? (
              <EmptyState
                title="Không tìm thấy sản phẩm"
                description="Thử đổi từ khóa hoặc bộ lọc."
                actionText="Xóa toàn bộ bộ lọc"
                onAction={() => {
                  setSearch('');
                  setSelectedCategory('ALL');
                  setStatusFilter('ALL');
                  setSupplierFilter('ALL');
                  setSortField('default');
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
                                      supplierId={product.supplierId || product.supplier?.id || 'sumistore'}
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
                    stale={product.warnings?.includes('SUPPLIER_DATA_STALE') || Boolean(product.supplierAvailability?.checkedAt && product.lastSyncedAt && Date.parse(product.supplierAvailability.checkedAt) >= Date.parse(product.lastSyncedAt) && product.supplierAvailability.freshness === 'STALE')}
                                  status={
                                    checkingStockId === product.id
                                      ? 'UPDATING'
                                      : product.stockStatus ??
                                        (product.availableStock === 0
                                          ? 'OUT_OF_STOCK'
                                          : product.availableStock !== null
                                          ? 'IN_STOCK'
                                          : 'UNKNOWN')
                                  }
                                  availableStock={product.availableStock}
                                  checkedAt={product.supplierAvailability?.checkedAt || product.lastSyncedAt}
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
                                    disabled={checkingStockId === product.id || mutatingId === product.id}
                                    title="Kiểm tra lại tồn kho nguồn"
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-brand-600 hover:bg-brand-50 transition-colors disabled:opacity-50"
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
                                supplierId={product.supplierId || product.supplier?.id || 'sumistore'}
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
                    stale={product.warnings?.includes('SUPPLIER_DATA_STALE') || Boolean(product.supplierAvailability?.checkedAt && product.lastSyncedAt && Date.parse(product.supplierAvailability.checkedAt) >= Date.parse(product.lastSyncedAt) && product.supplierAvailability.freshness === 'STALE')}
                                status={
                                  checkingStockId === product.id
                                    ? 'UPDATING'
                                    : product.stockStatus ??
                                      (product.availableStock === 0
                                        ? 'OUT_OF_STOCK'
                                        : product.availableStock !== null
                                        ? 'IN_STOCK'
                                        : 'UNKNOWN')
                                }
                                availableStock={product.availableStock}
                                checkedAt={product.supplierAvailability?.checkedAt || product.lastSyncedAt}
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
                            disabled={checkingStockId === product.id || mutatingId === product.id}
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
            setSelectedProduct(latest);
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
