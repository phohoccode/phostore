import type {
  AdminOrderPage,
  AdminOrderDetail,
  AdminOrderResolutionDto,
  RefundAdminAction,
  RefundAdminActionInput,
} from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface OrderDataProvider {
  getOrders(
    query?: {
      publicCode?: string;
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      from?: string;
      to?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
      dateField?: 'createdAt' | 'paidAt';
      sort?: 'createdAt' | 'amountVnd';
      direction?: 'asc' | 'desc';
    },
    options?: RequestOptions,
  ): Promise<AdminOrderPage>;
  getOrder(id: string, options?: RequestOptions): Promise<AdminOrderDetail>;
  getOrderResolutions(
    query?: {
      status?: string;
      page?: number;
      limit?: number;
      overdue?: boolean;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<{ items: AdminOrderResolutionDto[]; page: number; limit: number; total: number }>;
  getOrderResolution(id: string, options?: RequestOptions): Promise<AdminOrderResolutionDto>;
  updateOrderResolution(
    id: string,
    action: RefundAdminAction,
    input: RefundAdminActionInput & { revision: number },
    options?: RequestOptions,
  ): Promise<AdminOrderResolutionDto>;
}

export function createOrderDataProvider(client: AdminQueryClient): OrderDataProvider {
  const provider: OrderDataProvider = {
    async getOrders(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
      if (query?.search) sp.set('search', query.search);
      if (query?.from) sp.set('from', query.from);
      if (query?.to) sp.set('to', query.to);
      if (query?.channel) sp.set('channel', query.channel);
      if (query?.dateField) sp.set('dateField', query.dateField);
      if (query?.sort) sp.set('sort', query.sort);
      if (query?.direction) sp.set('direction', query.direction);

      const exactQuery = new URLSearchParams(sp);
      if (query?.publicCode) exactQuery.set('publicCode', query.publicCode);
      return client.request<AdminOrderPage>(`orders${exactQuery.size ? `?${exactQuery}` : ''}`, {
        signal: options?.signal,
      });
    },
    async getOrder(id, options) {
      return client.request<AdminOrderDetail>(`orders/${id}`, { signal: options?.signal });
    },
    async getOrderResolutions(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
      if (query?.overdue) sp.set('overdue', 'true');
      if (query?.channel) sp.set('channel', query.channel);

      const q = sp.toString() ? `?${sp.toString()}` : '';
      return client.request<{
        items: AdminOrderResolutionDto[];
        page: number;
        limit: number;
        total: number;
      }>(`order-resolutions${q}`, { signal: options?.signal });
    },
    async getOrderResolution(id, options) {
      return client.request<AdminOrderResolutionDto>(
        `order-resolutions/${encodeURIComponent(id)}`,
        {
          signal: options?.signal,
        },
      );
    },
    async updateOrderResolution(id, action, input, options) {
      return client.request<AdminOrderResolutionDto>(
        `order-resolutions/${encodeURIComponent(id)}/${encodeURIComponent(action)}`,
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
