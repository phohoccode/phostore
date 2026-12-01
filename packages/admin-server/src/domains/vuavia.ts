import type {
  VuaviaStatus,
  VuaviaReadSnapshot,
  VuaviaPage,
  VuaviaProductMetadata,
  VuaviaOrderMetadata,
  VuaviaProductsQuery,
  VuaviaReconciliation,
  VuaviaBindReference,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { AdminServerApiError } from '../auth.js';
import { queryString } from './helpers.js';
import { createSupplierAdminEndpoints } from './supplier-endpoint-factory.js';

export interface VuaviaAdminApi {
  getVuaviaStatus(): Promise<VuaviaStatus>;
  getVuaviaBalance(): Promise<{ snapshot: VuaviaReadSnapshot }>;
  getVuaviaProducts(input?: VuaviaProductsQuery): Promise<VuaviaPage<VuaviaProductMetadata>>;
  getVuaviaOrders(input?: {
    page?: number;
    size?: number;
  }): Promise<VuaviaPage<VuaviaOrderMetadata>>;
  getVuaviaOrder(id: number): Promise<VuaviaOrderMetadata>;
  getVuaviaReconciliation(input?: {
    page?: number;
    size?: number;
  }): Promise<VuaviaReconciliation[]>;
  refreshVuavia(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<{ snapshot: VuaviaReadSnapshot }>;
  bindVuaviaReference(
    orderId: string,
    input: VuaviaBindReference,
  ): Promise<{ orderId: string; supplierOrderId: string; supplierPosts: 0 }>;
}

export function createVuaviaAdminApi(transport: AdminServerTransport): VuaviaAdminApi {
  const endpoints = createSupplierAdminEndpoints<
    VuaviaStatus,
    { snapshot: VuaviaReadSnapshot },
    VuaviaPage<VuaviaProductMetadata>,
    VuaviaPage<VuaviaOrderMetadata>
  >(transport, 'vuavia', { refreshTimeoutMs: 125000 });

  return {
    getVuaviaStatus: endpoints.getStatus,
    getVuaviaBalance: endpoints.getBalance,
    getVuaviaProducts: (input = {}) =>
      endpoints.getProducts({
        page: input.page,
        size: input.size,
        q: input.q,
        categoryId: input.categoryId,
        sort: input.sort,
      }),
    getVuaviaOrders: (input = {}) => endpoints.getOrders(input),
    getVuaviaOrder: (id) => endpoints.getOrder<VuaviaOrderMetadata>(id),
    getVuaviaReconciliation(input = {}) {
      return transport.get(`/admin/suppliers/vuavia/reconciliation${queryString(input)}`);
    },
    refreshVuavia: endpoints.refresh,
    async bindVuaviaReference(orderId, input) {
      if (!/^[a-f0-9-]{36}$/i.test(orderId))
        throw new AdminServerApiError('INVALID_ORDER_ID', 400, null);
      return transport.request(
        'POST',
        `/admin/suppliers/vuavia/reconciliation/${orderId}/reference`,
        undefined,
        input,
      );
    },
  };
}
