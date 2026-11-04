'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  Clock,
  Info,
  ExternalLink,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { WalletBalanceCard } from '@/components/WalletBalanceCard';
import { WalletLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { AdminWalletInfo, BalanceFreshness } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';

export default function WalletPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<AdminWalletInfo | null>(null);

  const fetchWallet = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const dto = await dataProvider.getSupplierWallet({ signal });
        const rawFreshness = String(dto.freshness || '').toLowerCase();
        const balanceFreshness: BalanceFreshness =
          rawFreshness === 'fresh'
            ? 'fresh'
            : rawFreshness === 'stale'
            ? 'stale'
            : rawFreshness === 'error' || rawFreshness === 'failed'
            ? 'error'
            : 'unknown';

        setWallet({
          supplierBalanceVnd: dto.supplierBalanceVnd,
          supplierBalanceCheckedAt: dto.supplierBalanceCheckedAt,
          lowBalanceThresholdVnd: dto.lowBalanceThresholdVnd ?? 0,
          isLowBalance: dto.isLowBalance ?? false,
          balanceFreshness,
          lastKnownGoodBalanceVnd: dto.supplierBalanceVnd,
          errorNote: dto.lastErrorCode,
          recentTransactions: [],
        });
        setIsLoading(false);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        const message = err instanceof Error ? err.message : 'Không thể kết nối ví đối tác SumiStore. Thử lại.';
        setError(message);
        setIsLoading(false);
      }
    },
    [dataProvider, handleAuthError]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchWallet(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchWallet]);

  return (
    <AdminShell
      title="Ví Nhà Cung Cấp"
      subtitle="Số dư tài khoản ví đối tác SumiStore"
      isLowBalance={wallet?.isLowBalance ?? false}
      isLoading={isLoading}
    >
      <div className="space-y-6">
        {/* Controls: Header & Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Số dư Tài khoản Đối tác SumiStore
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Dữ liệu truy xuất từ cổng API đối tác SumiStore
            </p>
          </div>

          <button
            type="button"
            onClick={() => fetchWallet()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Kiểm tra lại số dư</span>
          </button>
        </div>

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
              onRefresh={() => fetchWallet()}
              isRefreshing={isLoading}
            />

            {/* Transactions Notice */}
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500" />
                  <h4 className="text-sm font-semibold text-slate-800">
                    Lịch sử Biến động Số dư Ví
                  </h4>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  Cổng đối tác SumiStore
                </span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-700">
                  <Info className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>Chưa có lịch sử giao dịch từ API đối tác</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Cổng API đối tác SumiStore chỉ cung cấp số dư tức thời và không hỗ trợ endpoint trích xuất lịch sử nạp/trừ tiền chi tiết.
                  Để xem nhật ký sao kê nạp tiền đầy đủ, quản trị viên vui lòng đăng nhập trực tiếp tại trang đối tác SumiStore.
                </p>
                <div className="pt-2">
                  <a
                    href="https://sumistore.me"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-brand-600 hover:text-brand-700 transition-colors shadow-2xs"
                  >
                    <span>Mở cổng nạp tiền SumiStore.me</span>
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
