import { Search } from 'lucide-react';
import { FilterChip } from '@/components/StatusBadge';
import type { FilterTab, SortField, SupplierFilter } from '@/lib/catalog-query';
import type { BadgeTone } from '@/components/Badge';

import type { ProductFiltersProps } from './types';

export function ProductFilters(props: ProductFiltersProps) {
  const {
    search,
    selectedCategory,
    supplierFilter,
    sortField,
    statusFilter,
    categoriesList,
    totalProducts,
    activeProducts,
    inStockProducts,
    outOfStockProducts,
    disabledProducts,
    unpricedProducts,
    attentionProducts,
    onSearchChange,
    onCategoryChange,
    onSupplierChange,
    onSortChange,
    onStatusChange,
  } = props;
  return (
    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search Box */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Tìm sản phẩm"
            maxLength={200}
            placeholder="Tìm theo tên sản phẩm, gói dịch vụ..."
            className="w-full pl-9 pr-4 py-2 bg-slate-50/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 shadow-2xs transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs"
            >
              Xóa
            </button>
          )}
        </div>

        {/* Category Selector */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap shrink-0">
            Danh mục:
          </span>
          <select
            aria-label="Danh mục"
            value={selectedCategory}
            disabled={categoriesList.length === 0}
            onChange={(e) => onCategoryChange(e.target.value)}
            className="min-w-0 flex-1 sm:flex-none max-w-full bg-slate-50/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200 font-medium focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 cursor-pointer shadow-2xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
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
          <span className="text-xs text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap shrink-0">
            Nguồn hàng:
          </span>
          <select
            aria-label="Nguồn hàng"
            value={supplierFilter}
            onChange={(e) => onSupplierChange(e.target.value as SupplierFilter)}
            className="min-w-0 flex-1 sm:flex-none max-w-full bg-slate-50/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200 font-medium focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 cursor-pointer shadow-2xs transition-colors"
          >
            <option value="ALL">Tất cả nguồn hàng</option>
            <option value="sumistore">SumiStore</option>
            <option value="canboso">CanBoSo</option>
            <option value="vuavia">Vuavia</option>
          </select>
        </div>

        {/* Sort Field */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap shrink-0">
            Sắp xếp:
          </span>
          <select
            aria-label="Sắp xếp"
            value={sortField}
            onChange={(e) => onSortChange(e.target.value as SortField)}
            className="min-w-0 flex-1 sm:flex-none max-w-full bg-slate-50/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-700 dark:text-slate-200 font-medium focus:bg-white dark:focus:bg-slate-800 focus:border-brand-500 cursor-pointer shadow-2xs transition-colors"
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
        className="flex overflow-y-auto items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800"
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
            count: disabledProducts ?? '—',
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
            count: unpricedProducts ?? '—',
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
            onClick={() => onStatusChange(tab.id)}
          />
        ))}
      </div>
    </div>
  );
}
