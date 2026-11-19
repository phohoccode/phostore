import type {
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
  FulfillmentPage,
  FulfillmentQuery,
  ReconciliationQuery,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { queryString, safePathSegment } from './helpers.js';

export interface FulfillmentAdminApi {
  listFulfillments(input?: FulfillmentQuery): Promise<FulfillmentPage>;
  getFulfillment(id: string): Promise<FulfillmentDetail>;
  manualReviewFulfillment(id: string): Promise<{ review: boolean }>;
  retryFulfillmentDelivery(id: string): Promise<{ queued: boolean }>;
  getFulfillmentHealth(): Promise<FulfillmentHealth>;
  getFulfillmentMetrics(): Promise<FulfillmentMetrics>;
  getFulfillmentReconciliation(input?: ReconciliationQuery): Promise<FulfillmentPage>;
}

export function createFulfillmentAdminApi(transport: AdminServerTransport): FulfillmentAdminApi {
  const provider: FulfillmentAdminApi = {
    async listFulfillments(input = {}) {
      return transport.get(`/admin/fulfillment${queryString(input)}`);
    },
    async getFulfillment(id) {
      return transport.get(`/admin/fulfillment/${safePathSegment(id, 'FULFILLMENT_ID')}`);
    },
    async manualReviewFulfillment(id) {
      return transport.request(
        'POST',
        `/admin/fulfillment/${safePathSegment(id, 'FULFILLMENT_ID')}/manual-review`,
        undefined,
        {},
      );
    },
    async retryFulfillmentDelivery(id) {
      return transport.request(
        'POST',
        `/admin/fulfillment/${safePathSegment(id, 'FULFILLMENT_ID')}/retry-delivery`,
        undefined,
        {},
      );
    },
    async getFulfillmentHealth() {
      return transport.get('/admin/fulfillment/health');
    },
    async getFulfillmentMetrics() {
      return transport.get('/admin/fulfillment/metrics');
    },
    async getFulfillmentReconciliation(input = {}) {
      return transport.get(`/admin/fulfillment/reconciliation${queryString(input)}`);
    },
  };
  return provider;
}
