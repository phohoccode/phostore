import type { CatalogWalletDto } from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';

export interface WalletAdminApi {
  getWallet(): Promise<CatalogWalletDto>;
  refreshWallet(): Promise<CatalogWalletDto>;
}

export function createWalletAdminApi(transport: AdminServerTransport): WalletAdminApi {
  const provider: WalletAdminApi = {
    async getWallet() {
      return transport.get('/admin/supplier/wallet');
    },
    async refreshWallet() {
      return transport.request('POST', '/admin/supplier/wallet/refresh', undefined, {}, 30000);
    },
  };
  return provider;
}
