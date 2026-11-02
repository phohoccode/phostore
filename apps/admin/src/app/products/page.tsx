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
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { ProductStatusBadge } from '@/components/StatusBadge';
import { ProductPriceDrawer } from '@/components/ProductPriceDrawer';
import { LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { INITIAL_PRODUCTS } from '@/lib/mock-dashboard';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminProduct, ProductStatus } from '@/types/dashboard-view';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';

export default function ProductsPage() {
  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [products, setProducts] = useState<AdminProduct[]>(INITIAL_PRODUCTS);
  const [selectedProduct, setSelectedProduct] = useState<AdminProduct | null>(null);
  const [priceDrawerOpen, setPriceDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Status toggle handler (Demo local state)
  const handleToggleStatus = (productId: string) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== productId) return p;
        const nextStatus: ProductStatus = p.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
        return { ...p, status: nextStatus };
      })
    );
    const prod = products.find((p) => p.id === productId);
    const nextStatusText = prod?.status === 'ACTIVE' ? 'Tạm ẩn' : 'Đang bán';
    setToastMessage(`Đã chuyển trạng thái sản phẩm sang "${nextStatusText}" (Chỉ thay đổi dữ liệu demo).`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Price update handler (Demo local state)
  const handleSavePrice = (productId: string, newPriceVnd: number) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, salePriceVnd: newPriceVnd } : p))
    );
    setToastMessage(`Đã cập nhật giá bán mới: ${formatCurrencyVnd(newPriceVnd)} (Chỉ thay đổi dữ liệu demo).`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const filteredProducts = products.filter((p) => {
    const matchSearch =
      !search.trim() ||
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.categoryName.toLowerCase().includes(search.toLowerCase());

    if (!matchSearch) return false;
    if (statusFilter === 'ALL') return true;
    return p.status === statusFilter;
  });

  return (
    <AdminShell
      title="Quản lý Sản phẩm"
      subtitle="Danh mục tài khoản & dịch vụ số liên kết đối tác SumiStore"
    >
      <div className="space-y-6">
        {/* Top Demo State Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Sparkles className="w-4 h-4 text-brand-600" />
            <span className="font-semibold text-slate-800">Bộ giả lập trạng thái UI:</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('NORMAL')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'NORMAL'
                  ? 'bg-brand-500 text-white font-semibold'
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
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Tải
            </button>
            <button
              type="button"
              onClick={() => setViewMode('EMPTY')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'EMPTY'
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Trống
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ERROR')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'ERROR'
                  ? 'bg-rose-600 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Lỗi
            </button>
          </div>
        </div>

        {/* Global Toast Feedback */}
        {toastMessage && (
          <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-800 flex items-center justify-between shadow-xs animate-fade-in">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-brand-600" />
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

        {viewMode === 'LOADING' ? (
          <LoadingSkeletonTable rows={6} />
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Lỗi tải danh mục sản phẩm"
            message="Không thể kết nối đến nhà cung cấp SumiStore Partner API. Thử lại sau ít phút."
            onRetry={() => setViewMode('NORMAL')}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có sản phẩm nào"
            description="Danh mục sản phẩm hiện đang trống hoặc chưa được đồng bộ từ đối tác."
            actionText="Khôi phục danh mục mẫu"
            onAction={() => setViewMode('NORMAL')}
          />
        ) : (
          <div className="space-y-4">
            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm sản phẩm theo tên, danh mục..."
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:border-brand-500 shadow-subtle transition-colors"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {[
                  { key: 'ALL', label: 'Tất cả trạng thái' },
                  { key: 'ACTIVE', label: 'Đang bán' },
                  { key: 'DISABLED', label: 'Tạm ẩn' },
                  { key: 'OUT_OF_STOCK', label: 'Hết hàng' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                      statusFilter === tab.key
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <EmptyState
                title="Không tìm thấy sản phẩm"
                description="Không có sản phẩm nào khớp với tiêu chí tìm kiếm hoặc bộ lọc hiện tại."
                actionText="Xóa bộ lọc"
                onAction={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                }}
              />
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                        <tr>
                          <th scope="col" className="py-3 px-4">Tên sản phẩm</th>
                          <th scope="col" className="py-3 px-4">Danh mục</th>
                          <th scope="col" className="py-3 px-4">Giá vốn đối tác</th>
                          <th scope="col" className="py-3 px-4">Giá bán bot</th>
                          <th scope="col" className="py-3 px-4">Lãi dự kiến</th>
                          <th scope="col" className="py-3 px-4 text-center">Tồn kho</th>
                          <th scope="col" className="py-3 px-4">Trạng thái</th>
                          <th scope="col" className="py-3 px-4 text-right">Tác vụ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredProducts.map((product) => {
                          const cost = product.supplierCostVnd || 0;
                          const profit = product.salePriceVnd - cost;
                          const marginPercent = ((profit / product.salePriceVnd) * 100).toFixed(0);

                          return (
                            <tr key={product.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-3.5 px-4 font-semibold text-slate-800 max-w-xs">
                                <div>{product.title}</div>
                                <span className="text-[10px] text-slate-400 font-normal">
                                  Đồng bộ: {formatShortDateTimeVi(product.lastSyncedAt)}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px]">
                                  {product.categoryName}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                                {formatCurrencyVnd(cost)}
                              </td>
                              <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                                {formatCurrencyVnd(product.salePriceVnd)}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <span
                                  className={`font-semibold text-xs ${
                                    profit > 0 ? 'text-brand-700' : 'text-rose-600'
                                  }`}
                                >
                                  +{formatCurrencyVnd(profit)} ({marginPercent}%)
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                <span
                                  className={`font-medium ${
                                    product.availableStock === 0
                                      ? 'text-rose-600 font-bold'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {product.availableStock !== null ? product.availableStock : '—'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                <ProductStatusBadge status={product.status} />
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedProduct(product);
                                      setPriceDrawerOpen(true);
                                    }}
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-brand-700 hover:border-brand-300 hover:bg-brand-50 transition-colors inline-flex items-center gap-1 text-[11px] font-medium"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Sửa giá
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleToggleStatus(product.id)}
                                    title={product.status === 'ACTIVE' ? 'Tạm ẩn bán' : 'Bật bán'}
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

                {/* Mobile Cards */}
                <div className="md:hidden space-y-3">
                  {filteredProducts.map((product) => {
                    const cost = product.supplierCostVnd || 0;
                    const profit = product.salePriceVnd - cost;

                    return (
                      <div
                        key={product.id}
                        className="p-4 rounded-2xl border border-slate-200 bg-white shadow-subtle space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 mb-1 inline-block">
                              {product.categoryName}
                            </span>
                            <h4 className="text-sm font-bold text-slate-900 leading-snug">
                              {product.title}
                            </h4>
                          </div>
                          <ProductStatusBadge status={product.status} />
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100">
                          <div>
                            <span className="text-slate-400 text-[11px]">Giá vốn Sumi:</span>
                            <div className="font-semibold text-slate-600">
                              {formatCurrencyVnd(cost)}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Giá bán hiện tại:</span>
                            <div className="font-bold text-brand-700 text-sm">
                              {formatCurrencyVnd(product.salePriceVnd)}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Tồn kho:</span>
                            <div className="font-medium text-slate-700">
                              {product.availableStock !== null ? `${product.availableStock} sp` : '—'}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 text-[11px]">Lãi gộp:</span>
                            <div className="font-semibold text-slate-800">
                              +{formatCurrencyVnd(profit)}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProduct(product);
                              setPriceDrawerOpen(true);
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Sửa giá bán
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(product.id)}
                            className="py-2 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-1"
                          >
                            <Power className="w-3.5 h-3.5" />
                            {product.status === 'ACTIVE' ? 'Tạm ẩn' : 'Bật bán'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Price Drawer */}
      <ProductPriceDrawer
        product={selectedProduct}
        isOpen={priceDrawerOpen}
        onClose={() => {
          setPriceDrawerOpen(false);
          setSelectedProduct(null);
        }}
        onSavePrice={handleSavePrice}
      />
    </AdminShell>
  );
}

