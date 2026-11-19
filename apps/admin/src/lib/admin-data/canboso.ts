import { isCanbosoWalletResponse } from '@sumistore/contracts';
import type { CanbosoWalletResponse } from '@sumistore/contracts';
import { errorFromResponse } from '../admin-feedback';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface CanbosoDataProvider {
  getCanbosoProducts(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
  getCanbosoBalance(options?: RequestOptions): Promise<CanbosoWalletResponse>;
  getCanbosoOrders(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
  refreshCanboso(endpoint: 'balance', options?: RequestOptions): Promise<CanbosoWalletResponse>;
  refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
}

export function createCanbosoDataProvider(client: AdminQueryClient): CanbosoDataProvider {
  function refreshCanboso(
    endpoint: 'balance',
    options?: RequestOptions,
  ): Promise<CanbosoWalletResponse>;
  function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
  async function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse> {
    const response = await client.request<import('@sumistore/contracts').CanbosoReadResponse>(
      'suppliers/canboso/refresh',
      {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
        signal: options?.signal,
      },
    );
    if (endpoint === 'balance' && !isCanbosoWalletResponse(response))
      throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
    return response;
  }
  const provider: CanbosoDataProvider = {
    async getCanbosoProducts(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : '';
      return client.request(`suppliers/canboso/products${qs}`, { signal: options?.signal });
    },
    async getCanbosoBalance(options) {
      const response = await client.request<CanbosoWalletResponse>('suppliers/canboso/balance', {
        signal: options?.signal,
      });
      if (!isCanbosoWalletResponse(response))
        throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
      return response;
    },
    async getCanbosoOrders(query, options) {
      const sp = new URLSearchParams();
      if (query?.page) sp.set('page', String(query.page));
      if (query?.limit) sp.set('limit', String(query.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : '';
      return client.request(`suppliers/canboso/orders${qs}`, { signal: options?.signal });
    },
    refreshCanboso,
  };
  return provider;
}
