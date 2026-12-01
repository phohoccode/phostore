'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import {
  SupplierWalletCard,
  SupplierWalletCardSkeleton,
} from '@/components/wallet/SupplierWalletCard';
import { supplierWalletsVnd } from '@/lib/supplier-wallet-vnd';
import { formatCurrencyVnd } from '@/lib/formatters';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminApiError } from '@/lib/admin-errors';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { createWalletReadGate } from '@/lib/wallet-read';
import type {
  CatalogReadSnapshot,
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';

const WALLET_SNAPSHOT_POLL_MS = 60_000;

export default function WalletPage() {
  const { handleAuthError, status } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { updateBadges } = useAdminBadges();

  // SumiStore Independent State
  const [sumiDto, setSumiDto] = useState<CatalogWalletDto | null>(null);
  const [isSumiLoading, setIsSumiLoading] = useState(true);
  const [isSumiRefreshing, setIsSumiRefreshing] = useState(false);
  const [sumiError, setSumiError] = useState<string | null>(null);
  const [sumiCooldown, setSumiCooldown] = useState<string | null>(null);
  const sumiRefreshPending = useRef(false);
  const sumiGate = useRef(createWalletReadGate()).current;

  // CanBoSo Independent State
  const [canbosoSnapshot, setCanbosoSnapshot] = useState<CanbosoWalletSnapshot | null>(null);
  const [isCanbosoLoading, setIsCanbosoLoading] = useState(true);
  const [isCanbosoRefreshing, setIsCanbosoRefreshing] = useState(false);
  const [canbosoError, setCanbosoError] = useState<string | null>(null);
  const [canbosoCooldown, setCanbosoCooldown] = useState<string | null>(null);
  const canbosoRefreshPending = useRef(false);
  const canbosoGate = useRef(createWalletReadGate()).current;

  // Vuavia Independent State
  const [vuaviaSnapshot, setVuaviaSnapshot] = useState<VuaviaReadSnapshot | null>(null);
  const [isVuaviaLoading, setIsVuaviaLoading] = useState(true);
  const [isVuaviaRefreshing, setIsVuaviaRefreshing] = useState(false);
  const [vuaviaError, setVuaviaError] = useState<string | null>(null);
  const [vuaviaCooldown, setVuaviaCooldown] = useState<string | null>(null);
  const vuaviaRefreshPending = useRef(false);
  const vuaviaGate = useRef(createWalletReadGate()).current;

  // NghienAI Independent State
  const [nghienaiSnapshot, setNghienaiSnapshot] = useState<CatalogReadSnapshot | null>(null);
  const [isNghienaiLoading, setIsNghienaiLoading] = useState(true);
  const [isNghienaiRefreshing, setIsNghienaiRefreshing] = useState(false);
  const [nghienaiError, setNghienaiError] = useState<string | null>(null);
  const [nghienaiCooldown, setNghienaiCooldown] = useState<string | null>(null);
  const nghienaiRefreshPending = useRef(false);
  const nghienaiGate = useRef(createWalletReadGate()).current;

  // Read SumiStore snapshot
  const readSumiStore = useCallback(
    async (signal?: AbortSignal, background = false) => {
      const sequence = sumiGate.start(background);
      if (sequence === null) return;
      if (!background) {
        setIsSumiLoading(true);
        setSumiError(null);
      }
      try {
        const dto = await dataProvider.getSupplierWallet({ signal });
        if (signal?.aborted || !sumiGate.isCurrent(sequence)) return;
        setSumiDto(dto);
        if (dto.refreshAvailableAt) {
          setSumiCooldown(dto.refreshAvailableAt);
        }
        updateBadges({ isLowBalance: dto.isLowBalance === true });
        setSumiError(null);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (!sumiGate.isCurrent(sequence)) return;
        if (handleAuthError(err)) return;
        if (!background) {
          setSumiError(friendlyError(err));
        }
      } finally {
        sumiGate.finish(sequence);
        if (!background) setIsSumiLoading(false);
      }
    },
    [dataProvider, handleAuthError, sumiGate, updateBadges],
  );

  // Manual Refresh SumiStore
  const refreshSumiStore = async () => {
    if (sumiRefreshPending.current) return;
    sumiRefreshPending.current = true;
    setIsSumiRefreshing(true);
    const foregroundSeq = sumiGate.start(false);
    try {
      const dto = await dataProvider.refreshSupplierWallet();
      setSumiDto(dto);
      if (dto.refreshAvailableAt) {
        setSumiCooldown(dto.refreshAvailableAt);
      }
      updateBadges({ isLowBalance: dto.isLowBalance === true });
      setSumiError(null);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      const message = friendlyError(err);
      if (err instanceof AdminApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setSumiCooldown(new Date(Date.now() + err.retryAfterSeconds * 1000).toISOString());
      }
      setSumiError(message);
    } finally {
      if (foregroundSeq !== null) sumiGate.finish(foregroundSeq);
      sumiRefreshPending.current = false;
      setIsSumiRefreshing(false);
    }
  };

  // Read CanBoSo snapshot
  const readCanboso = useCallback(
    async (signal?: AbortSignal, background = false) => {
      const sequence = canbosoGate.start(background);
      if (sequence === null) return;
      if (!background) {
        setIsCanbosoLoading(true);
        setCanbosoError(null);
      }
      try {
        const res = await dataProvider.getCanbosoBalance({ signal });
        if (signal?.aborted || !canbosoGate.isCurrent(sequence)) return;
        const snapshot = res.snapshot;
        setCanbosoSnapshot(snapshot);
        if (snapshot.refresh_available_at) {
          setCanbosoCooldown(snapshot.refresh_available_at);
        }
        setCanbosoError(null);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (!canbosoGate.isCurrent(sequence)) return;
        if (handleAuthError(err)) return;
        if (!background) {
          setCanbosoError(friendlyError(err));
        }
      } finally {
        canbosoGate.finish(sequence);
        if (!background) setIsCanbosoLoading(false);
      }
    },
    [canbosoGate, dataProvider, handleAuthError],
  );

  // Manual Refresh CanBoSo
  const refreshCanboso = async () => {
    if (canbosoRefreshPending.current) return;
    canbosoRefreshPending.current = true;
    setIsCanbosoRefreshing(true);
    const foregroundSeq = canbosoGate.start(false);
    try {
      const res = await dataProvider.refreshCanboso('balance');
      const snapshot = res.snapshot;
      setCanbosoSnapshot(snapshot);
      if (snapshot.refresh_available_at) {
        setCanbosoCooldown(snapshot.refresh_available_at);
      }
      setCanbosoError(null);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      const message = friendlyError(err);
      if (err instanceof AdminApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setCanbosoCooldown(new Date(Date.now() + err.retryAfterSeconds * 1000).toISOString());
      }
      setCanbosoError(message);
    } finally {
      if (foregroundSeq !== null) canbosoGate.finish(foregroundSeq);
      canbosoRefreshPending.current = false;
      setIsCanbosoRefreshing(false);
    }
  };

  // Read Vuavia snapshot
  const readVuavia = useCallback(
    async (signal?: AbortSignal, background = false) => {
      const sequence = vuaviaGate.start(background);
      if (sequence === null) return;
      if (!background) {
        setIsVuaviaLoading(true);
        setVuaviaError(null);
      }
      try {
        const res = await dataProvider.getVuaviaBalance({ signal });
        if (signal?.aborted || !vuaviaGate.isCurrent(sequence)) return;
        const snapshot = res.snapshot;
        setVuaviaSnapshot(snapshot);
        setVuaviaError(null);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (!vuaviaGate.isCurrent(sequence)) return;
        if (handleAuthError(err)) return;
        if (!background) {
          setVuaviaError(friendlyError(err));
        }
      } finally {
        vuaviaGate.finish(sequence);
        if (!background) setIsVuaviaLoading(false);
      }
    },
    [dataProvider, handleAuthError, vuaviaGate],
  );

  // Manual Refresh Vuavia
  const refreshVuavia = async () => {
    if (vuaviaRefreshPending.current) return;
    vuaviaRefreshPending.current = true;
    setIsVuaviaRefreshing(true);
    const foregroundSeq = vuaviaGate.start(false);
    try {
      const res = await dataProvider.refreshVuavia('balance');
      const snapshot = res.snapshot;
      setVuaviaSnapshot(snapshot);
      setVuaviaError(null);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      const message = friendlyError(err);
      if (err instanceof AdminApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setVuaviaCooldown(new Date(Date.now() + err.retryAfterSeconds * 1000).toISOString());
      }
      if (
        err instanceof AdminApiError &&
        (err.code === 'VUAVIA_REFRESH_COOLDOWN' || err.code === 'VUAVIA_REFRESH_IN_PROGRESS')
      ) {
        // Another reader may just have refreshed the wallet. A refresh conflict
        // does not invalidate a successful snapshot or its balance.
        try {
          const res = await dataProvider.getVuaviaBalance();
          setVuaviaSnapshot(res.snapshot);
          setVuaviaError(null);
          return;
        } catch (readError) {
          if (handleAuthError(readError)) return;
          setVuaviaError(friendlyError(readError));
          return;
        }
      }
      setVuaviaError(message);
    } finally {
      if (foregroundSeq !== null) vuaviaGate.finish(foregroundSeq);
      vuaviaRefreshPending.current = false;
      setIsVuaviaRefreshing(false);
    }
  };

  // Read NghienAI snapshot
  const readNghienai = useCallback(
    async (signal?: AbortSignal, background = false) => {
      const sequence = nghienaiGate.start(background);
      if (sequence === null) return;
      if (!background) {
        setIsNghienaiLoading(true);
        setNghienaiError(null);
      }
      try {
        const res = await dataProvider.getNghienaiBalance({ signal });
        if (signal?.aborted || !nghienaiGate.isCurrent(sequence)) return;
        setNghienaiSnapshot(res.snapshot);
        setNghienaiError(null);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (!nghienaiGate.isCurrent(sequence)) return;
        if (handleAuthError(err)) return;
        if (!background) {
          setNghienaiError(friendlyError(err));
        }
      } finally {
        nghienaiGate.finish(sequence);
        if (!background) setIsNghienaiLoading(false);
      }
    },
    [dataProvider, handleAuthError, nghienaiGate],
  );

  // Manual Refresh NghienAI
  const refreshNghienai = async () => {
    if (nghienaiRefreshPending.current) return;
    nghienaiRefreshPending.current = true;
    setIsNghienaiRefreshing(true);
    const foregroundSeq = nghienaiGate.start(false);
    try {
      const res = await dataProvider.refreshNghienai('balance');
      setNghienaiSnapshot(res.snapshot);
      setNghienaiError(null);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      const message = friendlyError(err);
      if (err instanceof AdminApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        setNghienaiCooldown(new Date(Date.now() + err.retryAfterSeconds * 1000).toISOString());
      }
      if (
        err instanceof AdminApiError &&
        (err.code === 'NGHIENAI_REFRESH_COOLDOWN' || err.code === 'NGHIENAI_REFRESH_IN_PROGRESS')
      ) {
        try {
          const res = await dataProvider.getNghienaiBalance();
          setNghienaiSnapshot(res.snapshot);
          setNghienaiError(null);
          return;
        } catch (readError) {
          if (handleAuthError(readError)) return;
          setNghienaiError(friendlyError(readError));
          return;
        }
      }
      setNghienaiError(message);
    } finally {
      if (foregroundSeq !== null) nghienaiGate.finish(foregroundSeq);
      nghienaiRefreshPending.current = false;
      setIsNghienaiRefreshing(false);
    }
  };

  // Periodic Snapshot Polling (Snapshot GET only, never POST)
  useEffect(() => {
    if (status !== 'authenticated') return;
    const controller = new AbortController();

    void readSumiStore(controller.signal);
    void readCanboso(controller.signal);
    void readVuavia(controller.signal);
    void readNghienai(controller.signal);

    const timer = window.setInterval(() => {
      void readSumiStore(controller.signal, true);
      void readCanboso(controller.signal, true);
      void readVuavia(controller.signal, true);
      void readNghienai(controller.signal, true);
    }, WALLET_SNAPSHOT_POLL_MS);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [readSumiStore, readCanboso, readVuavia, readNghienai, status]);

  // Construct ViewModels
  const {
    sumi: sumiViewModel,
    canboso: canbosoViewModel,
    vuavia: vuaviaViewModel,
    nghienai: nghienaiViewModel,
    thresholdVnd,
  } = supplierWalletsVnd({
    sumi: sumiDto,
    canboso: canbosoSnapshot,
    vuavia: vuaviaSnapshot,
    nghienai: nghienaiSnapshot,
    errors: {
      sumi: sumiError,
      canboso: canbosoError,
      vuavia: vuaviaError,
      nghienai: nghienaiError,
    },
  });
  if (sumiCooldown) {
    sumiViewModel.refreshAvailableAt = sumiCooldown;
  }

  if (canbosoCooldown) {
    canbosoViewModel.refreshAvailableAt = canbosoCooldown;
  }

  if (vuaviaCooldown) {
    vuaviaViewModel.refreshAvailableAt = vuaviaCooldown;
  }

  if (nghienaiCooldown) {
    nghienaiViewModel.refreshAvailableAt = nghienaiCooldown;
  }

  return (
    <AdminShell
      title="Ví nhà cung cấp"
      isLoading={isSumiLoading && isCanbosoLoading && isVuaviaLoading && isNghienaiLoading}
    >
      <div className="space-y-6">
        <div>
          <PageHeader title="Ví nhà cung cấp" subtitle="Theo dõi số dư và trạng thái đồng bộ" />
          <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
            Số dư khuyến nghị tối thiểu:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              {thresholdVnd === null
                ? isSumiLoading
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
          {/* 1. SumiStore Wallet Card */}
          {isSumiLoading ? (
            <SupplierWalletCardSkeleton />
          ) : (
            <SupplierWalletCard
              viewModel={sumiViewModel}
              isRefreshing={isSumiRefreshing}
              onRefresh={refreshSumiStore}
            />
          )}

          {/* 2. CanBoSo Wallet Card */}
          {isCanbosoLoading ? (
            <SupplierWalletCardSkeleton />
          ) : (
            <SupplierWalletCard
              viewModel={canbosoViewModel}
              isRefreshing={isCanbosoRefreshing}
              onRefresh={refreshCanboso}
            />
          )}

          {/* 3. Vuavia Wallet Card */}
          {isVuaviaLoading ? (
            <SupplierWalletCardSkeleton />
          ) : (
            <SupplierWalletCard
              viewModel={vuaviaViewModel}
              isRefreshing={isVuaviaRefreshing}
              onRefresh={refreshVuavia}
            />
          )}

          {/* 4. NghienAI Wallet Card */}
          {isNghienaiLoading ? (
            <SupplierWalletCardSkeleton />
          ) : (
            <SupplierWalletCard
              viewModel={nghienaiViewModel}
              isRefreshing={isNghienaiRefreshing}
              onRefresh={refreshNghienai}
            />
          )}
        </div>
      </div>
    </AdminShell>
  );
}
