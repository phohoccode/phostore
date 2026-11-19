import type {
  CatalogProductDto,
  CatalogProductImageDto,
  CatalogSyncRunDto,
  CatalogProductStatsDto,
  CatalogSourceOfferPage,
  CatalogOfferQuery,
  CatalogScopeQuery,
  CatalogSupplierId,
} from '@sumistore/contracts';
import { catalogProductsQueryCache } from '../query-cache';
import { errorFromResponse } from '../admin-feedback';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';
export type CatalogCategory = {
  id: string;
  name: string;
  active: boolean;
  productCount: number;
  lastSyncedAt: string | null;
};

export type CatalogProductPage = {
  items: CatalogProductDto[];
  page: number;
  limit: number;
  total: number;
};

export type CatalogProductPatch = {
  version: number;
  title?: string;
  description?: string | null;
  salePriceVnd?: number | null;
  isPublished?: boolean;
  sortOrder?: number;
  minimumMarginBps?: number;
};

export type CatalogSyncInput =
  | { kind: 'FULL' }
  | { kind: 'BALANCE' }
  | { kind: 'PRODUCT'; productId: string }
  | { kind: 'PARTIAL'; search?: string; categoryId?: string; inStockOnly?: boolean };

export interface CatalogDataProvider {
  getCatalogCategories(
    queryOrOptions?: { supplierId?: CatalogSupplierId } | RequestOptions,
    options?: RequestOptions,
  ): Promise<CatalogCategory[]>;
  getCatalogSupplierIds(): Promise<CatalogSupplierId[]>;
  getCatalogProducts(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      categoryId?: string;
      status?: string;
      sort?: 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
      supplierId?: CatalogSupplierId;
    },
    options?: RequestOptions,
  ): Promise<CatalogProductPage>;
  getCatalogProductStats(
    queryOrOptions?: CatalogScopeQuery | RequestOptions,
    options?: RequestOptions,
  ): Promise<CatalogProductStatsDto>;
  getCatalogOffers(
    query?: CatalogOfferQuery,
    options?: RequestOptions,
  ): Promise<CatalogSourceOfferPage>;
  getCatalogProduct(id: string, options?: RequestOptions): Promise<CatalogProductDto>;
  updateCatalogProduct(
    id: string,
    patch: CatalogProductPatch,
    options?: RequestOptions,
  ): Promise<CatalogProductDto>;
  uploadCatalogProductImage(
    id: string,
    version: number,
    file: Blob,
    options?: RequestOptions,
  ): Promise<CatalogProductImageDto>;
  removeCatalogProductImage(
    id: string,
    version: number,
    options?: RequestOptions,
  ): Promise<CatalogProductImageDto>;
  getCatalogSyncRun(id: string, options?: RequestOptions): Promise<CatalogSyncRunDto>;
  getCatalogSyncRuns(options?: RequestOptions): Promise<CatalogSyncRunDto[]>;
  triggerCatalogSync(
    input: CatalogSyncInput,
    options?: RequestOptions,
  ): Promise<{ id: string; status: 'RUNNING' }>;
  getCatalogHealth(options?: RequestOptions): Promise<{
    botHealth: string;
    supplierHealth: string;
    lastSuccessfulSyncAt: string | null;
    latestRun?: CatalogSyncRunDto | null;
  }>;
}

