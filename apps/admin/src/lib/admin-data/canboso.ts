import { isCanbosoWalletResponse } from '@sumistore/contracts';
import type { CanbosoReadResponse, CanbosoWalletResponse } from '@sumistore/contracts';
import { errorFromResponse } from '../admin-feedback';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';
import { createSupplierEndpointClient } from './supplier-endpoint-factory';

export interface CanbosoDataProvider {
  getCanbosoProducts(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<CanbosoReadResponse>;
  getCanbosoBalance(options?: RequestOptions): Promise<CanbosoWalletResponse>;
  getCanbosoOrders(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<CanbosoReadResponse>;
  refreshCanboso(endpoint: 'balance', options?: RequestOptions): Promise<CanbosoWalletResponse>;
  refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<CanbosoReadResponse>;
}

export function createCanbosoDataProvider(client: AdminQueryClient): CanbosoDataProvider {
  const endpoints = createSupplierEndpointClient<
    never,
    CanbosoWalletResponse,
    CanbosoReadResponse,
    CanbosoReadResponse,
    CanbosoReadResponse
  >(client, 'canboso', {
    validateBalance: (response) => {
      if (!isCanbosoWalletResponse(response)) {
        throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
      }
      return response;
    },
  });

  function refreshCanboso(
    endpoint: 'balance',
    options?: RequestOptions,
  ): Promise<CanbosoWalletResponse>;
  function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<CanbosoReadResponse>;
  async function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<CanbosoReadResponse> {
    const response = await endpoints.refresh(endpoint, options);
    if (endpoint === 'balance' && !isCanbosoWalletResponse(response)) {
      throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
    }
    return response;
  }

  return {
    getCanbosoProducts(query, options) {
      return endpoints.getProducts(
        { page: query?.page || undefined, limit: query?.limit || undefined },
        options,
      );
    },
    getCanbosoBalance: endpoints.getBalance,
    getCanbosoOrders(query, options) {
      return endpoints.getOrders(
        { page: query?.page || undefined, limit: query?.limit || undefined },
        options,
      );
    },
    refreshCanboso,
  };
}
