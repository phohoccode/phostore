'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { RotateCcw, Clock, ExternalLink } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { WalletBalanceCard } from '@/components/WalletBalanceCard';
import { WalletLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminWalletInfo } from '@/types/dashboard-view';
import { supplierWalletView } from '@/lib/supplier-wallet';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { createWalletReadGate } from '@/lib/wallet-read';

const WALLET_SNAPSHOT_POLL_MS = 60_000;

export default function WalletPage() {
  const { handleAuthError, status } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { updateBadges } = useAdminBadges();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<AdminWalletInfo | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshPending = useRef(false);
  const walletReadGate = useRef(createWalletReadGate()).current;

  const readWallet = useCallback(
    async (signal?: AbortSignal, background = false) => {
      // A snapshot poll must never overlap the initial/retry read. Apart from
      // wasting a request, an older response could overwrite a newer wallet
      // snapshot when the backend is slow.
      const sequence = walletReadGate.start(background);
      if (sequence === null) return;
      if (!background) {
        setIsLoading(true);
        setError(null);
      }
      try {
        const dto = await dataProvider.getSupplierWallet({ signal });
        if (signal?.aborted || !walletReadGate.isCurrent(sequence)) return;
        setWallet(supplierWalletView(dto));
        updateBadges({ isLowBalance: dto.isLowBalance === true });
        setError(null);
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (!walletReadGate.isCurrent(sequence)) return;
        if (handleAuthError(err)) return;
        if (!background) {
          setError(friendlyError(err));
          setIsLoading(false);
        }
        // Keep the current card visible when a background snapshot read fails.
      } finally {
        walletReadGate.finish(sequence);
      }
    },
    [dataProvider, handleAuthError, updateBadges, walletReadGate],
  );

  const refreshWallet = async () => {
    if (refreshPending.current) return;
    refreshPending.current = true;
    setIsRefreshing(true);
    try {
      const dto = await dataProvider.refreshSupplierWallet();
      setWallet(supplierWalletView(dto));
      updateBadges({ isLowBalance: dto.isLowBalance === true });
      setError(null);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      const message = friendlyError(err);
      // One snapshot read reflects the recorded failure; never retry the upstream POST.
      let snapshot: AdminWalletInfo | null = null;
      try {
        const snapshotDto = await dataProvider.getSupplierWallet();
        snapshot = supplierWalletView(snapshotDto);
        updateBadges({ isLowBalance: snapshotDto.isLowBalance === true });
      } catch (readError: unknown) {
        if (handleAuthError(readError)) return;
      }
      setWallet((previous) => {
        const current = snapshot ?? previous;
        return current ? { ...current, errorNote: message } : current;
      });
    } finally {
      refreshPending.current = false;
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (status !== 'authenticated') return;
    const controller = new AbortController();
    readWallet(controller.signal);
    const timer = window.setInterval(
      () => void readWallet(controller.signal, true),
      WALLET_SNAPSHOT_POLL_MS,
    );
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [readWallet, status]);

  return (
    <AdminShell title="Ví đối tác" isLoading={isLoading}>
      <div className="space-y-5">
        <PageHeader
          title="Ví Đối Tác SumiStore"
          subtitle="Số dư tài khoản nạp trước dùng để tự động mua hàng"
          actions={
            <button
              type="button"
              onClick={refreshWallet}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-xs disabled:opacity-50"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin text-brand-600' : ''}`}
              />
              <span>{isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra lại số dư'}</span>
            </button>
          }
        />

        {/* Loading / Error States */}
        {isLoading && <WalletLoadingSkeleton />}

        {!isLoading && error && (
          <ErrorState
            title="Không thể kết nối Ví đối tác SumiStore"
            description={error}
            onRetry={() => readWallet()}
          />
        )}

        {/* Real Wallet Balance Card */}
        {!isLoading && !error && wallet && (
          <div className="space-y-5">
            <WalletBalanceCard wallet={wallet} />

            {/* Partner Statement & History Card */}
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500" />
                  <h4 className="text-sm font-semibold text-slate-900">Lịch sử số dư & Sao kê giao dịch</h4>
                </div>
                <span className="text-[11px] font-medium text-slate-400 font-mono">sumistore.me</span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div className="space-y-1 text-slate-600 max-w-xl">
                  <p className="font-medium text-slate-700">
                    Chi tiết nạp tiền, hoàn tiền và đối soát giao dịch gốc được quản lý trên cổng đối tác.
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    API kết nối hiện đồng bộ số dư tức thời sau mỗi lần mua sỉ tự động. Để xem danh sách sao kê ngân hàng đầy đủ, vui lòng truy cập cổng SumiStore.
                  </p>
                </div>
                <a
                  href="https://sumistore.me"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors shadow-xs shrink-0"
                >
                  <span>Mở cổng SumiStore</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-300" />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