export function createCatalogDataProvider(client: AdminQueryClient): CatalogDataProvider {
  const provider: CatalogDataProvider = {
    async getCatalogCategories(queryOrOptions, options) {
      const query = queryOrOptions && 'supplierId' in queryOrOptions ? queryOrOptions : undefined;
      const requestOptions = options ?? (queryOrOptions as RequestOptions | undefined);
      const suffix = query?.supplierId ? `?supplierId=${encodeURIComponent(query.supplierId)}` : '';
      return client.request<CatalogCategory[]>(`catalog/categories${suffix}`, {
        signal: requestOptions?.signal,
      });
    },
    async getCatalogSupplierIds() {
      return client.request<CatalogSupplierId[]>('catalog/suppliers');
    },
    async getCatalogProducts(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.search) sp.set('search', query.search);
      if (query?.categoryId) sp.set('categoryId', query.categoryId);
      if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
      if (query?.sort && query.sort !== 'default') sp.set('sort', query.sort);
      if (query?.supplierId) sp.set('supplierId', query.supplierId);

      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<CatalogProductPage>(`catalog/products${q}`, {
        signal: options?.signal,
      });
    },
    async getCatalogProductStats(queryOrOptions, options) {
      const query = queryOrOptions as CatalogScopeQuery | undefined;
      const requestOptions = options ?? (queryOrOptions as RequestOptions | undefined);
      const sp = new URLSearchParams();
      for (const key of ['supplierId', 'search', 'categoryId'] as const)
        if (query?.[key] !== undefined) sp.set(key, String(query[key]));
      const suffix = sp.toString() ? `?${sp}` : '';
      return client.request<CatalogProductStatsDto>(`catalog/products/stats${suffix}`, {
        signal: requestOptions?.signal,
      });
    },
    async getCatalogOffers(query, options) {
      const sp = new URLSearchParams();
      for (const key of ['supplierId', 'search', 'imported', 'page', 'limit'] as const)
        if (query?.[key] !== undefined) sp.set(key, String(query[key]));
      const suffix = sp.toString() ? `?${sp}` : '';
      return client.request<CatalogSourceOfferPage>(`catalog/offers${suffix}`, {
        signal: options?.signal,
      });
    },
    async getCatalogProduct(id, options) {
      return client.request<CatalogProductDto>(`catalog/products/${id}`, {
        signal: options?.signal,
      });
    },
    async updateCatalogProduct(id, patch, options) {
      const product = await client.request<CatalogProductDto>(`catalog/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
        signal: options?.signal,
      });
      if (
        !product ||
        product.id !== id ||
        !Number.isSafeInteger(product.version) ||
        typeof product.isPublished !== 'boolean' ||
        typeof product.title !== 'string' ||
        !(product.salePriceVnd === null || Number.isSafeInteger(product.salePriceVnd))
      ) {
        throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
      }
      return product;
    },
    async uploadCatalogProductImage(id, version, file, options) {
      const data = await client.request<CatalogProductImageDto>(
        `catalog/products/${encodeURIComponent(id)}/website-image`,
        {
          method: 'PUT',
          headers: {
            'content-type': file.type || 'application/octet-stream',
            'if-match': `"${version}"`,
          },
          body: file,
          signal: options?.signal,
        },
      );
      catalogProductsQueryCache.clear();
      return data;
    },
    async removeCatalogProductImage(id, version, options) {
      const data = await client.request<CatalogProductImageDto>(
        `catalog/products/${encodeURIComponent(id)}/website-image`,
        {
          method: 'DELETE',
          headers: { 'if-match': `"${version}"` },
          signal: options?.signal,
        },
      );
      catalogProductsQueryCache.clear();
      return data;
    },
    async getCatalogSyncRun(id, options) {
      return client.request<CatalogSyncRunDto>(`catalog/sync-runs/${id}`, {
        signal: options?.signal,
      });
    },
    async getCatalogSyncRuns(options) {
      return client.request<CatalogSyncRunDto[]>('catalog/sync-runs', {
        signal: options?.signal,
      });
    },
    async triggerCatalogSync(input, options) {
      return client.request<{ id: string; status: 'RUNNING' }>('catalog/sync-runs', {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options?.signal,
      });
    },
    async getCatalogHealth(options) {
      return client.request<{
        botHealth: string;
        supplierHealth: string;
        lastSuccessfulSyncAt: string | null;
        latestRun?: CatalogSyncRunDto | null;
      }>('catalog/health', { signal: options?.signal });
    },
  };
  return provider;
}
