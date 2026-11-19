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
  const provider: VuaviaAdminApi = {
    getVuaviaStatus() {
      return transport.get('/admin/suppliers/vuavia/status');
    },
    getVuaviaBalance() {
      return transport.get('/admin/suppliers/vuavia/balance');
    },
    getVuaviaProducts(input = {}) {
      return transport.get(`/admin/suppliers/vuavia/products${queryString(input)}`);
    },
    getVuaviaOrders(input = {}) {
      return transport.get(`/admin/suppliers/vuavia/orders${queryString(input)}`);
    },
    async getVuaviaOrder(id) {
      if (!Number.isSafeInteger(id) || id < 1)
        throw new AdminServerApiError('INVALID_ORDER_ID', 400, null);
      return transport.get(`/admin/suppliers/vuavia/orders/${id}`);
    },
    getVuaviaReconciliation(input = {}) {
      return transport.get(`/admin/suppliers/vuavia/reconciliation${queryString(input)}`);
    },
    refreshVuavia(endpoint) {
      return transport.request(
        'POST',
        '/admin/suppliers/vuavia/refresh',
        undefined,
        { endpoint },
        125000,
      );
    },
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
  return provider;
}
