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
import { buildQuerySuffix, createSupplierEndpointClient } from './supplier-endpoint-factory';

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
  const endpoints = createSupplierEndpointClient<
    VuaviaStatus,
    { snapshot: VuaviaReadSnapshot },
    VuaviaPage<VuaviaProductMetadata>,
    VuaviaPage<VuaviaOrderMetadata>
  >(client, 'vuavia');

  return {
    getVuaviaStatus: endpoints.getStatus,
    getVuaviaBalance: endpoints.getBalance,
    getVuaviaProducts(query, options) {
      return endpoints.getProducts(
        {
          page: query?.page,
          size: query?.size,
          q: query?.q || undefined,
          categoryId: query?.categoryId,
          sort: query?.sort || undefined,
        },
        options,
      );
    },
    getVuaviaOrders(query, options) {
      return endpoints.getOrders({ page: query?.page, size: query?.size }, options);
    },
    getVuaviaOrder: (id, options) => endpoints.getOrder<VuaviaOrderMetadata>(id, options),
    getVuaviaReconciliation(query, options) {
      const qs = buildQuerySuffix({ page: query?.page, size: query?.size });
      return client.request<VuaviaReconciliation[]>(`suppliers/vuavia/reconciliation${qs}`, {
        signal: options?.signal,
      });
    },
    refreshVuavia: endpoints.refresh,
    bindVuaviaReference(orderId, input, options) {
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
}
