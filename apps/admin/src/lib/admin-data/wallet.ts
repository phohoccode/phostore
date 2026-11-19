import type { CatalogWalletDto } from '@sumistore/contracts';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

/** Operational supplier wallet transport kept separate from catalog and supplier reads. */
export interface WalletDataProvider {
  getSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto>;
  refreshSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto>;
}

export function createWalletDataProvider(client: AdminQueryClient): WalletDataProvider {
  return {
    async getSupplierWallet(options) {
      return client.request<CatalogWalletDto>('supplier/wallet', { signal: options?.signal });
    },
    async refreshSupplierWallet(options) {
      return client.request<CatalogWalletDto>('supplier/wallet/refresh', {
        method: 'POST',
        body: '{}',
        signal: options?.signal,
      });
    },
  };
}
