import type { CatalogReadSnapshot } from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';
import { createSupplierEndpointClient } from './supplier-endpoint-factory';

export type NghienaiStatus = {
  supplierId: 'nghienai';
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

export interface NghienaiDataProvider {
  getNghienaiStatus(options?: RequestOptions): Promise<NghienaiStatus>;
  getNghienaiBalance(options?: RequestOptions): Promise<{ snapshot: CatalogReadSnapshot }>;
  refreshNghienai(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<{ snapshot: CatalogReadSnapshot }>;
}

export function createNghienaiDataProvider(client: AdminQueryClient): NghienaiDataProvider {
  const endpoints = createSupplierEndpointClient<
    NghienaiStatus,
    { snapshot: CatalogReadSnapshot },
    never,
    never
  >(client, 'nghienai');

  return {
    getNghienaiStatus: endpoints.getStatus,
    getNghienaiBalance: endpoints.getBalance,
    refreshNghienai: endpoints.refresh,
  };
}
