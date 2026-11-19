import { supplierAdminReadPath } from '@sumistore/contracts';
import type {
  SupplierAdminReadEndpoint,
  SupplierAdminReadQuery,
  CatalogSupplierId,
  CatalogSupplierHealth,
  CatalogSupplierSyncResult,
} from '@sumistore/contracts';
import { errorFromResponse } from '../admin-feedback';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface SupplierDataProvider {
  getSupplierIds(options?: RequestOptions): Promise<CatalogSupplierId[]>;
  getCatalogSupplierHealth(
    supplierId: CatalogSupplierId,
    options?: RequestOptions,
  ): Promise<CatalogSupplierHealth>;
  syncCatalogSupplier(
    supplierId: CatalogSupplierId,
    options?: RequestOptions,
  ): Promise<CatalogSupplierSyncResult>;
  setCanbosoSalesEnabled(
    enabled: boolean,
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoSalesControlDto>;
  setSupplierSalesEnabled(
    supplierId: CatalogSupplierId,
    enabled: boolean,
    options?: RequestOptions,
    approval?: import('@sumistore/contracts').SupplierApproval,
  ): Promise<import('@sumistore/contracts').SupplierSalesControlDto>;
  getSupplierRead(
    supplierId: CatalogSupplierId,
    endpoint: SupplierAdminReadEndpoint,
    query?: SupplierAdminReadQuery,
    options?: RequestOptions,
    orderId?: number,
  ): Promise<unknown>;
}

export function createSupplierDataProvider(client: AdminQueryClient): SupplierDataProvider {
  const provider: SupplierDataProvider = {
    async getSupplierIds(options) {
      return client.request<CatalogSupplierId[]>('catalog/suppliers', {
        signal: options?.signal,
      });
    },
    async getCatalogSupplierHealth(supplierId, options) {
      return client.request(`catalog/suppliers/${encodeURIComponent(supplierId)}/health`, {
        signal: options?.signal,
      });
    },
    async syncCatalogSupplier(supplierId, options) {
      return client.request(`catalog/suppliers/${encodeURIComponent(supplierId)}/sync`, {
        method: 'POST',
        body: '{}',
        signal: options?.signal,
      });
    },
    async setCanbosoSalesEnabled(enabled, options) {
      return provider.setSupplierSalesEnabled('canboso', enabled, options) as Promise<
        import('@sumistore/contracts').CanbosoSalesControlDto
      >;
    },
    async setSupplierSalesEnabled(supplierId, enabled, options, approval) {
      return client.request(
        `catalog/suppliers/${encodeURIComponent(supplierId)}/sales`,
        {
          method: 'POST',
          body: JSON.stringify({
            action: enabled ? 'enable' : 'disable',
            ...(approval ? { approval } : {}),
          }),
          signal: options?.signal,
        },
        supplierId === 'vuavia' ? 150_000 : undefined,
      );
    },
    async getSupplierRead(supplierId, endpoint, query = {}, options, orderId) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value !== undefined) params.set(key, String(value));
      const result = supplierAdminReadPath(
        supplierId,
        endpoint,
        params,
        orderId === undefined ? undefined : String(orderId),
      );
      if ('error' in result) throw errorFromResponse({ code: result.error }, result.status);
      return client.request(result.path, { signal: options?.signal });
    },
  };
  return provider;
}
