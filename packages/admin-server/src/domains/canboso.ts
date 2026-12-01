import type { CanbosoWalletResponse, CanbosoReadResponse } from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { createSupplierAdminEndpoints } from './supplier-endpoint-factory.js';

export interface CanbosoAdminApi {
  getCanbosoProducts(input?: { page?: number; limit?: number }): Promise<CanbosoReadResponse>;
  getCanbosoBalance(): Promise<CanbosoWalletResponse>;
  getCanbosoOrders(input?: { page?: number; limit?: number }): Promise<CanbosoReadResponse>;
  refreshCanboso(endpoint: 'balance'): Promise<CanbosoWalletResponse>;
  refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<CanbosoReadResponse>;
}

export function createCanbosoAdminApi(transport: AdminServerTransport): CanbosoAdminApi {
  const endpoints = createSupplierAdminEndpoints<
    never,
    CanbosoWalletResponse,
    CanbosoReadResponse,
    CanbosoReadResponse,
    CanbosoReadResponse
  >(transport, 'canboso');

  function refreshCanboso(endpoint: 'balance'): Promise<CanbosoWalletResponse>;
  function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<CanbosoReadResponse>;
  function refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<CanbosoReadResponse> {
    return endpoints.refresh(endpoint);
  }

  return {
    getCanbosoProducts: (input = {}) => endpoints.getProducts(input),
    getCanbosoBalance: endpoints.getBalance,
    getCanbosoOrders: (input = {}) => endpoints.getOrders(input),
    refreshCanboso,
  };
}
