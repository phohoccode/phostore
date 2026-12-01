import type { AdminServerTransport } from '../transport.js';
import { AdminServerApiError } from '../auth.js';
import { queryString } from './helpers.js';

export type SupplierAdminEndpointName = 'products' | 'balance' | 'orders';
export type SupplierAdminQuery = Record<string, string | number | boolean | null | undefined>;

/**
 * Shared typed client factory for standardized `/admin/suppliers/:supplierId/*` endpoints.
 */
export function createSupplierAdminEndpoints<
  TStatus,
  TBalance,
  TProductPage,
  TOrderPage,
  TRefresh = TBalance,
>(transport: AdminServerTransport, supplierId: string, config: { refreshTimeoutMs?: number } = {}) {
  const basePath = `/admin/suppliers/${supplierId}`;
  const refreshTimeoutMs = config.refreshTimeoutMs ?? 30000;
  return {
    getStatus(): Promise<TStatus> {
      return transport.get<TStatus>(`${basePath}/status`);
    },
    getBalance(): Promise<TBalance> {
      return transport.get<TBalance>(`${basePath}/balance`);
    },
    getProducts(input: SupplierAdminQuery = {}): Promise<TProductPage> {
      return transport.get<TProductPage>(`${basePath}/products${queryString(input)}`);
    },
    getOrders(input: SupplierAdminQuery = {}): Promise<TOrderPage> {
      return transport.get<TOrderPage>(`${basePath}/orders${queryString(input)}`);
    },
    async getOrder<TOrder>(id: number): Promise<TOrder> {
      if (!Number.isSafeInteger(id) || id < 1) {
        throw new AdminServerApiError('INVALID_ORDER_ID', 400, null);
      }
      return transport.get<TOrder>(`${basePath}/orders/${id}`);
    },
    refresh(endpoint: SupplierAdminEndpointName): Promise<TRefresh> {
      return transport.request<TRefresh>(
        'POST',
        `${basePath}/refresh`,
        undefined,
        { endpoint },
        refreshTimeoutMs,
      );
    },
  };
}
