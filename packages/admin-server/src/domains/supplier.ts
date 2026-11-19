import type {
  CatalogSupplierId,
  CatalogSupplierHealth,
  CatalogSupplierSyncResult,
  SupplierAdminReadEndpoint,
  SupplierAdminReadQuery,
} from '@sumistore/contracts';
import { isSupplierId, supplierAdminReadPath } from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { AdminServerApiError } from '../auth.js';

export interface SupplierAdminApi {
  getSupplierIds(): Promise<CatalogSupplierId[]>;
  getCatalogSupplierHealth(supplierId: CatalogSupplierId): Promise<CatalogSupplierHealth>;
  syncCatalogSupplier(supplierId: CatalogSupplierId): Promise<CatalogSupplierSyncResult>;
  setCanbosoSalesEnabled(
    enabled: boolean,
  ): Promise<import('@sumistore/contracts').CanbosoSalesControlDto>;
  setSupplierSalesEnabled(
    supplierId: CatalogSupplierId,
    enabled: boolean,
    approval?: import('@sumistore/contracts').SupplierApproval,
  ): Promise<import('@sumistore/contracts').SupplierSalesControlDto>;
  getSupplierRead<T = unknown>(
    supplierId: CatalogSupplierId,
    endpoint: SupplierAdminReadEndpoint,
    input?: SupplierAdminReadQuery,
    orderId?: number,
  ): Promise<T>;
}

export function createSupplierAdminApi(transport: AdminServerTransport): SupplierAdminApi {
  const provider: SupplierAdminApi = {
    async getSupplierIds() {
      return transport.get('/admin/catalog/suppliers');
    },
    async getCatalogSupplierHealth(supplierId) {
      // Shape check only; the server enforces registry membership fail-closed.
      if (!isSupplierId(supplierId))
        throw new AdminServerApiError('INVALID_SUPPLIER_ID', 400, null);
      return transport.get(`/admin/catalog/suppliers/${supplierId}/health`);
    },
    async syncCatalogSupplier(supplierId) {
      // Shape check only; the server enforces registry membership fail-closed.
      if (!isSupplierId(supplierId))
        throw new AdminServerApiError('INVALID_SUPPLIER_ID', 400, null);
      return transport.request(
        'POST',
        `/admin/catalog/suppliers/${supplierId}/sync`,
        undefined,
        {},
        supplierId === 'vuavia' ? 125000 : 30000,
      );
    },
    async setCanbosoSalesEnabled(enabled) {
      return provider.setSupplierSalesEnabled('canboso', enabled) as Promise<
        import('@sumistore/contracts').CanbosoSalesControlDto
      >;
    },
    async setSupplierSalesEnabled(supplierId, enabled, approval) {
      return transport.request(
        'POST',
        `/admin/catalog/suppliers/${supplierId}/sales`,
        undefined,
        { action: enabled ? 'enable' : 'disable', ...(approval ? { approval } : {}) },
        supplierId === 'vuavia' ? 145000 : 30000,
      );
    },
    async getSupplierRead<T = unknown>(
      supplierId: CatalogSupplierId,
      endpoint: SupplierAdminReadEndpoint,
      input: SupplierAdminReadQuery = {},
      orderId?: number,
    ): Promise<T> {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(input))
        if (value !== undefined) query.set(key, String(value));
      const result = supplierAdminReadPath(
        supplierId,
        endpoint,
        query,
        orderId === undefined ? undefined : String(orderId),
      );
      if ('error' in result) throw new AdminServerApiError(result.error, result.status, null);
      return transport.get(`/admin/${result.path}`);
    },
  };
  return provider;
}
