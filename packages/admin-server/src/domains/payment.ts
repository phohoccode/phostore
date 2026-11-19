import type {
  AdminPaymentDetail,
  PaymentHealth,
  PaymentMetrics,
  PaymentPage,
  PaymentQuery,
  ReconciliationQuery,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { queryString, safePathSegment } from './helpers.js';

export interface PaymentAdminApi {
  listPayments(input?: PaymentQuery): Promise<PaymentPage>;
  getPayment(id: string): Promise<AdminPaymentDetail>;
  getPaymentHealth(): Promise<PaymentHealth>;
  getPaymentMetrics(): Promise<PaymentMetrics>;
  getPaymentReconciliation(input?: ReconciliationQuery): Promise<PaymentPage>;
}

export function createPaymentAdminApi(transport: AdminServerTransport): PaymentAdminApi {
  const provider: PaymentAdminApi = {
    async listPayments(input = {}) {
      return transport.get(`/admin/payments${queryString(input)}`);
    },
    async getPayment(id) {
      return transport.get(`/admin/payments/${safePathSegment(id, 'PAYMENT_ID')}`);
    },
    async getPaymentHealth() {
      return transport.get('/admin/payments/health');
    },
    async getPaymentMetrics() {
      return transport.get('/admin/payments/summary');
    },
    async getPaymentReconciliation(input = {}) {
      return transport.get(`/admin/payments/reconciliation${queryString(input)}`);
    },
  };
  return provider;
}
