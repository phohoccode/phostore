import type { CatalogWalletDto } from '@sumistore/contracts';
import type { AdminWalletInfo } from '@/types/dashboard-view';
import { friendlyError } from './admin-feedback';

export function supplierWalletView(dto: CatalogWalletDto): AdminWalletInfo {
  return {
    supplierBalanceVnd: dto.supplierBalanceVnd,
    supplierBalanceCheckedAt: dto.supplierBalanceCheckedAt,
    lowBalanceThresholdVnd: dto.lowBalanceThresholdVnd,
    isLowBalance: dto.isLowBalance,
    balanceFreshness: dto.lastErrorCode
      ? dto.supplierBalanceVnd === null ? 'error' : 'stale'
      : dto.freshness === 'FRESH' ? 'fresh' : dto.freshness === 'STALE' ? 'stale' : 'unknown',
    lastKnownGoodBalanceVnd: dto.supplierBalanceVnd,
    errorNote: dto.lastErrorCode
      ? friendlyError({ code: dto.lastErrorCode, statusCode: 502 })
      : null,
    recentTransactions: [],
  };
}
