'use client';

import { useCallback } from 'react';
import { useCatalogQuery } from './use-catalog-query';
import type { FilterTab, SortField, SupplierFilter } from './catalog-query';

/** Centralizes Products URL/query behavior while preserving useCatalogQuery semantics. */
export function useProductsQuery() {
  const state = useCatalogQuery();
  const { query, update } = state;
  const setPage = useCallback((page: number) => update({ page }), [update]);
  const handleSupplierChange = useCallback(
    (supplier: SupplierFilter) => update({ supplier, category: 'ALL', page: 1 }),
    [update],
  );
  const handleSearchChange = useCallback((value: string) => state.setSearch(value), [state.setSearch]);
  const handleCategoryChange = useCallback((category: string) => update({ category, page: 1 }), [update]);
  const handleStatusChange = useCallback((status: FilterTab) => update({ status, page: 1 }), [update]);
  const handleSortChange = useCallback((sort: SortField) => update({ sort, page: 1 }), [update]);

  return {
    ...state,
    page: query.page,
    limit: query.limit,
    debouncedSearch: query.search,
    selectedCategory: query.category,
    statusFilter: query.status,
    supplierFilter: query.supplier,
    sortField: query.sort,
    setPage,
    handleSupplierChange,
    handleSearchChange,
    handleCategoryChange,
    handleStatusChange,
    handleSortChange,
  };
}
