'use client';

import React, { useState, useEffect } from 'react';
import { Search, X, Filter, ArrowUpDown } from 'lucide-react';
import { StyledSelect } from '@/components/StyledSelect';
import {
  type PublicCatalogCategory,
  type PublicCatalogAvailability,
  type CatalogSortOption,
} from '@/lib/catalog-client';

const AVAILABILITY_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'AVAILABLE', label: 'Còn hàng' },
  { value: 'OUT_OF_STOCK', label: 'Tạm hết hàng' },
  { value: 'UNKNOWN', label: 'Kiểm tra khi đặt' },
] as const;

const SORT_OPTIONS = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'price_asc', label: 'Giá: Thấp đến cao' },
  { value: 'price_desc', label: 'Giá: Cao đến thấp' },
] as const;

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
    <div className="space-y-4 rounded-none border border-slate-200/90 bg-white p-4 sm:p-5">
      {categoryError && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-none border-l-2 border-amber-500 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900"
          role="alert"
          aria-live="polite"
        >
          <span>{categoryError}</span>
          {onRetryCategories && (
            <button
              type="button"
              onClick={onRetryCategories}
              className="control-compact border border-amber-300 bg-white px-3 font-semibold text-amber-900 hover:bg-amber-100 justify-center"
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
            className="form-field w-full border border-slate-200 bg-slate-50/70 px-3.5 pl-9 pr-[calc(var(--control-height)+0.25rem)] text-xs sm:text-sm text-slate-900 placeholder-slate-400 transition"
          />
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          {localSearch && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="control-inset absolute inset-y-0 right-0 text-slate-400 hover:text-slate-600 transition justify-center"
              title="Xóa tìm kiếm"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Dropdowns for Availability & Sorting */}
        <div className="flex flex-wrap items-center gap-2.5">
          <StyledSelect
            value={selectedAvailability || ''}
            onChange={(val) =>
              onSelectAvailability((val as PublicCatalogAvailability) || undefined)
            }
            options={AVAILABILITY_OPTIONS}
            ariaLabel="Lọc theo trạng thái còn hàng"
            icon={<Filter className="h-3.5 w-3.5" />}
            wrapperClassName="min-w-[165px] flex-1 sm:flex-initial"
          />

          <StyledSelect
            value={selectedSort}
            onChange={(val) => onSelectSort(val as CatalogSortOption)}
            options={SORT_OPTIONS}
            ariaLabel="Sắp xếp danh sách"
            icon={<ArrowUpDown className="h-3.5 w-3.5" />}
            wrapperClassName="min-w-[165px] flex-1 sm:flex-initial"
          />
        </div>
      </div>

      {/* Category Filter Pills (if categories exist) */}
      {categories && categories.length > 0 && (
        <div className="border-t border-slate-100 pt-3 min-w-0">
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none overscroll-x-contain pb-0.5 text-xs">
            <span className="text-[11px] whitespace-nowrap font-semibold text-slate-400 uppercase tracking-wider mr-1 hidden sm:inline">
              Danh mục:
            </span>
            <button
              type="button"
              onClick={() => onSelectCategory(undefined)}
              className="control-compact catalog-category-chip"
              data-active={!selectedCategory}
              aria-pressed={!selectedCategory}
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
                  className="control-compact catalog-category-chip"
                  data-active={active}
                  aria-pressed={active}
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
