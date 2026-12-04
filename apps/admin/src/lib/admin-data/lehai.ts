import type { CatalogReadSnapshot } from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';
import { createSupplierEndpointClient } from './supplier-endpoint-factory';

export type LehaiStatus = {
  supplierId: 'lehai';
  configured: boolean;
  status: string;
  purchaseEnabled: boolean;
  reads: Array<{
    endpoint: string;
    fetched_at: string | null;
    last_attempt_at: string | null;
    error_code: string | null;
  }>;
};

export interface LehaiDataProvider {
  getLehaiStatus(options?: RequestOptions): Promise<LehaiStatus>;
  getLehaiBalance(options?: RequestOptions): Promise<{ snapshot: CatalogReadSnapshot }>;
  refreshLehai(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<{ snapshot: CatalogReadSnapshot }>;
}

export function createLehaiDataProvider(client: AdminQueryClient): LehaiDataProvider {
  const endpoints = createSupplierEndpointClient<
    LehaiStatus,
    { snapshot: CatalogReadSnapshot },
    never,
    never
  >(client, 'lehai');

  return {
    getLehaiStatus: endpoints.getStatus,
    getLehaiBalance: endpoints.getBalance,
    refreshLehai: endpoints.refresh,
  };
}
