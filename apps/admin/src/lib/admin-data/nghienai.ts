import type { CatalogReadSnapshot } from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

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
  return {
    async getNghienaiStatus(options) {
      return client.request<NghienaiStatus>('suppliers/nghienai/status', {
        signal: options?.signal,
      });
    },
    async getNghienaiBalance(options) {
      return client.request<{ snapshot: CatalogReadSnapshot }>('suppliers/nghienai/balance', {
        signal: options?.signal,
      });
    },
    async refreshNghienai(endpoint, options) {
      return client.request<{ snapshot: CatalogReadSnapshot }>('suppliers/nghienai/refresh', {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
        signal: options?.signal,
      });
    },
  };
}
