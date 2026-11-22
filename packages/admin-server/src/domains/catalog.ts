import type {
  CatalogCategoryDto,
  CatalogHealthDto,
  CatalogProductDto,
  CatalogProductImageDto,
  CatalogProductPage,
  CatalogProductStatsDto,
  CatalogSyncRunDto,
  CatalogSourceOfferPage,
  CatalogOfferQuery,
  CatalogScopeQuery,
  CatalogSupplierId,
  CatalogProductQuery,
  CatalogProductPatch,
  CatalogSyncInput,
  CatalogSyncStart,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import type { AdminSession } from '../auth.js';
import { AdminServerApiError } from '../auth.js';
import { queryString, safePathSegment } from './helpers.js';

export interface CatalogAdminApi {
  getCatalogCategories(input?: { supplierId?: CatalogSupplierId }): Promise<CatalogCategoryDto[]>;
  getCatalogOffers(input?: CatalogOfferQuery): Promise<CatalogSourceOfferPage>;
  getCatalogProducts(input?: CatalogProductQuery): Promise<CatalogProductPage>;
  getCatalogProductStats(input?: CatalogScopeQuery): Promise<CatalogProductStatsDto>;
  getCatalogProduct(id: string): Promise<CatalogProductDto>;
  updateCatalogProduct(id: string, patch: CatalogProductPatch): Promise<CatalogProductDto>;
  uploadCatalogProductImage(
    id: string,
    version: number,
    bytes: Uint8Array,
    contentType: string,
  ): Promise<CatalogProductImageDto>;
  removeCatalogProductImage(id: string, version: number): Promise<CatalogProductImageDto>;
  startCatalogSync(input: CatalogSyncInput): Promise<CatalogSyncStart>;
  getCatalogSyncRun(id: string): Promise<CatalogSyncRunDto>;
  getCatalogSyncRuns(): Promise<CatalogSyncRunDto[]>;
  getCatalogHealth(session?: AdminSession): Promise<CatalogHealthDto>;
}

export function createCatalogAdminApi(transport: AdminServerTransport): CatalogAdminApi {
  const provider: CatalogAdminApi = {
    async getCatalogCategories(input = {}) {
      return transport.get(`/admin/catalog/categories${queryString(input)}`);
    },
    async getCatalogOffers(input = {}) {
      return transport.get(`/admin/catalog/offers${queryString(input)}`);
    },
    async getCatalogProducts(input = {}) {
      return transport.get(
        `/admin/catalog/products${queryString({ ...input, ids: input.ids?.join(',') })}`,
      );
    },
    async getCatalogProductStats(input = {}) {
      return transport.get(`/admin/catalog/products/stats${queryString(input)}`);
    },
    async getCatalogProduct(id) {
      return transport.get(`/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}`);
    },
    async updateCatalogProduct(id, patch) {
      if (!Number.isInteger(patch.version) || patch.version < 1)
        throw new AdminServerApiError('INVALID_PRODUCT_PATCH', 400, null);
      return transport.request(
        'PATCH',
        `/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}`,
        undefined,
        patch,
      );
    },
    async uploadCatalogProductImage(id, version, bytes, contentType) {
      if (!Number.isInteger(version) || version < 1 || !bytes.length || !contentType)
        throw new AdminServerApiError('INVALID_PRODUCT_IMAGE_REQUEST', 400, null);
      return transport.request(
        'PUT',
        `/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}/website-image`,
        undefined,
        undefined,
        30000,
        { body: bytes, contentType, ifMatch: `"${version}"` },
      );
    },
    async removeCatalogProductImage(id, version) {
      if (!Number.isInteger(version) || version < 1)
        throw new AdminServerApiError('INVALID_PRODUCT_IMAGE_REQUEST', 400, null);
      return transport.request(
        'DELETE',
        `/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}/website-image`,
        undefined,
        undefined,
        30000,
        { ifMatch: `"${version}"` },
      );
    },
    async startCatalogSync(input) {
      return transport.request('POST', '/admin/catalog/sync-runs', undefined, input);
    },
    async getCatalogSyncRun(id) {
      return transport.get<CatalogSyncRunDto>(
        `/admin/catalog/sync-runs/${safePathSegment(id, 'SYNC_ID')}`,
      );
    },
    async getCatalogSyncRuns() {
      return transport.get('/admin/catalog/sync-runs');
    },
    async getCatalogHealth(session) {
      return transport.request('GET', '/admin/catalog/health', session);
    },
  };
  return provider;
}
