import type {
  FulfillmentPage,
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
} from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface FulfillmentDataProvider {
  getFulfillments(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<FulfillmentPage>;
  getFulfillment(id: string, options?: RequestOptions): Promise<FulfillmentDetail>;
  getFulfillmentHealth(options?: RequestOptions): Promise<FulfillmentHealth>;
  getFulfillmentMetrics(options?: RequestOptions): Promise<FulfillmentMetrics>;
  getFulfillmentReconciliation(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<FulfillmentPage>;
  manualReviewFulfillment(id: string, options?: RequestOptions): Promise<{ review: boolean }>;
  retryFulfillmentDelivery(id: string, options?: RequestOptions): Promise<{ queued: boolean }>;
}

export function createFulfillmentDataProvider(client: AdminQueryClient): FulfillmentDataProvider {
  const provider: FulfillmentDataProvider = {
    async getFulfillments(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
      if (query?.search?.trim()) sp.set('search', query.search.trim());
      if (query?.channel) sp.set('channel', query.channel);

      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<FulfillmentPage>(`fulfillment${q}`, { signal: options?.signal });
    },
    async getFulfillment(id, options) {
      return client.request<FulfillmentDetail>(`fulfillment/${id}`, { signal: options?.signal });
    },
    async getFulfillmentHealth(options) {
      return client.request<FulfillmentHealth>('fulfillment/health', {
        signal: options?.signal,
      });
    },
    async getFulfillmentMetrics(options) {
      return client.request<FulfillmentMetrics>('fulfillment/metrics', {
        signal: options?.signal,
      });
    },
    async getFulfillmentReconciliation(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.search?.trim()) sp.set('search', query.search.trim());
      if (query?.channel) sp.set('channel', query.channel);
      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<FulfillmentPage>(`fulfillment/reconciliation${q}`, {
        signal: options?.signal,
      });
    },
    async manualReviewFulfillment(id, options) {
      return client.request<{ review: boolean }>(
        `fulfillment/${encodeURIComponent(id)}/manual-review`,
        {
          method: 'POST',
          body: JSON.stringify({}),
          signal: options?.signal,
        },
      );
    },
    async retryFulfillmentDelivery(id, options) {
      return client.request<{ queued: boolean }>(
        `fulfillment/${encodeURIComponent(id)}/retry-delivery`,
        {
          method: 'POST',
          body: JSON.stringify({}),
          signal: options?.signal,
        },
      );
    },
  };
  return provider;
}
