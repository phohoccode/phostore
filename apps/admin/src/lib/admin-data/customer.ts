import type { AdminCustomerPage, AdminCustomerDetail } from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface CustomerDataProvider {
  getCustomers(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      from?: string;
      to?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<AdminCustomerPage>;
  getCustomer(id: string, options?: RequestOptions): Promise<AdminCustomerDetail>;
}

export function createCustomerDataProvider(client: AdminQueryClient): CustomerDataProvider {
  const provider: CustomerDataProvider = {
    async getCustomers(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.search) sp.set('search', query.search);
      if (query?.from) sp.set('from', query.from);
      if (query?.to) sp.set('to', query.to);
      if (query?.channel) sp.set('channel', query.channel);

      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<AdminCustomerPage>(`customers${q}`, { signal: options?.signal });
    },
    async getCustomer(id, options) {
      return client.request<AdminCustomerDetail>(`customers/${id}`, { signal: options?.signal });
    },
  };
  return provider;
}
