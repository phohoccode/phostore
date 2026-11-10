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
  ChevronLeft,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { ProductStatusBadge, SupplierStockBadge } from '@/components/StatusBadge';
import { ProductPriceDrawer } from '@/components/ProductPriceDrawer';
import { KpiCard } from '@/components/KpiCard';
import { ProductsLoadingSkeleton, ProductsTableSkeleton } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatRelativeTimeVi,
  formatShortDateTimeVi,
  SYNC_STATE_META,
} from '@/lib/formatters';
import { AdminProduct, ProductStatus, SyncState, CatalogSyncInfo } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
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

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';
type FilterTab = 'ALL' | 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNPRICED' | 'ATTENTION';
type SortField = 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';

export default function ProductsPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();

  const [viewMode, setViewMode] = useState<ViewMode>('LOADING');
  const [isTableLoading, setIsTableLoading] = useState(false);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [productStats, setProductStats] = useState<{
    total: number;
    active: number;
    disabled: number;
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
  const [sortField, setSortField] = useState<SortField>('default');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('status');
    if (status && ['ACTIVE','DISABLED','OUT_OF_STOCK','UNPRICED','ATTENTION'].includes(status)) setStatusFilter(status as FilterTab);
    setSearch(params.get('search') ?? '');
  }, []);

  // Poll timer ref for sync run
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const syncAbortRef = useRef<AbortController | null>(null);
  const syncStartingRef = useRef(false);
  const syncToastRef = useRef<string | null>(null);
  const hasLoadedProductsRef = useRef(false);
  const queryKey = JSON.stringify([debouncedSearch, selectedCategory, statusFilter, sortField]);
  const previousQueryRef = useRef(queryKey);

  // Load products from data provider
  const fetchProducts = useCallback(
    async (signal?: AbortSignal) => {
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
          },
          { signal },
        );

        if (signal?.aborted) return;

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
          statusFilter === 'ALL'
        ) {
          setViewMode('EMPTY');
        } else {
          setViewMode('NORMAL');
        }
        return true;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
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
      handleAuthError,
    ],
  );

  const currentFetchProducts = useRef(fetchProducts);
  currentFetchProducts.current = fetchProducts;

  const refreshProductStats = useCallback(
    async (signal?: AbortSignal) => {
      const stats = await dataProvider.getCatalogProductStats({ signal });
      if (signal?.aborted) return stats;
      setProductStats(stats);
      setSyncInfo((prev) => ({
        ...prev,
        totalItems: stats.total,
        activeItems: stats.active,
        outOfStockItems: stats.outOfStock,
        attentionItems: stats.attention,
      }));
      return stats;
    },
    [dataProvider],
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      refreshProductStats(controller.signal),
      dataProvider.getCatalogHealth({ signal: controller.signal }),
    ])
      .then(([, health]) => {
        if (controller.signal.aborted) return;
        setSyncInfo((prev) => ({
          ...prev,
          lastSyncedAt: health.lastSuccessfulSyncAt,
          status:
            health.latestRun?.status === 'FAILED'
              ? 'failed'
              : health.supplierHealth === 'DEGRADED'
                ? 'stale'
                : health.lastSuccessfulSyncAt
                  ? 'success'
                  : 'idle',
        }));
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        handleAuthError(err);
        setMetadataError(
          'Không thể tải thống kê hoặc trạng thái đồng bộ. Tải lại trang để thử lại.',
        );
      });
    return () => controller.abort();
  }, [refreshProductStats, handleAuthError, dataProvider]);

  // Load categories once with cleanup
  useEffect(() => {
    const controller = new AbortController();
    dataProvider
      .getCatalogCategories({ signal: controller.signal })
      .then((cats) => {
        if (controller.signal.aborted) return;
        setCategoriesList(cats);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        handleAuthError(err);
        setMetadataError('Không thể tải danh mục phân loại. Tải lại trang để thử lại.');
      });

    return () => {
      controller.abort();
    };
  }, [dataProvider, handleAuthError]);

  // Reload products whenever query parameters change
  useEffect(() => {
    if (previousQueryRef.current !== queryKey) {
      previousQueryRef.current = queryKey;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const controller = new AbortController();
    fetchProducts(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchProducts, queryKey, page]);

  // Cleanup polling timer on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      syncAbortRef.current?.abort();
      if (syncToastRef.current) {
        notifications.dismiss(syncToastRef.current);
        notifications.warning(
          'Đã dừng theo dõi đồng bộ',
          'Tiến trình trên máy chủ có thể vẫn đang chạy. Hãy kiểm tra trạng thái khi quay lại.',
        );
      }
    };
  }, [notifications]);

  // Derived KPI calculations
  const totalProducts = productStats?.total ?? null;
  const activeProducts = productStats?.active ?? null;
  const outOfStockProducts = productStats?.outOfStock ?? null;
  const attentionProducts = productStats?.attention ?? null;

  // Categories list names
  const categoryNames = ['ALL', ...categoriesList.map((c) => c.name)];

  // POST starts a job; only its terminal status confirms completion.
  const handleTriggerSync = async (productId?: string) => {
    if (syncStartingRef.current) return;
    syncStartingRef.current = true;
    if (productId) setCheckingStockId(productId);
    const controller = new AbortController();
    syncAbortRef.current = controller;
    const toastId = notifications.pending('catalogSync', 'Đang bắt đầu đồng bộ danh mục.');
    syncToastRef.current = toastId;
    const finish = () => {
      syncStartingRef.current = false;
      setCheckingStockId(null);
      syncToastRef.current = null;
    };
    const fail = (error: unknown, failedToastId = toastId) => {
      finish();
      if (controller.signal.aborted) {
        notifications.dismiss(failedToastId);
        return;
      }
      if (handleAuthError(error)) {
        notifications.dismiss(failedToastId);
        return;
      }
      setSyncInfo((prev) => ({
        ...prev,
        status: 'stale',
        message: friendlyError(error, 'catalogSync'),
      }));
      notifications.error(error, 'catalogSync', failedToastId);
    };
    const beginPolling = (runId: string, activeToastId: string) => {
      let polls = 0;
      const poll = async () => {
        if (controller.signal.aborted) return;
        if (++polls > 40) {
          fail(new AdminApiError('', 0, 'SYNC_TIMEOUT'), activeToastId);
          return;
        }
        try {
          const run = await dataProvider.getCatalogSyncRun(runId, {
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (run.status === 'RUNNING') {
            setSyncInfo((prev) => ({
              ...prev,
              status: 'running',
              message: `Đã bắt đầu đồng bộ. Đang đọc trang ${run.pages}, đã thấy ${run.productsSeen} sản phẩm.`,
            }));
            pollTimerRef.current = setTimeout(poll, 1500);
            return;
          }
          if (run.status !== 'SUCCEEDED') {
            fail(new AdminApiError('', 422, 'SYNC_FAILED'), activeToastId);
            return;
          }
          if (
            !Number.isSafeInteger(run.productsWritten) ||
            run.productsWritten < 0 ||
            !run.completedAt
          )
            throw new AdminApiError('', 502, 'MALFORMED_RESPONSE');
          const [loaded, stats] = await Promise.all([
            currentFetchProducts.current(controller.signal),
            refreshProductStats(controller.signal)
              .then(() => true)
              .catch(() => false),
          ]);
          if (controller.signal.aborted) return;
          finish();
          setSyncInfo((prev) => ({
            ...prev,
            status: 'success',
            lastSyncedAt: run.completedAt,
            message: `Đồng bộ hoàn tất: ${run.productsWritten} sản phẩm đã cập nhật.`,
          }));
          if (loaded && stats)
            notifications.success(
              'catalogSync',
              `${run.productsWritten} sản phẩm đã được cập nhật.`,
              activeToastId,
            );
          else {
            notifications.dismiss(activeToastId);
            notifications.warning(
              'Đồng bộ đã hoàn tất',
              'Chưa tải lại được đầy đủ dữ liệu màn hình. Hãy tải lại trang để kiểm tra.',
            );
            setMetadataError('Đã đồng bộ nhưng chưa tải lại được đầy đủ dữ liệu.');
          }
        } catch (error) {
          fail(error, activeToastId);
        }
      };
      if (!controller.signal.aborted) pollTimerRef.current = setTimeout(poll, 1000);
    };
    setSyncInfo((prev) => ({ ...prev, status: 'running' }));
    try {
      const target = productId ? await dataProvider.getCatalogProduct(productId, { signal: controller.signal }) : null;
      const started = await dataProvider.triggerCatalogSync(
        target ? { kind: 'PRODUCT', productId: target.supplier.externalId } : { kind: 'FULL' },
        { signal: controller.signal },
      );
      if (!started.id || started.status !== 'RUNNING')
        throw new AdminApiError('', 502, 'MALFORMED_RESPONSE');
      beginPolling(started.id, toastId);
    } catch (error) {
      // A scheduled sync can win the database lock in the small window between
      // the click and the POST. Adopt that run instead of showing a terminal error.
      if (error instanceof AdminConflictError && error.code === 'SYNC_ALREADY_RUNNING') {
        try {
          const activeRun = (await dataProvider.getCatalogSyncRuns({ signal: controller.signal }))
            .find((run) => run.status === 'RUNNING');
          if (activeRun) {
            notifications.dismiss(toastId);
            const followToastId = notifications.pending(
              'catalogSync',
              'Đang theo dõi tiến trình đồng bộ hiện có.',
            );
            syncToastRef.current = followToastId;
            setSyncInfo((prev) => ({
              ...prev,
              status: 'running',
              message: 'Đang theo dõi tiến trình đồng bộ hiện có.',
            }));
            beginPolling(activeRun.id, followToastId);
            return;
          }
        } catch (adoptError) {
          fail(adoptError);
          return;
        }
      }
      fail(error);
    }
  };

  // Check supplier stock for a single product (P15)
  const handleCheckStock = (productId: string) => handleTriggerSync(productId);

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
    },
  ) => {
    if (mutationLocks.current.has(productId)) throw new Error('MUTATION_IN_PROGRESS');
    mutationLocks.current.add(productId);
    setIsSaving(true);
    setConflictError(null);

    const target = products.find((p) => p.id === productId);

    try {
      if (!target?.version) throw new Error('PRODUCT_VERSION_REQUIRED');
      const updated = await dataProvider.updateCatalogProduct(productId, {
        version: target.version,
        title: data.customTitle,
        description: data.description,
        salePriceVnd: data.salePriceVnd,
        // Only send a publish mutation when the operator actually changed
        // the publish toggle. Re-saving price/text on an already published
        // product must not re-run the activation gate just because supplier
        // freshness changed between reads.
        ...(data.status !== undefined && (data.status === 'ACTIVE') !== target.isPublished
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

  // Filtered & Sorted products list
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
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${syncMeta.badgeClass}`}
              title={syncMeta.description}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${syncMeta.dotClass}`} />
              {syncMeta.label}
            </span>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  fetchProducts();
                  refreshProductStats();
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
                <span>{syncInfo.status === 'running' ? 'Đang đồng bộ...' : 'Đồng bộ từ SumiStore'}</span>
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
                subValue="Danh mục đối tác SumiStore"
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
                  outOfStockProducts !== null && outOfStockProducts > 0 ? 'warning' : 'default'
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
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm theo tên sản phẩm, gói dịch vụ..."
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:border-brand-500 transition-colors"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                    >
                      Xóa
                    </button>
                  )}
                </div>

                {/* Category Selector */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
                    Danh mục:
                  </span>
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 cursor-pointer transition-colors"
                  >
                    <option value="ALL">Tất cả danh mục ({categoryNames.length - 1})</option>
                    {categoriesList.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.productCount})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sort Field */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
                    Sắp xếp:
                  </span>
                  <select
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as SortField)}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 font-medium focus:bg-white focus:border-brand-500 cursor-pointer transition-colors"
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
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                {[
                  { id: 'ALL' as FilterTab, label: 'Tất cả', count: totalProducts ?? '—' },
                  { id: 'ACTIVE' as FilterTab, label: 'Đang bán', count: activeProducts ?? '—' },
                  {
                    id: 'DISABLED' as FilterTab,
                    label: 'Tạm ẩn',
                    count: productStats?.disabled ?? '—',
                  },
                  {
                    id: 'OUT_OF_STOCK' as FilterTab,
                    label: 'Hết hàng',
                    count: outOfStockProducts ?? '—',
                  },
                  {
                    id: 'UNPRICED' as FilterTab,
                    label: 'Chưa đặt giá',
                    count: productStats?.unpriced ?? '—',
                    badgeColor: 'bg-amber-100 text-amber-800',
                  },
                  {
                    id: 'ATTENTION' as FilterTab,
                    label: 'Cần chú ý',
                    count: attentionProducts ?? '—',
                    badgeColor: 'bg-rose-100 text-rose-800',
                  },
                ].map((tab) => {
                  const isActive = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-slate-900 text-white font-semibold shadow-xs'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                          isActive
                            ? 'bg-slate-700 text-white'
                            : tab.badgeColor || 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Results counter & pagination indicators */}
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span>
                Hiển thị <strong>{sortedProducts.length}</strong> / {totalCount} sản phẩm (Trang{' '}
                {page} / {totalPages})
              </span>
              {(search || selectedCategory !== 'ALL' || statusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSelectedCategory('ALL');
                    setStatusFilter('ALL');
                    setSortField('default');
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
                              className={`hover:bg-slate-50/80 transition-colors ${
                                isUnpriced ? 'bg-amber-50/20' : ''
                              }`}
                            >
                              {/* Product Title */}
                              <td className="py-2.5 px-3.5 font-semibold text-slate-900 max-w-xs">
                                <div className="space-y-0.5">
                                  <div className="leading-snug">{product.title}</div>
                                  {product.customTitle && product.customTitle !== product.title && (
                                    <div className="text-[11px] text-brand-700 font-medium flex items-center gap-1">
                                      <Tag className="w-3 h-3 text-brand-500" />
                                      Tên bot: {product.customTitle}
                                    </div>
                                  )}
                                  {product.supplierPriceChangeNote && (
                                    <span className="inline-block text-[10px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.2 rounded">
                                      {product.supplierPriceChangeNote}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Category */}
                              <td className="py-2.5 px-3.5 text-slate-500 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px]">
                                  {product.categoryName}
                                </span>
                              </td>

                              {/* Supplier Cost (Admin Only) */}
                              <td className="py-2.5 px-3.5 text-slate-600 whitespace-nowrap font-medium font-mono tabular-nums">
                                {formatCurrencyVnd(cost, 'Chưa xác định')}
                              </td>

                              {/* Sale Price */}
                              <td className="py-2.5 px-3.5 whitespace-nowrap font-mono tabular-nums">
                                {isUnpriced ? (
                                  <span className="text-amber-700 font-semibold text-xs bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-block">
                                    Chưa đặt giá
                                  </span>
                                ) : (
                                  <span className="font-bold text-slate-900 text-sm">
                                    {formatCurrencyVnd(product.salePriceVnd)}
                                  </span>
                                )}
                              </td>

                              {/* Margin */}
                              <td className="py-2.5 px-3.5 whitespace-nowrap font-mono tabular-nums">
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
                              <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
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
                              <td className="py-2.5 px-3.5 whitespace-nowrap">
                                {isUnpriced ? (
                                  <span className="inline-flex whitespace-nowrap shrink-0 px-2.5 py-1 rounded-full text-xs font-medium border bg-amber-50 text-amber-800 border-amber-300">
                                    Chờ đặt giá
                                  </span>
                                ) : product.isPublished ? (
                                  product.effectiveSellable === false ? (
                                    <span
                                      title={
                                        product.warnings?.includes('TITLE_APPROVAL_REQUIRED')
                                          ? 'Cần duyệt tên hiển thị trước khi hiện trên bot'
                                          : 'Chủ shop đang bật bán nhưng nguồn hàng tạm dừng hoặc hết'
                                      }
                                      className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-amber-50 text-amber-800 border-amber-200"
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-amber-500" />
                                      <span>
                                        {product.warnings?.includes('TITLE_APPROVAL_REQUIRED')
                                          ? 'Đang bán (Chưa duyệt tên)'
                                          : 'Đang bán (Tạm ngừng do nguồn)'}
                                      </span>
                                    </span>
                                  ) : (
                                    <span
                                      title="Đang mở bán trên bot"
                                      className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-emerald-50 text-emerald-700 border-emerald-200"
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-emerald-500" />
                                      <span>Đang bán</span>
                                    </span>
                                  )
                                ) : (
                                  <span
                                    title="Chủ shop đã tắt bán"
                                    className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-slate-100 text-slate-600 border-slate-200"
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-slate-400" />
                                    <span>Tắt bán</span>
                                  </span>
                                )}
                              </td>

                              {/* Actions */}
                              <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleCheckStock(product.id)}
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
                                    onClick={() => handleToggleStatus(product.id)}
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
                                    onClick={() => {
                                      setSelectedProduct(product);
                                      setConflictError(null);
                                      setDrawerOpen(true);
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
                  <div className="p-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      Trang <strong>{page}</strong> trên tổng số <strong>{totalPages}</strong> (
                      {totalCount} sản phẩm)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-medium disabled:opacity-40 hover:bg-slate-50 transition-colors flex items-center gap-1"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        Trước
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-medium disabled:opacity-40 hover:bg-slate-50 transition-colors flex items-center gap-1"
                      >
                        Sau
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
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
                        className={`p-4 rounded-2xl border bg-white shadow-subtle space-y-3 ${
                          isUnpriced ? 'border-amber-200 bg-amber-50/10' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 mb-1 inline-block whitespace-nowrap shrink-0">
                              {product.categoryName}
                            </span>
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
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
                              Chưa đặt giá
                            </span>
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
                          <div>
                            <span className="text-slate-400 text-[11px] flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Giá vốn:
                            </span>
                            <div className="font-semibold text-slate-700">
                              {formatCurrencyVnd(cost, 'Chưa xác định')}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Giá bán Bot:</span>
                            <div className="font-bold text-brand-700 text-sm">
                              {isUnpriced
                                ? 'Chưa đặt giá'
                                : formatCurrencyVnd(product.salePriceVnd)}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Nguồn hàng:</span>
                            <div className="mt-0.5">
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
                          <div>
                            <span className="text-slate-400 text-[11px]">Lãi gộp:</span>
                            <div className="font-semibold text-slate-800">
                              {isUnpriced || profit === null
                                ? 'Chưa xác định'
                                : `${profit > 0 ? '+' : ''}${formatCurrencyVnd(profit)}`}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProduct(product);
                              setConflictError(null);
                              setDrawerOpen(true);
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-slate-900 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-xs"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{isUnpriced ? 'Thiết lập giá' : 'Chỉnh sửa giá'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCheckStock(product.id)}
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
                            onClick={() => handleToggleStatus(product.id)}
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
                  <div className="p-3 bg-white rounded-2xl border border-slate-200 flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40"
                    >
                      Trước
                    </button>
                    <span className="text-slate-600 font-medium">
                      Trang {page} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40"
                    >
                      Sau
                    </button>
                  </div>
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
      />
    </AdminShell>
  );
}
