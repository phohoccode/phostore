'use client';

import React, { useEffect } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import {
  SupplierWalletCard,
  SupplierWalletCardSkeleton,
} from '@/components/wallet/SupplierWalletCard';
import { supplierWalletsVnd } from '@/lib/supplier-wallet-vnd';
import { formatCurrencyVnd } from '@/lib/formatters';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { useSupplierWalletCard } from '@/lib/use-supplier-wallet-card';
import type {
  CatalogReadSnapshot,
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';

const WALLET_SNAPSHOT_POLL_MS = 60_000;
const VUAVIA_RECONCILE_CODES = ['VUAVIA_REFRESH_COOLDOWN', 'VUAVIA_REFRESH_IN_PROGRESS'] as const;
const NGHIENAI_RECONCILE_CODES = [
  'NGHIENAI_REFRESH_COOLDOWN',
  'NGHIENAI_REFRESH_IN_PROGRESS',
] as const;
const LEHAI_RECONCILE_CODES = [
  'LEHAI_REFRESH_COOLDOWN',
  'LEHAI_REFRESH_IN_PROGRESS',
] as const;

export default function WalletPage() {
  const { handleAuthError, status } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { updateBadges } = useAdminBadges();

  const sumi = useSupplierWalletCard<CatalogWalletDto>({
    fetchSnapshot: (signal) => dataProvider.getSupplierWallet({ signal }),
    refreshSnapshot: () => dataProvider.refreshSupplierWallet(),
    handleAuthError,
    getRefreshAvailableAt: (dto) => dto.refreshAvailableAt,
    onSnapshot: (dto) => updateBadges({ isLowBalance: dto.isLowBalance === true }),
  });

  const canboso = useSupplierWalletCard<CanbosoWalletSnapshot>({
    fetchSnapshot: async (signal) => (await dataProvider.getCanbosoBalance({ signal })).snapshot,
    refreshSnapshot: async () => (await dataProvider.refreshCanboso('balance')).snapshot,
    handleAuthError,
    getRefreshAvailableAt: (snapshot) => snapshot.refresh_available_at,
  });

  const vuavia = useSupplierWalletCard<VuaviaReadSnapshot>({
    fetchSnapshot: async (signal) => (await dataProvider.getVuaviaBalance({ signal })).snapshot,
    refreshSnapshot: async () => (await dataProvider.refreshVuavia('balance')).snapshot,
    handleAuthError,
    reconcileErrorCodes: VUAVIA_RECONCILE_CODES,
  });

  const nghienai = useSupplierWalletCard<CatalogReadSnapshot>({
    fetchSnapshot: async (signal) => (await dataProvider.getNghienaiBalance({ signal })).snapshot,
    refreshSnapshot: async () => (await dataProvider.refreshNghienai('balance')).snapshot,
    handleAuthError,
    reconcileErrorCodes: NGHIENAI_RECONCILE_CODES,
  });

  const lehai = useSupplierWalletCard<CatalogReadSnapshot>({
    fetchSnapshot: async (signal) => (await dataProvider.getLehaiBalance({ signal })).snapshot,
    refreshSnapshot: async () => (await dataProvider.refreshLehai('balance')).snapshot,
    handleAuthError,
    reconcileErrorCodes: LEHAI_RECONCILE_CODES,
  });

  // Periodic Snapshot Polling (Snapshot GET only, never POST)
  useEffect(() => {
    if (status !== 'authenticated') return;
    const controller = new AbortController();
    const readers = [sumi.read, canboso.read, vuavia.read, nghienai.read, lehai.read];

    for (const read of readers) {
      void read(controller.signal);
    }

    const timer = window.setInterval(() => {
      for (const read of readers) {
        void read(controller.signal, true);
      }
    }, WALLET_SNAPSHOT_POLL_MS);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [sumi.read, canboso.read, vuavia.read, nghienai.read, lehai.read, status]);

  const {
    sumi: sumiViewModel,
    canboso: canbosoViewModel,
    vuavia: vuaviaViewModel,
    nghienai: nghienaiViewModel,
    lehai: lehaiViewModel,
    thresholdVnd,
  } = supplierWalletsVnd({
    sumi: sumi.snapshot,
    canboso: canboso.snapshot,
    vuavia: vuavia.snapshot,
    nghienai: nghienai.snapshot,
    lehai: lehai.snapshot,
    errors: {
      sumi: sumi.error,
      canboso: canboso.error,
      vuavia: vuavia.error,
      nghienai: nghienai.error,
      lehai: lehai.error,
    },
  });

  const walletCards = [
    { key: 'sumi', card: sumi, viewModel: sumiViewModel },
    { key: 'canboso', card: canboso, viewModel: canbosoViewModel },
    { key: 'vuavia', card: vuavia, viewModel: vuaviaViewModel },
    { key: 'nghienai', card: nghienai, viewModel: nghienaiViewModel },
    { key: 'lehai', card: lehai, viewModel: lehaiViewModel },
  ] as const;

  for (const { card, viewModel } of walletCards) {
    if (card.cooldownUntil) {
      viewModel.refreshAvailableAt = card.cooldownUntil;
    }
  }

  return (
    <AdminShell title="Ví nhà cung cấp" isLoading={walletCards.every(({ card }) => card.isLoading)}>
      <div className="space-y-6">
        <div>
          <PageHeader title="Ví nhà cung cấp" subtitle="Theo dõi số dư và trạng thái đồng bộ" />
          <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
            Số dư khuyến nghị tối thiểu:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              {thresholdVnd === null
                ? sumi.isLoading
                  ? 'Đang tải...'
                  : 'Chưa tải được'
                : thresholdVnd === 0
                  ? 'Đã tắt cảnh báo'
                  : formatCurrencyVnd(thresholdVnd)}
            </span>
          </p>
        </div>

        {/* OVERVIEW GRID */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 lg:gap-6 items-stretch">
          {walletCards.map(({ key, card, viewModel }) =>
            card.isLoading ? (
              <SupplierWalletCardSkeleton key={key} />
            ) : (
              <SupplierWalletCard
                key={key}
                viewModel={viewModel}
                isRefreshing={card.isRefreshing}
                onRefresh={card.refresh}
              />
            ),
          )}
        </div>
      </div>
    </AdminShell>
  );
}
