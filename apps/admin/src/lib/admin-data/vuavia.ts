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
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface VuaviaDataProvider {
  getVuaviaStatus(options?: RequestOptions): Promise<VuaviaStatus>;
  getVuaviaBalance(options?: RequestOptions): Promise<{ snapshot: VuaviaReadSnapshot }>;
  getVuaviaProducts(
    query?: VuaviaProductsQuery,
    options?: RequestOptions,
  ): Promise<VuaviaPage<VuaviaProductMetadata>>;
  getVuaviaOrders(
    query?: { page?: number; size?: number },
    options?: RequestOptions,
  ): Promise<VuaviaPage<VuaviaOrderMetadata>>;
  getVuaviaOrder(id: number, options?: RequestOptions): Promise<VuaviaOrderMetadata>;
  getVuaviaReconciliation(
    query?: { page?: number; size?: number },
    options?: RequestOptions,
  ): Promise<VuaviaReconciliation[]>;
  refreshVuavia(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<{ snapshot: VuaviaReadSnapshot }>;
  bindVuaviaReference(
    orderId: string,
    input: VuaviaBindReference,
    options?: RequestOptions,
  ): Promise<{ orderId: string; supplierOrderId: string; supplierPosts: 0 }>;
}

export function createVuaviaDataProvider(client: AdminQueryClient): VuaviaDataProvider {
  const provider: VuaviaDataProvider = {
    async getVuaviaStatus(options) {
      return client.request<VuaviaStatus>('suppliers/vuavia/status', {
        signal: options?.signal,
      });
    },
    async getVuaviaBalance(options) {
      return client.request<{ snapshot: VuaviaReadSnapshot }>('suppliers/vuavia/balance', {
        signal: options?.signal,
      });
    },
    async getVuaviaProducts(query, options) {
      const sp = new URLSearchParams();
      if (query?.page !== undefined) sp.set('page', String(query.page));
      if (query?.size !== undefined) sp.set('size', String(query.size));
      if (query?.q) sp.set('q', query.q);
      if (query?.categoryId !== undefined) sp.set('categoryId', String(query.categoryId));
      if (query?.sort) sp.set('sort', query.sort);
      const qs = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<VuaviaPage<VuaviaProductMetadata>>(`suppliers/vuavia/products${qs}`, {
        signal: options?.signal,
      });
    },
    async getVuaviaOrders(query, options) {
      const sp = new URLSearchParams();
      if (query?.page !== undefined) sp.set('page', String(query.page));
      if (query?.size !== undefined) sp.set('size', String(query.size));
      const qs = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<VuaviaPage<VuaviaOrderMetadata>>(`suppliers/vuavia/orders${qs}`, {
        signal: options?.signal,
      });
    },
    async getVuaviaOrder(id, options) {
      return client.request<VuaviaOrderMetadata>(`suppliers/vuavia/orders/${id}`, {
        signal: options?.signal,
      });
    },
    async getVuaviaReconciliation(query, options) {
      const sp = new URLSearchParams();
      if (query?.page !== undefined) sp.set('page', String(query.page));
      if (query?.size !== undefined) sp.set('size', String(query.size));
      const qs = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<VuaviaReconciliation[]>(`suppliers/vuavia/reconciliation${qs}`, {
        signal: options?.signal,
      });
    },
    async refreshVuavia(endpoint, options) {
      return client.request<{ snapshot: VuaviaReadSnapshot }>('suppliers/vuavia/refresh', {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
        signal: options?.signal,
      });
    },
    async bindVuaviaReference(orderId, input, options) {
      return client.request<{ orderId: string; supplierOrderId: string; supplierPosts: 0 }>(
        `suppliers/vuavia/reconciliation/${orderId}/reference`,
        {
          method: 'POST',
          body: JSON.stringify(input),
          signal: options?.signal,
        },
      );
    },
  };
  return provider;
}
