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
  const categoryGroups = new Map<string, { id: string; name: string; productCount: number }>();
  let selectedGroup = selectedCategory;
  for (const category of categoriesList) {
    const key = category.groupKey ?? category.name;
    const group = categoryGroups.get(key) ?? {
      id: category.id,
      name: category.name.trim(),
      productCount: 0,
    };
    group.productCount += category.productCount;
    categoryGroups.set(key, group);
    if (category.id === selectedCategory) selectedGroup = group.id;
  }

  return (
    <div className="space-y-3">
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
            className="form-field w-full pl-9 pr-4 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 shadow-none transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="control-compact absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs justify-center"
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
            value={selectedGroup}
            disabled={categoryGroups.size === 0}
            onChange={(e) => onCategoryChange(e.target.value)}
            className="form-field min-w-0 flex-1 sm:flex-none max-w-full bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 px-3 text-xs text-slate-700 dark:text-slate-200 font-medium cursor-pointer shadow-none transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <option value="ALL">
              {categoryGroups.size === 0
                ? 'Tất cả danh mục'
                : `Tất cả danh mục (${categoryGroups.size})`}
            </option>
            {Array.from(categoryGroups.values(), (c) => (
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
            className="form-field min-w-0 flex-1 sm:flex-none max-w-full bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 px-3 text-xs text-slate-700 dark:text-slate-200 font-medium cursor-pointer shadow-none transition-colors"
          >
            <option value="ALL">Tất cả nguồn hàng</option>
            <option value="sumistore">SumiStore</option>
            <option value="canboso">CanBoSo</option>
            <option value="vuavia">Vuavia</option>
            <option value="nghienai">NghienAI</option>
            <option value="lehai">LeHai Premium</option>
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
            className="form-field min-w-0 flex-1 sm:flex-none max-w-full bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 px-3 text-xs text-slate-700 dark:text-slate-200 font-medium cursor-pointer shadow-none transition-colors"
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
        className="flex overflow-x-auto items-center gap-1.5 pt-2 border-t border-slate-200/60 dark:border-slate-800/80"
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
            size="sm"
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
