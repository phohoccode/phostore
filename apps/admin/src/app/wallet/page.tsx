'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Clock, Info, ExternalLink } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { WalletBalanceCard } from '@/components/WalletBalanceCard';
import { WalletLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminWalletInfo } from '@/types/dashboard-view';
import { supplierWalletView } from '@/lib/supplier-wallet';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';

export default function WalletPage() {
  const { handleAuthError, status } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<AdminWalletInfo | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshPending = useRef(false);

  const fetchWallet = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const dto = await dataProvider.getSupplierWallet({ signal });
        if (signal?.aborted) return;
        setWallet(supplierWalletView(dto));
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = friendlyError(err);
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, handleAuthError],
  );

  const refreshWallet = async () => {
    if (refreshPending.current) return;
    refreshPending.current = true;
    setIsRefreshing(true);
    try {
      setWallet(supplierWalletView(await dataProvider.refreshSupplierWallet()));
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      const message = friendlyError(err);
      // One snapshot read reflects the recorded failure; never retry the upstream POST.
      let snapshot: AdminWalletInfo | null = null;
      try {
        snapshot = supplierWalletView(await dataProvider.getSupplierWallet());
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
    fetchWallet(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchWallet, status]);

  return (
    <AdminShell
      title="Ví đối tác"
      isLowBalance={wallet?.isLowBalance ?? false}
      isLoading={isLoading}
    >
      <div className="space-y-5">
        <PageHeader
          title="Ví Đối Tác SumiStore"
          subtitle="Số dư tài khoản nạp trước dùng để tự động mua hàng"
          actions={
            <button
              type="button"
              onClick={refreshWallet}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
            >
              <Clock
                className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin' : ''}`}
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
            onRetry={() => fetchWallet()}
          />
        )}

        {/* Real Wallet Balance Card */}
        {!isLoading && !error && wallet && (
          <div className="space-y-6">
            <WalletBalanceCard
              wallet={wallet}
              onRefresh={refreshWallet}
              isRefreshing={isRefreshing}
            />

            {/* Transactions Notice */}
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500" />
                  <h4 className="text-sm font-semibold text-slate-800">Lịch sử số dư</h4>
                </div>
                <span className="text-[11px] font-medium text-slate-400">SumiStore</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-700">
                  <Info className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>Chưa có lịch sử giao dịch.</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  API đối tác hiện chỉ cung cấp số dư tức thời. Xem sao kê tại cổng SumiStore.
                </p>
                <div className="pt-2">
                  <a
                    href="https://sumistore.me"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-brand-600 hover:text-brand-700 transition-colors shadow-2xs"
                  >
                    <span>Mở SumiStore</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
