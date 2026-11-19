import type {
  AdminOrderDetail,
  AdminOrderPage,
  AdminOrderResolutionDto,
  RefundAdminActionInput,
  AdminOrderListQuery,
  AdminOrderResolutionQuery,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { queryString, safePathSegment, safeResolutionAction } from './helpers.js';

export interface OrderAdminApi {
  listOrders(input?: AdminOrderListQuery): Promise<AdminOrderPage>;
  getOrder(id: string): Promise<AdminOrderDetail>;
  listOrderResolutions(
    input?: AdminOrderResolutionQuery,
  ): Promise<{ items: AdminOrderResolutionDto[]; page: number; limit: number; total: number }>;
  getOrderResolution(id: string): Promise<AdminOrderResolutionDto>;
  updateOrderResolution(
    id: string,
    action: string,
    input: RefundAdminActionInput & { revision: number },
  ): Promise<AdminOrderResolutionDto>;
}

export function createOrderAdminApi(transport: AdminServerTransport): OrderAdminApi {
  const provider: OrderAdminApi = {
    async listOrders(input = {}) {
      return transport.get(`/admin/orders${queryString(input)}`);
    },
    async getOrder(id) {
      return transport.get(`/admin/orders/${safePathSegment(id, 'ORDER_ID')}`);
    },
    async listOrderResolutions(input = {}) {
      return transport.get(`/admin/order-resolutions${queryString(input)}`);
    },
    async getOrderResolution(id) {
      return transport.get(`/admin/order-resolutions/${safePathSegment(id, 'ORDER_ID')}`);
    },
    async updateOrderResolution(id, action, input) {
      return transport.request(
        'POST',
        `/admin/order-resolutions/${safePathSegment(id, 'ORDER_ID')}/${safeResolutionAction(action)}`,
        undefined,
        input,
      );
    },
  };
  return provider;
}
