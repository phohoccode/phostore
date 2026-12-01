import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export type SupplierEndpointName = 'products' | 'balance' | 'orders';
export type QueryRecord = Record<string, string | number | boolean | null | undefined>;

/** Builds a URL query suffix (`?a=1&b=2` or `''`) ignoring `undefined`/`null` values. */
export function buildQuerySuffix(values: QueryRecord): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) {
      params.set(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export interface SupplierEndpointClientOptions<TBalance> {
  refreshTimeoutMs?: number | undefined;
  validateBalance?: ((response: unknown) => TBalance) | undefined;
}

/**
 * Shared typed client factory for standardized `/suppliers/:supplierId/*` BFF endpoints.
 */
export function createSupplierEndpointClient<
  TStatus,
  TBalance,
  TProductPage,
  TOrderPage,
  TRefresh = TBalance,
>(
  client: AdminQueryClient,
  supplierId: string,
  config: SupplierEndpointClientOptions<TBalance> = {},
) {
  const basePath = `suppliers/${supplierId}`;
  return {
    getStatus(options?: RequestOptions): Promise<TStatus> {
      return client.request<TStatus>(`${basePath}/status`, {
        signal: options?.signal,
      });
    },
    async getBalance(options?: RequestOptions): Promise<TBalance> {
      const response = await client.request<TBalance>(`${basePath}/balance`, {
        signal: options?.signal,
      });
      return config.validateBalance ? config.validateBalance(response) : response;
    },
    getProducts(query: QueryRecord = {}, options?: RequestOptions): Promise<TProductPage> {
      return client.request<TProductPage>(`${basePath}/products${buildQuerySuffix(query)}`, {
        signal: options?.signal,
      });
    },
    getOrders(query: QueryRecord = {}, options?: RequestOptions): Promise<TOrderPage> {
      return client.request<TOrderPage>(`${basePath}/orders${buildQuerySuffix(query)}`, {
        signal: options?.signal,
      });
    },
    getOrder<TOrder>(id: number, options?: RequestOptions): Promise<TOrder> {
      return client.request<TOrder>(`${basePath}/orders/${id}`, {
        signal: options?.signal,
      });
    },
    refresh(endpoint: SupplierEndpointName, options?: RequestOptions): Promise<TRefresh> {
      return client.request<TRefresh>(
        `${basePath}/refresh`,
        {
          method: 'POST',
          body: JSON.stringify({ endpoint }),
          signal: options?.signal,
        },
        config.refreshTimeoutMs,
      );
    },
  };
}
