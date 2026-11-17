import type { MouseEvent } from 'react';
import type { AdminProduct, ProductStatus } from '@/types/dashboard-view';
import type { AdminDataProvider, CatalogCategory } from '@/lib/admin-data-provider';
import type { CatalogQueryState, FilterTab, SortField, SupplierFilter } from '@/lib/catalog-query';
import type { CatalogSupplierHealth, CatalogSupplierId } from '@sumistore/contracts';

export interface ProductFiltersProps {
  search: string;
  selectedCategory: string;
  supplierFilter: SupplierFilter;
  sortField: SortField;
  statusFilter: FilterTab;
  categoriesList: CatalogCategory[];
  totalProducts: number | null;
  activeProducts: number | null;
  inStockProducts: number | null;
  outOfStockProducts: number | null;
  disabledProducts: number | null;
  unpricedProducts: number | null;
  attentionProducts: number | null;
  onSearchChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onSupplierChange: (value: SupplierFilter) => void;
  onSortChange: (value: SortField) => void;
  onStatusChange: (value: FilterTab) => void;
}

export interface ProductStatsProps {
  totalProducts: number | null;
  activeProducts: number | null;
  outOfStockProducts: number | null;
  attentionProducts: number | null;
}

export interface ProductListProps {
  sortedProducts: AdminProduct[];
  page: number;
  totalPages: number;
  totalCount: number;
  setPage: (page: number) => void;
  handleRowClick: (event: MouseEvent, product: AdminProduct) => void;
  handleCheckStock: (productId: string) => void;
  handleToggleStatus: (productId: string) => void;
  openEditDrawer: (product: AdminProduct) => void;
  checkingStockId: string | null;
  isSyncing: boolean;
  mutatingId: string | null;
}

export type ProductsViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';

export interface ProductsDataOptions {
  query: CatalogQueryState;
  ready: boolean;
  dataProvider: AdminDataProvider;
  handleAuthError: (error: unknown) => boolean;
  updateQuery: (patch: Partial<CatalogQueryState>) => void;
}

export interface ProductsStats {
  total: number;
  active: number;
  disabled: number;
  inStock?: number;
  outOfStock: number;
  unpriced: number;
  attention: number;
}

export type ProductSupplierHealthMap = Partial<
  Record<CatalogSupplierId, CatalogSupplierHealth | null>
>;

export interface ProductSaveInput {
  salePriceVnd: number | null;
  customTitle?: string;
  description?: string;
  status?: ProductStatus;
  version?: number;
}
