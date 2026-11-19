import type { CanbosoWalletResponse, CanbosoReadResponse } from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { queryString } from './helpers.js';

export interface CanbosoAdminApi {
  getCanbosoProducts(input?: { page?: number; limit?: number }): Promise<CanbosoReadResponse>;
  getCanbosoBalance(): Promise<CanbosoWalletResponse>;
  getCanbosoOrders(input?: { page?: number; limit?: number }): Promise<CanbosoReadResponse>;
  refreshCanboso(endpoint: 'balance'): Promise<CanbosoWalletResponse>;
  refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
}

export function createCanbosoAdminApi(transport: AdminServerTransport): CanbosoAdminApi {
  function refreshCanboso(endpoint: 'balance'): Promise<CanbosoWalletResponse>;
  function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
  async function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse> {
    return transport.request(
      'POST',
      '/admin/suppliers/canboso/refresh',
      undefined,
      { endpoint },
      30000,
    );
  }
  const provider: CanbosoAdminApi = {
    async getCanbosoProducts(input = {}) {
      return transport.get(`/admin/suppliers/canboso/products${queryString(input)}`);
    },
    async getCanbosoBalance() {
      return transport.get('/admin/suppliers/canboso/balance');
    },
    async getCanbosoOrders(input = {}) {
      return transport.get(`/admin/suppliers/canboso/orders${queryString(input)}`);
    },
    refreshCanboso,
  };
  return provider;
}
