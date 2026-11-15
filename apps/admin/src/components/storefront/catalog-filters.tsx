'use client';

import React, { useState, useEffect } from 'react';
import { Search, X, Filter, ArrowUpDown } from 'lucide-react';
import {
  type PublicCatalogCategory,
  type PublicCatalogAvailability,
  type CatalogSortOption,
} from '@/lib/catalog-client';

interface CatalogFiltersProps {
  categories: PublicCatalogCategory[];
  selectedCategory?: string;
  onSelectCategory: (categorySlug?: string) => void;
  selectedAvailability?: PublicCatalogAvailability;
  onSelectAvailability: (availability?: PublicCatalogAvailability) => void;
  selectedSort?: CatalogSortOption;
  onSelectSort: (sort: CatalogSortOption) => void;
  searchQuery?: string;
  onSearchChange: (query: string) => void;
  categoryError?: string | null;
  onRetryCategories?: () => void;
}

export function CatalogFilters({
  categories,
  selectedCategory,
  onSelectCategory,
  selectedAvailability,
  onSelectAvailability,
  selectedSort = 'newest',
  onSelectSort,
  searchQuery = '',
  onSearchChange,
  categoryError,
  onRetryCategories,
}: CatalogFiltersProps) {
  const [localSearch, setLocalSearch] = useState(searchQuery);

  // Sync incoming search query from URL
  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  // Debounced search trigger (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== searchQuery) {
        onSearchChange(localSearch);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearch, searchQuery, onSearchChange]);

  const handleClearSearch = () => {
    setLocalSearch('');
    onSearchChange('');
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-subtle">
      {categoryError && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
          role="alert"
          aria-live="polite"
        >
          <span>{categoryError}</span>
          {onRetryCategories && (
            <button
              type="button"
              onClick={onRetryCategories}
              className="min-h-11 rounded-lg border border-amber-300 bg-white px-3 py-2 font-semibold text-amber-900 hover:bg-amber-100"
            >
              Thử tải lại danh mục
            </button>
          )}
        </div>
      )}
      {/* Top row: Search & Controls */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Tìm kiếm công cụ, phần mềm, tài nguyên..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 pl-9 pr-9 text-xs sm:text-sm text-slate-900 placeholder-slate-400 shadow-2xs focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand-500 transition"
          />
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          {localSearch && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-600 transition"
              title="Xóa tìm kiếm"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Dropdowns for Availability & Sorting */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Availability Select */}
          <div className="relative min-w-[140px] flex-1 sm:flex-initial">
            <select
              value={selectedAvailability || ''}
              onChange={(e) =>
                onSelectAvailability((e.target.value as PublicCatalogAvailability) || undefined)
              }
              className="w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 py-2 pr-8 text-xs font-semibold text-slate-700 shadow-2xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              aria-label="Lọc theo trạng thái còn hàng"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="AVAILABLE">Còn hàng</option>
              <option value="OUT_OF_STOCK">Tạm hết hàng</option>
              <option value="UNKNOWN">Kiểm tra khi đặt</option>
            </select>
            <Filter className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>

          {/* Sort Select */}
          <div className="relative min-w-[150px] flex-1 sm:flex-initial">
            <select
              value={selectedSort}
              onChange={(e) => onSelectSort(e.target.value as CatalogSortOption)}
              className="w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 py-2 pr-8 text-xs font-semibold text-slate-700 shadow-2xs focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              aria-label="Sắp xếp danh sách"
            >
              <option value="newest">Mới nhất</option>
              <option value="price_asc">Giá: Thấp đến cao</option>
              <option value="price_desc">Giá: Cao đến thấp</option>
            </select>
            <ArrowUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>
        </div>
      </div>

      {/* Category Filter Pills (if categories exist) */}
      {categories && categories.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none text-xs">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-1 hidden sm:inline">
              Danh mục:
            </span>
            <button
              type="button"
              onClick={() => onSelectCategory(undefined)}
              className={`rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap transition ${
                !selectedCategory
                  ? 'bg-brand-500 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              Tất cả
            </button>
            {categories.map((cat) => {
              const active = selectedCategory === cat.slug || selectedCategory === cat.id;
              return (
                <button
                  key={cat.id || cat.slug}
                  type="button"
                  onClick={() => onSelectCategory(active ? undefined : cat.slug)}
                  className={`rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-brand-500 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  {cat.name}
                  {cat.productCount !== undefined && (
                    <span className="ml-1.5 opacity-70">({cat.productCount})</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
