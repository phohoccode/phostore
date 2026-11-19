import type {
  AdminCustomerDetail,
  AdminCustomerPage,
  AdminCustomerListQuery,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { queryString, safePathSegment } from './helpers.js';

export interface CustomerAdminApi {
  listCustomers(input?: AdminCustomerListQuery): Promise<AdminCustomerPage>;
  getCustomer(id: string): Promise<AdminCustomerDetail>;
}

export function createCustomerAdminApi(transport: AdminServerTransport): CustomerAdminApi {
  const provider: CustomerAdminApi = {
    async listCustomers(input = {}) {
      return transport.get(`/admin/customers${queryString(input)}`);
    },
    async getCustomer(id) {
      return transport.get(`/admin/customers/${safePathSegment(id, 'CUSTOMER_ID')}`);
    },
  };
  return provider;
}
