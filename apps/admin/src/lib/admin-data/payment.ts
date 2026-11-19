import type { PaymentQuery, ReconciliationQuery } from '@sumistore/contracts';
import type {
  PaymentPage,
  PaymentMetrics,
  PaymentHealth,
  AdminPaymentDetail,
} from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface PaymentDataProvider {
  getPayments(
    query?: Omit<PaymentQuery, 'status'> & { status?: string },
    options?: RequestOptions,
  ): Promise<PaymentPage>;
  getPayment(id: string, options?: RequestOptions): Promise<AdminPaymentDetail>;
  getPaymentSummary(options?: RequestOptions): Promise<PaymentMetrics>;
  getPaymentHealth(options?: RequestOptions): Promise<PaymentHealth>;
  getPaymentReconciliation(
    query?: ReconciliationQuery,
    options?: RequestOptions,
  ): Promise<PaymentPage>;
}

export function createPaymentDataProvider(client: AdminQueryClient): PaymentDataProvider {
  const provider: PaymentDataProvider = {
    async getPayments(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
      if (query?.search) sp.set('search', query.search);
      if (query?.channel) sp.set('channel', query.channel);
      if (query?.from) sp.set('from', query.from);
      if (query?.to) sp.set('to', query.to);
      if (query?.dateField) sp.set('dateField', query.dateField);

      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<PaymentPage>(`payments${q}`, { signal: options?.signal });
    },
    async getPayment(id, options) {
      return client.request<AdminPaymentDetail>(`payments/${id}`, { signal: options?.signal });
    },
    async getPaymentSummary(options) {
      return client.request<PaymentMetrics>('payments/summary', { signal: options?.signal });
    },
    async getPaymentHealth(options) {
      return client.request<PaymentHealth>('payments/health', { signal: options?.signal });
    },
    async getPaymentReconciliation(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.search) sp.set('search', query.search);
      if (query?.channel) sp.set('channel', query.channel);
      if (query?.from) sp.set('from', query.from);
      if (query?.to) sp.set('to', query.to);
      if (query?.dateField) sp.set('dateField', query.dateField);
      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<PaymentPage>(`payments/reconciliation${q}`, {
        signal: options?.signal,
      });
    },
  };
  return provider;
}
