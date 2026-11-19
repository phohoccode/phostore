'use client';

import React from 'react';
import type { AdminWalletInfo } from '@/types/dashboard-view';
import type { CatalogWalletDto } from '@sumistore/contracts';
import { toSumiStoreWalletViewModel } from '@/lib/supplier-wallet';
import { SupplierWalletCard } from './wallet/SupplierWalletCard';

/** @deprecated Use SupplierWalletCard with a VND supplier view model. */
export function WalletBalanceCard({
  wallet,
  onRefresh,
  isRefreshing,
  className,
}: {
  wallet: AdminWalletInfo;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  className?: string;
}) {
  const dto: CatalogWalletDto = {
    configured: true,
    supplierBalanceVnd: wallet.supplierBalanceVnd ?? wallet.lastKnownGoodBalanceVnd ?? null,
    supplierBalanceCheckedAt: wallet.supplierBalanceCheckedAt,
    lowBalanceThresholdVnd: wallet.lowBalanceThresholdVnd,
    isLowBalance: wallet.isLowBalance,
    freshness:
      wallet.balanceFreshness === 'fresh'
        ? 'FRESH'
        : wallet.balanceFreshness === 'stale' || wallet.balanceFreshness === 'error'
          ? 'STALE'
          : 'UNKNOWN',
    lastErrorCode: null,
    recentTransactions: [],
  };
  return (
    <SupplierWalletCard
      viewModel={toSumiStoreWalletViewModel(
        dto,
        wallet.errorNote ??
          (wallet.balanceFreshness === 'error'
            ? 'Không nhận được phản hồi. Đang hiển thị số dư gần nhất.'
            : null),
      )}
      onRefresh={onRefresh}
      isRefreshing={isRefreshing}
      className={className}
    />
  );
}
