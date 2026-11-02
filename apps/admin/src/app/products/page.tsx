'use client';

import React, { useState } from 'react';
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
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { ProductStatusBadge } from '@/components/StatusBadge';
import { ProductPriceDrawer } from '@/components/ProductPriceDrawer';
import { KpiCard } from '@/components/KpiCard';
import { LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { INITIAL_PRODUCTS, INITIAL_SYNC_INFO } from '@/lib/mock-dashboard';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  formatRelativeTimeVi,
  formatShortDateTimeVi,
  SYNC_STATE_META,
} from '@/lib/formatters';
import { AdminProduct, ProductStatus, SyncState, CatalogSyncInfo } from '@/types/dashboard-view';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';
type FilterTab = 'ALL' | 'ACTIVE' | 'DISABLED' | 'OUT_OF_STOCK' | 'UNPRICED' | 'ATTENTION';
type SortField = 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';

export default function ProductsPage() {
  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [products, setProducts] = useState<AdminProduct[]>(INITIAL_PRODUCTS);
  const [syncInfo, setSyncInfo] = useState<CatalogSyncInfo>(INITIAL_SYNC_INFO);
  const [selectedProduct, setSelectedProduct] = useState<AdminProduct | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<FilterTab>('ALL');
  const [sortField, setSortField] = useState<SortField>('default');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Derived KPI calculations
  const totalProducts = products.length;
  const activeProducts = products.filter((p) => p.status === 'ACTIVE').length;
  const outOfStockProducts = products.filter(
    (p) => p.status === 'OUT_OF_STOCK' || p.availableStock === 0
  ).length;
  const attentionProducts = products.filter(
    (p) =>
      p.isPriceConfigured === false ||
      p.salePriceVnd === 0 ||
      p.supplierPriceChangeNote ||
      (p.salePriceVnd > 0 && p.supplierCostVnd && p.salePriceVnd <= p.supplierCostVnd)
  ).length;

  // Categories list
  const categories = ['ALL', ...Array.from(new Set(products.map((p) => p.categoryName)))];

  // Manual catalog sync simulation (P02 Demo)
  const handleTriggerSync = () => {
    setSyncInfo((prev) => ({ ...prev, status: 'running' }));
    setToastMessage('Đang đồng bộ danh mục từ SumiStore Partner API (Chế độ mô phỏng UI)...');

    setTimeout(() => {
      const nowIso = new Date().toISOString();
      setSyncInfo({
        status: 'success',
        lastSyncedAt: nowIso,
        totalItems: products.length,
        activeItems: activeProducts,
        outOfStockItems: outOfStockProducts,
        attentionItems: attentionProducts,
        message: 'Đồng bộ danh mục thành công từ SumiStore Partner API (Demo).',
      });
      setToastMessage('Đồng bộ danh mục thành công (Dữ liệu mẫu cập nhật cục bộ).');
      setTimeout(() => setToastMessage(null), 3500);
    }, 1200);
  };

  // Status toggle handler
  const handleToggleStatus = (productId: string) => {
    const target = products.find((p) => p.id === productId);
    if (!target) return;

    // Safety check: Cannot activate product if unpriced
    if (target.status !== 'ACTIVE' && (target.salePriceVnd <= 0 || target.isPriceConfigured === false)) {
      setToastMessage(
        'Không thể mở bán: Sản phẩm chưa được thiết lập giá bán (> 0 VND). Vui lòng đặt giá trước.'
      );
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    const nextStatus: ProductStatus = target.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, status: nextStatus } : p))
    );
    const nextStatusText = nextStatus === 'ACTIVE' ? 'Đang bán' : 'Tạm ẩn';
    setToastMessage(`Đã chuyển trạng thái sản phẩm sang "${nextStatusText}" (Chỉ thay đổi dữ liệu demo).`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Save changes from Drawer
  const handleSaveProduct = (
    productId: string,
    data: {
      salePriceVnd: number;
      customTitle?: string;
      description?: string;
      status?: ProductStatus;
    }
  ) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        return {
          ...p,
          salePriceVnd: data.salePriceVnd,
          customTitle: data.customTitle !== undefined ? data.customTitle : p.customTitle,
          description: data.description !== undefined ? data.description : p.description,
          status: data.status !== undefined ? data.status : p.status,
          isPriceConfigured: data.salePriceVnd > 0,
        };
      })
    );
    setToastMessage(
      `Thay đổi chỉ áp dụng cho bản demo (chưa lưu lên server). Đã cập nhật giá: ${formatCurrencyVnd(
        data.salePriceVnd
      )}.`
    );
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Filtered & Sorted products list
  const filteredProducts = products.filter((p) => {
    const matchSearch =
      !search.trim() ||
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      (p.customTitle && p.customTitle.toLowerCase().includes(search.toLowerCase())) ||
      p.categoryName.toLowerCase().includes(search.toLowerCase()) ||
      p.id.toLowerCase().includes(search.toLowerCase());

    if (!matchSearch) return false;

    // Category filter
    if (selectedCategory !== 'ALL' && p.categoryName !== selectedCategory) {
      return false;
    }

    // Status tab filter
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'ACTIVE') return p.status === 'ACTIVE';
    if (statusFilter === 'DISABLED') return p.status === 'DISABLED';
    if (statusFilter === 'OUT_OF_STOCK') return p.status === 'OUT_OF_STOCK' || p.availableStock === 0;
    if (statusFilter === 'UNPRICED') return p.isPriceConfigured === false || p.salePriceVnd === 0;
    if (statusFilter === 'ATTENTION') {
      return (
        p.isPriceConfigured === false ||
        p.salePriceVnd === 0 ||
        Boolean(p.supplierPriceChangeNote) ||
        (p.salePriceVnd > 0 && p.supplierCostVnd && p.salePriceVnd <= p.supplierCostVnd)
      );
    }

    return true;
  });

  // Sorting
  const sortedProducts = [...filteredProducts].sort((a, b) => {
    if (sortField === 'price_desc') return b.salePriceVnd - a.salePriceVnd;
    if (sortField === 'price_asc') return a.salePriceVnd - b.salePriceVnd;
    if (sortField === 'profit_desc') {
      const profitA = a.salePriceVnd - (a.supplierCostVnd || 0);
      const profitB = b.salePriceVnd - (b.supplierCostVnd || 0);
      return profitB - profitA;
    }
    if (sortField === 'stock_desc') {
      return (b.availableStock || 0) - (a.availableStock || 0);
    }
    return 0; // default
  });

  const syncMeta = SYNC_STATE_META[syncInfo.status];

  return (
    <AdminShell
      title="Quản lý Sản phẩm & Bảng giá"
      subtitle="Kiểm soát danh mục sản phẩm, đồng bộ kho đối tác SumiStore và cấu hình giá bán cho Bot"
    >
      <div className="space-y-6">
        {/* Top Demo State Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Sparkles className="w-4 h-4 text-brand-600" />
            <span className="font-semibold text-slate-800">Bộ giả lập trạng thái UI:</span>
            <span className="text-slate-400 hidden sm:inline">(Kiểm thử giao diện P02)</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('NORMAL')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'NORMAL'
                  ? 'bg-brand-500 text-white font-semibold shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Dữ liệu mẫu ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LOADING')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'LOADING'
                  ? 'bg-brand-500 text-white font-semibold shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Tải (Skeleton)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('EMPTY')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'EMPTY'
                  ? 'bg-brand-500 text-white font-semibold shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Trống (Empty)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ERROR')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'ERROR'
                  ? 'bg-rose-600 text-white font-semibold shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Lỗi (Error)
            </button>
          </div>
        </div>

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
              {syncInfo.status === 'running' ? 'Đang đồng bộ...' : 'Đồng bộ từ SumiStore (Demo)'}
            </button>
          </div>
        </div>

        {viewMode === 'LOADING' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="h-24 bg-white rounded-2xl border border-slate-200 animate-pulse p-4" />
              <div className="h-24 bg-white rounded-2xl border border-slate-200 animate-pulse p-4" />
              <div className="h-24 bg-white rounded-2xl border border-slate-200 animate-pulse p-4" />
              <div className="h-24 bg-white rounded-2xl border border-slate-200 animate-pulse p-4" />
            </div>
            <LoadingSkeletonTable rows={6} />
          </div>
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Lỗi tải danh mục sản phẩm"
            message="Không thể kết nối đến nhà cung cấp SumiStore Partner API. Hệ thống vẫn bảo lưu danh sách cũ lần cuối."
            onRetry={() => setViewMode('NORMAL')}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có sản phẩm nào trong kho"
            description="Chưa có dữ liệu nào được đồng bộ từ Partner API hoặc danh mục đang trống."
            actionText="Nạp danh mục mẫu"
            onAction={() => setViewMode('NORMAL')}
          />
        ) : (
          <>
            {/* 4 Product KPI Metric Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                title="Tổng sản phẩm từ kho"
                value={`${totalProducts} gói`}
                subValue="Danh mục đối tác SumiStore"
                icon={Layers}
                variant="default"
              />
              <KpiCard
                title="Đang bật bán"
                value={`${activeProducts} gói`}
                subValue="Hiển thị cho khách mua"
                icon={Package}
                variant="success"
              />
              <KpiCard
                title="Hết hàng"
                value={`${outOfStockProducts} gói`}
                subValue="Tồn kho = 0 từ nhà cung cấp"
                icon={AlertCircle}
                variant={outOfStockProducts > 0 ? 'warning' : 'default'}
              />
              <KpiCard
                title="Cần xem xét"
                value={`${attentionProducts} gói`}
                subValue="Chưa đặt giá hoặc lãi mỏng"
                icon={AlertTriangle}
                variant={attentionProducts > 0 ? 'warning' : 'default'}
                badge={attentionProducts > 0 ? 'Cần duyệt' : undefined}
              />
            </div>

            {/* Filter and Search Bar */}
            <div className="space-y-3">
              <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                {/* Search */}
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm theo tên sản phẩm, danh mục..."
                    className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:border-brand-500 shadow-subtle transition-colors"
                  />
                </div>

                {/* Category select & Sort dropdown */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="px-3 py-2 rounded-xl text-xs font-medium bg-white border border-slate-200 text-slate-700 focus:border-brand-500 shadow-subtle"
                  >
                    <option value="ALL">Tất cả danh mục ({categories.length - 1})</option>
                    {categories
                      .filter((c) => c !== 'ALL')
                      .map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                  </select>

                  <select
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as SortField)}
                    className="px-3 py-2 rounded-xl text-xs font-medium bg-white border border-slate-200 text-slate-700 focus:border-brand-500 shadow-subtle"
                  >
                    <option value="default">Sắp xếp: Mặc định</option>
                    <option value="price_desc">Giá bán: Cao đến thấp</option>
                    <option value="price_asc">Giá bán: Thấp đến cao</option>
                    <option value="profit_desc">Lãi gộp: Cao đến thấp</option>
                    <option value="stock_desc">Tồn kho: Nhiều đến ít</option>
                  </select>
                </div>
              </div>

              {/* Status Tab Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {[
                  { key: 'ALL', label: 'Tất cả', count: totalProducts },
                  { key: 'ACTIVE', label: 'Đang bán', count: activeProducts },
                  { key: 'DISABLED', label: 'Tạm ẩn', count: products.filter((p) => p.status === 'DISABLED').length },
                  { key: 'OUT_OF_STOCK', label: 'Hết hàng', count: outOfStockProducts },
                  {
                    key: 'UNPRICED',
                    label: 'Chưa đặt giá (Mới)',
                    count: products.filter((p) => p.isPriceConfigured === false || p.salePriceVnd === 0).length,
                    badgeColor: 'bg-amber-100 text-amber-800',
                  },
                  {
                    key: 'ATTENTION',
                    label: 'Cần xem xét',
                    count: attentionProducts,
                    badgeColor: 'bg-rose-100 text-rose-800',
                  },
                ].map((tab) => {
                  const isActive = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key as FilterTab)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                          isActive
                            ? 'bg-white/20 text-white'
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

            {/* Results counter */}
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span>
                Hiển thị <strong>{sortedProducts.length}</strong> / {totalProducts} sản phẩm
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
            {sortedProducts.length === 0 ? (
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
                          <th scope="col" className="py-3 px-4">Trạng thái</th>
                          <th scope="col" className="py-3 px-4 text-right">Tác vụ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sortedProducts.map((product) => {
                          const cost = product.supplierCostVnd || 0;
                          const isUnpriced =
                            product.isPriceConfigured === false || product.salePriceVnd === 0;
                          const profit = isUnpriced ? 0 : product.salePriceVnd - cost;
                          const marginPercent =
                            product.salePriceVnd > 0
                              ? ((profit / product.salePriceVnd) * 100).toFixed(0)
                              : '0';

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
                                {formatCurrencyVnd(cost)}
                              </td>

                              {/* Sale Price */}
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {isUnpriced ? (
                                  <span className="text-amber-700 font-semibold text-xs bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-block">
                                    Chưa thiết lập giá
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
                                      profit > 0
                                        ? Number(marginPercent) < 15
                                          ? 'text-amber-700'
                                          : 'text-brand-700'
                                        : 'text-rose-600'
                                    }`}
                                  >
                                    +{formatCurrencyVnd(profit)} ({marginPercent}%)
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
                                  <span className="text-slate-400 text-[11px]">Không giới hạn</span>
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
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedProduct(product);
                                      setDrawerOpen(true);
                                    }}
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:text-brand-700 hover:border-brand-300 hover:bg-brand-50 transition-colors inline-flex items-center gap-1 text-[11px] font-semibold"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    {isUnpriced ? 'Đặt giá' : 'Sửa giá'}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleToggleStatus(product.id)}
                                    title={
                                      product.status === 'ACTIVE'
                                        ? 'Tạm dừng bán trên bot'
                                        : 'Mở bán trên bot'
                                    }
                                    className={`p-1.5 rounded-lg border text-[11px] font-medium transition-colors inline-flex items-center gap-1 ${
                                      product.status === 'ACTIVE'
                                        ? 'border-slate-200 text-slate-500 hover:bg-slate-100'
                                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    }`}
                                  >
                                    <Power className="w-3.5 h-3.5" />
                                    {product.status === 'ACTIVE' ? 'Ẩn' : 'Bật'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile Cards List View */}
                <div className="md:hidden space-y-3">
                  {sortedProducts.map((product) => {
                    const cost = product.supplierCostVnd || 0;
                    const isUnpriced =
                      product.isPriceConfigured === false || product.salePriceVnd === 0;
                    const profit = isUnpriced ? 0 : product.salePriceVnd - cost;

                    return (
                      <div
                        key={product.id}
                        className={`p-4 rounded-2xl border bg-white shadow-subtle space-y-3 ${
                          isUnpriced ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200'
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
                              {formatCurrencyVnd(cost)}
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
                                : 'Vô hạn'}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Lãi gộp:</span>
                            <div className="font-semibold text-slate-800">
                              {isUnpriced ? '—' : `+${formatCurrencyVnd(profit)}`}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProduct(product);
                              setDrawerOpen(true);
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            {isUnpriced ? 'Thiết lập giá bán' : 'Sửa giá & thông tin'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleStatus(product.id)}
                            className="py-2 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            {product.status === 'ACTIVE' ? 'Tạm ẩn' : 'Bật bán'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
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
        onClose={() => {
          setDrawerOpen(false);
          setSelectedProduct(null);
        }}
        onSave={handleSaveProduct}
      />
    </AdminShell>
  );
}
