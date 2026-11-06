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
  Info,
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
import { ProductStatusBadge } from '@/components/StatusBadge';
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

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';
type FilterTab = 'ALL' | 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNPRICED' | 'ATTENTION';
type SortField = 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';

export default function ProductsPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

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
  const [conflictError, setConflictError] = useState<string | null>(null);
  const mutationLocks = useRef(new Set<string>());
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);

  // Filters & Search
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('ALL');
  const [sortField, setSortField] = useState<SortField>('default');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Poll timer ref for sync run
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const syncAbortRef = useRef<AbortController | null>(null);
  const syncStartingRef = useRef(false);
  const hasLoadedProductsRef = useRef(false);
  const queryKey = JSON.stringify([debouncedSearch, selectedCategory, statusFilter, sortField]);
  const previousQueryRef = useRef(queryKey);

  // Load products from data provider
  const fetchProducts = useCallback(async (signal?: AbortSignal) => {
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
        { signal }
      );

      if (signal?.aborted) return;

      // Transform CatalogProductDto to AdminProduct
      const mapped = res.items.map(productView);

      setProducts(mapped);
      setTotalCount(res.total);
      hasLoadedProductsRef.current = true;
      setIsTableLoading(false);

      if (res.total === 0 && !debouncedSearch && selectedCategory === 'ALL' && statusFilter === 'ALL') {
        setViewMode('EMPTY');
      } else {
        setViewMode('NORMAL');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (handleAuthError(err)) return;
      setIsTableLoading(false);
      setViewMode('ERROR');
    }
  }, [dataProvider, page, limit, debouncedSearch, selectedCategory, statusFilter, sortField, handleAuthError]);

  const refreshProductStats = useCallback(async (signal?: AbortSignal) => {
    const stats = await dataProvider.getCatalogProductStats({ signal });
    if (signal?.aborted) return stats;
    setProductStats(stats);
    setSyncInfo((prev) => ({ ...prev, totalItems: stats.total, activeItems: stats.active, outOfStockItems: stats.outOfStock, attentionItems: stats.attention }));
    return stats;
  }, [dataProvider]);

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
          status: health.latestRun?.status === 'FAILED' ? 'failed' : health.supplierHealth === 'DEGRADED' ? 'stale' : health.lastSuccessfulSyncAt ? 'success' : 'idle',
        }));
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        handleAuthError(err);
        setMetadataError('Không thể tải thống kê hoặc trạng thái đồng bộ. Tải lại trang để thử lại.');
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
    };
  }, []);

  // Derived KPI calculations
  const totalProducts = productStats?.total ?? null;
  const activeProducts = productStats?.active ?? null;
  const outOfStockProducts = productStats?.outOfStock ?? null;
  const attentionProducts = productStats?.attention ?? null;

  // Categories list names
  const categoryNames = ['ALL', ...categoriesList.map((c) => c.name)];

  // Catalog sync trigger & polling implementation (Section 4A)
  const handleTriggerSync = async () => {
    if (syncStartingRef.current) return;
    syncStartingRef.current = true;
    const controller = new AbortController();
    syncAbortRef.current?.abort();
    syncAbortRef.current = controller;
    try {
      setSyncInfo((prev) => ({ ...prev, status: 'running' }));
      setToastMessage('Đang khởi tạo tiến trình đồng bộ từ SumiStore Partner API...');

      const triggerRes = await dataProvider.triggerCatalogSync({ kind: 'FULL' }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const runId = triggerRes.id;

      let pollCount = 0;
      const MAX_POLLS = 40; // Giới hạn tối đa ~60s để tránh lặp vô hạn

      // Start polling status
      const poll = async () => {
        if (controller.signal.aborted) return;
        pollCount++;
        if (pollCount > MAX_POLLS) {
          setSyncInfo((prev) => ({
            ...prev,
            status: 'stale',
            message: 'Chưa xác định kết quả đồng bộ. Tải lại trang để kiểm tra.',
          }));
          setToastMessage('Tiến trình đồng bộ quá thời gian chờ. Vui lòng kiểm tra lại sau.');
          syncStartingRef.current = false;
          return;
        }

        try {
          const run = await dataProvider.getCatalogSyncRun(runId, { signal: controller.signal });
          if (controller.signal.aborted) return;
          if (run.status === 'RUNNING') {
            setSyncInfo((prev) => ({
              ...prev,
              status: 'running',
              message: `Đang quét trang ${run.pages}, đã đọc ${run.productsSeen} sản phẩm...`,
            }));
            pollTimerRef.current = setTimeout(poll, 1500);
          } else if (run.status === 'SUCCEEDED') {
            syncStartingRef.current = false;
            setSyncInfo({
              status: 'success',
              lastSyncedAt: run.completedAt,
              totalItems: run.productsWritten,
              activeItems: productStats?.active ?? 0,
              outOfStockItems: productStats?.outOfStock ?? 0,
              attentionItems: productStats?.attention ?? 0,
              message: `Đồng bộ hoàn tất thành công: ${run.productsWritten} sản phẩm đã cập nhật.`,
            });
            setToastMessage(`Đồng bộ danh mục thành công (${run.productsWritten} sản phẩm đã ghi nhận).`);
            setTimeout(() => setToastMessage(null), 4000);
            fetchProducts(controller.signal);
            refreshProductStats(controller.signal).catch(() => setMetadataError('Đã đồng bộ nhưng chưa tải lại được thống kê.'));
          } else {
            syncStartingRef.current = false;
            setSyncInfo((prev) => ({
              ...prev,
              status: 'failed',
              message: 'Chưa thể đồng bộ danh mục. Vui lòng thử lại.',
            }));
            setToastMessage('Chưa thể đồng bộ danh mục. Vui lòng thử lại.');
            setTimeout(() => setToastMessage(null), 4000);
          }
        } catch (err) {
          if (controller.signal.aborted) return;
          syncStartingRef.current = false;
          if (handleAuthError(err)) return;
          setSyncInfo((prev) => ({ ...prev, status: 'stale', message: 'Chưa xác định kết quả đồng bộ. Tải lại trang để kiểm tra.' }));
        }
      };

      pollTimerRef.current = setTimeout(poll, 1000);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      syncStartingRef.current = false;
      if (handleAuthError(err)) return;
      if (err instanceof AdminConflictError) {
        setSyncInfo((prev) => ({ ...prev, status: 'idle' }));
        setToastMessage('Đang có tiến trình đồng bộ khác đang chạy. Vui lòng chờ tiến trình hoàn tất.');
      } else if (
        err instanceof AdminSupplierConsentMissingError ||
        (err instanceof AdminApiError && err.code === 'SUPPLIER_CONFIG_OR_CONSENT_MISSING')
      ) {
        setSyncInfo((prev) => ({
          ...prev,
          status: 'failed',
          message: 'Chưa thiết lập kết nối với nhà cung cấp.',
        }));
        setToastMessage('Chưa thiết lập kết nối với nhà cung cấp. Kiểm tra cấu hình để đồng bộ.');
      } else {
        setSyncInfo((prev) => ({ ...prev, status: 'failed' }));
        setToastMessage(err instanceof Error ? err.message : 'Không thể bắt đầu đồng bộ. Vui lòng thử lại.');
      }
      setTimeout(() => setToastMessage(null), 5000);
    }
  };

  // Toggle status
  const handleToggleStatus = async (productId: string) => {
    const target = products.find((p) => p.id === productId);
    if (!target || mutationLocks.current.has(productId) || !target.version) return;

    if (!target.isPublished && (target.salePriceVnd === null || target.salePriceVnd <= 0 || target.isPriceConfigured === false)) {
      setToastMessage(
        'Không thể mở bán: Sản phẩm chưa được thiết lập giá bán (> 0 VND). Vui lòng đặt giá trước.'
      );
      setTimeout(() => setToastMessage(null), 4000);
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
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? productView(updated) : p))
      );
      refreshProductStats().catch(() => setMetadataError('Đã lưu nhưng chưa tải lại được thống kê.'));
      const nextStatusText = updated.isPublished ? 'Đã bật bán' : 'Tạm ẩn';
      setToastMessage(`Đã chuyển trạng thái sản phẩm sang "${nextStatusText}".`);
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      if (err instanceof AdminConflictError) {
        setToastMessage('Xung đột phiên bản: Sản phẩm đã bị sửa đổi ở phiên khác. Vui lòng tải lại trang.');
      } else if (err instanceof AdminApiError && err.code === 'PUBLISH_VALIDATION_FAILED') {
        setToastMessage(err.message);
      } else {
        setToastMessage('Không thể thay đổi trạng thái sản phẩm.');
      }
      setTimeout(() => setToastMessage(null), 4000);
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
    }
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

      setProducts((prev) => prev.map(p => p.id === productId ? productView(updated) : p));
      refreshProductStats().catch(() => setMetadataError('Đã lưu nhưng chưa tải lại được thống kê.'));

      setToastMessage(
        data.salePriceVnd !== null
          ? `Đã lưu cập nhật giá bán thành công: ${formatCurrencyVnd(data.salePriceVnd)}.`
          : 'Đã lưu sản phẩm với trạng thái Chưa đặt giá.'
      );
      setTimeout(() => setToastMessage(null), 3500);

      setDrawerOpen(false);
      setSelectedProduct(null);
    } catch (err: unknown) {
      if (err instanceof AdminConflictError) {
        setConflictError(err.message);
      } else if (err instanceof AdminApiError && err.code === 'PUBLISH_VALIDATION_FAILED') {
        setToastMessage(err.message);
        setTimeout(() => setToastMessage(null), 5000);
      } else {
        handleAuthError(err);
        setToastMessage('Lỗi khi lưu sản phẩm. Vui lòng kiểm tra lại dữ liệu.');
        setTimeout(() => setToastMessage(null), 3500);
      }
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
    <AdminShell
      title="Quản lý Sản phẩm & Bảng giá"
      subtitle="Thiết lập giá bán lẻ, tỷ suất lợi nhuận và đồng bộ danh mục từ SumiStore"
      isLoading={viewMode === 'LOADING'}
    >
      <div className="space-y-6">
        {metadataError && <p role="alert" className="text-xs text-rose-700">{metadataError}</p>}
        {/* Global Toast Feedback */}
        {toastMessage && (
          <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-800 flex items-center justify-between shadow-xs animate-fade-in">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-brand-600 shrink-0" />
              <span>{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-brand-600 hover:text-brand-800 text-xs font-semibold"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Header Section with Sync Bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Kho Hàng & Bảng Giá Bán Lẻ
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${syncMeta.badgeClass}`}
                title={syncMeta.description}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${syncMeta.dotClass}`} />
                {syncMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Đồng bộ gần nhất:</span>
              <span
                className="font-medium text-slate-700 underline decoration-dotted cursor-help"
                title={formatDateTimeVi(syncInfo.lastSyncedAt)}
              >
                {formatRelativeTimeVi(syncInfo.lastSyncedAt)}
              </span>
              <span className="text-[11px] text-slate-400">
                ({formatShortDateTimeVi(syncInfo.lastSyncedAt)})
              </span>
            </p>
          </div>

          {/* Sync Trigger button */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleTriggerSync}
              disabled={syncInfo.status === 'running'}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  syncInfo.status === 'running' ? 'animate-spin' : ''
                }`}
              />
              {syncInfo.status === 'running' ? 'Đang đồng bộ...' : 'Đồng bộ từ SumiStore'}
            </button>
          </div>
        </div>

        {viewMode === 'LOADING' ? (
          <ProductsLoadingSkeleton />
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Không thể tải danh mục sản phẩm"
            message="Không thể kết nối đến máy chủ quản trị. Vui lòng kiểm tra lại kết nối mạng và thử lại."
            onRetry={fetchProducts}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có sản phẩm nào trong kho"
            description="Chưa có dữ liệu nào được đồng bộ từ Partner API hoặc danh mục đang trống."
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
                variant={outOfStockProducts !== null && outOfStockProducts > 0 ? 'warning' : 'default'}
              />
              <KpiCard
                title="Cần thiết lập / Chú ý"
                value={attentionProducts === null ? '—' : `${attentionProducts} gói`}
                subValue="Chưa đặt giá / Lãi mỏng"
                icon={Sparkles}
                variant={attentionProducts !== null && attentionProducts > 0 ? 'warning' : 'default'}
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
                  <span className="text-xs text-slate-400 font-medium whitespace-nowrap">Danh mục:</span>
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
                  <span className="text-xs text-slate-400 font-medium whitespace-nowrap">Sắp xếp:</span>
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
                  { id: 'DISABLED' as FilterTab, label: 'Tạm ẩn', count: productStats?.disabled ?? '—' },
                  { id: 'OUT_OF_STOCK' as FilterTab, label: 'Hết hàng', count: outOfStockProducts ?? '—' },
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
                Hiển thị <strong>{sortedProducts.length}</strong> / {totalCount} sản phẩm (Trang {page} / {totalPages})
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
                description="Không có sản phẩm nào khớp với tiêu chí tìm kiếm hoặc bộ lọc trạng thái hiện tại."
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
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                        <tr>
                          <th scope="col" className="py-3 px-4">Tên sản phẩm</th>
                          <th scope="col" className="py-3 px-4">Danh mục</th>
                          <th scope="col" className="py-3 px-4">
                            <span className="flex items-center gap-1" title="Chỉ admin xem">
                              <span>Giá vốn</span>
                              <Lock className="w-3 h-3 text-slate-400" />
                            </span>
                          </th>
                          <th scope="col" className="py-3 px-4">Giá bán Bot</th>
                          <th scope="col" className="py-3 px-4">Lãi gộp (VND / %)</th>
                          <th scope="col" className="py-3 px-4 text-center">Tồn kho</th>
                          <th scope="col" className="py-3 px-4">Trạng thái bán</th>
                          <th scope="col" className="py-3 px-4 text-right">Tác vụ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sortedProducts.map((product) => {
                          const cost = product.supplierCostVnd;
                          const isUnpriced =
                            product.isPriceConfigured === false || product.salePriceVnd === null || product.salePriceVnd === 0;
                          const profit = isUnpriced || cost === null ? null : (product.salePriceVnd ?? 0) - cost;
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
                              <td className="py-3.5 px-4 font-semibold text-slate-900 max-w-xs">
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
                              <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px]">
                                  {product.categoryName}
                                </span>
                              </td>

                              {/* Supplier Cost (Admin Only) */}
                              <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap font-medium">
                                {formatCurrencyVnd(cost, 'Chưa xác định')}
                              </td>

                              {/* Sale Price */}
                              <td className="py-3.5 px-4 whitespace-nowrap">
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
                              <td className="py-3.5 px-4 whitespace-nowrap">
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
                                    {profit === null ? 'Chưa xác định' : `${profit > 0 ? '+' : ''}${formatCurrencyVnd(profit)} (${marginPercent}%)`}
                                  </span>
                                )}
                              </td>

                              {/* Stock */}
                              <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                {product.availableStock === 0 ? (
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    Hết hàng (0)
                                  </span>
                                ) : product.availableStock !== null ? (
                                  <span className="font-medium text-slate-700">
                                    {product.availableStock} sp
                                  </span>
                                ) : (
                                  <span className="text-slate-400 text-[11px]">Không xác định</span>
                                )}
                              </td>

                              {/* Status */}
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {isUnpriced ? (
                                  <span className="px-2.5 py-1 rounded-full text-xs font-medium border bg-amber-50 text-amber-800 border-amber-300">
                                    Chờ đặt giá
                                  </span>
                                ) : (
                                  <ProductStatusBadge status={product.status} />
                                )}
                              </td>

                              {/* Actions */}
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStatus(product.id)}
                                    disabled={mutatingId === product.id}
                                    title={product.isPublished ? 'Tạm ẩn gói khỏi bot' : 'Bật bán trên bot'}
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
                      Trang <strong>{page}</strong> trên tổng số <strong>{totalPages}</strong> ({totalCount} sản phẩm)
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
                      product.isPriceConfigured === false || product.salePriceVnd === null || product.salePriceVnd === 0;
                    const profit = isUnpriced || cost === null ? null : (product.salePriceVnd ?? 0) - cost;

                    return (
                      <div
                        key={product.id}
                        className={`p-4 rounded-2xl border bg-white shadow-subtle space-y-3 ${
                          isUnpriced ? 'border-amber-200 bg-amber-50/10' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 mb-1 inline-block">
                              {product.categoryName}
                            </span>
                            <h4 className="text-sm font-bold text-slate-900 leading-snug">
                              {product.title}
                            </h4>
                            {product.customTitle && (
                              <p className="text-[11px] text-brand-700 font-medium mt-0.5">
                                Tên bot: {product.customTitle}
                              </p>
                            )}
                          </div>
                          {isUnpriced ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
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
                              {isUnpriced ? 'Chưa đặt giá' : formatCurrencyVnd(product.salePriceVnd)}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Tồn kho:</span>
                            <div className="font-medium text-slate-700">
                              {product.availableStock === 0
                                ? 'Hết hàng'
                                : product.availableStock !== null
                                ? `${product.availableStock} sp`
                                : 'Không xác định'}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Lãi gộp:</span>
                            <div className="font-semibold text-slate-800">
                              {isUnpriced || profit === null ? 'Chưa xác định' : `${profit > 0 ? '+' : ''}${formatCurrencyVnd(profit)}`}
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
                            onClick={() => handleToggleStatus(product.id)}
                            disabled={mutatingId === product.id}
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
        isSaving={isSaving}
        conflictError={conflictError}
        onRefetchLatest={async () => {
          if (!selectedProduct) return;
          try {
            const latest = productView(await dataProvider.getCatalogProduct(selectedProduct.id));
            setSelectedProduct(latest);
            setProducts(current => current.map(p => p.id === latest.id ? latest : p));
            setConflictError(null);
          } catch (err) {
            if (!handleAuthError(err)) setConflictError('Không thể tải lại sản phẩm. Vui lòng thử lại.');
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
