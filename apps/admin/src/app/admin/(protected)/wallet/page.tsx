'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { RotateCcw, Clock, ExternalLink, Coins, AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { WalletBalanceCard } from '@/components/WalletBalanceCard';
import { WalletLoadingSkeleton } from '@/components/LoadingSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { StatusBadge, ActionBadge, SupplierBadge } from '@/components/StatusBadge';
import { friendlyError } from '@/lib/admin-feedback';
import { AdminWalletInfo } from '@/types/dashboard-view';
import { supplierWalletView } from '@/lib/supplier-wallet';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';
import { createWalletReadGate } from '@/lib/wallet-read';
import { formatDateTimeVi } from '@/lib/formatters';

const WALLET_SNAPSHOT_POLL_MS = 60_000;

interface CanbosoWalletData {
  money?: { amount: string; currency: string };
  balanceVnd?: string | null;
  balanceUsd?: string | null;
  usdtBalance?: string | null;
  usdRate?: string | null;
  updatedAt?: string | null;
}

interface CanbosoSnapshot {
  supplier_id: 'canboso';
  fetched_at: string | null;
  is_stale: boolean;
  error_code: string | null;
  data: CanbosoWalletData | null;
}

export default function WalletPage() {
  const { handleAuthError, status } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const { updateBadges } = useAdminBadges();

  // SumiStore Wallet State
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<AdminWalletInfo | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshPending = useRef(false);
  const walletReadGate = useRef(createWalletReadGate()).current;

  // CanBoSo Wallet State
  const [canbosoSnapshot, setCanbosoSnapshot] = useState<CanbosoSnapshot | null>(null);
  const [isCanbosoLoading, setIsCanbosoLoading] = useState(true);
  const [canbosoError, setCanbosoError] = useState<string | null>(null);
  const [isCanbosoRefreshing, setIsCanbosoRefreshing] = useState(false);
  const canbosoRefreshPending = useRef(false);

  const readWallet = useCallback(
    async (signal?: AbortSignal, background = false) => {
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

  const readCanbosoWallet = useCallback(
    async (signal?: AbortSignal, background = false) => {
      if (!background) {
        setIsCanbosoLoading(true);
        setCanbosoError(null);
      }
      try {
        const res = await dataProvider.getCanbosoBalance({ signal });
        if (signal?.aborted) return;
        const snapshot: CanbosoSnapshot = res?.data || res;
        setCanbosoSnapshot(snapshot);
        setCanbosoError(null);
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        if (handleAuthError(err)) return;
        if (!background) {
          setCanbosoError(friendlyError(err));
        }
      } finally {
        if (!background) setIsCanbosoLoading(false);
      }
    },
    [dataProvider, handleAuthError],
  );

  const refreshCanbosoWallet = async () => {
    if (canbosoRefreshPending.current) return;
    canbosoRefreshPending.current = true;
    setIsCanbosoRefreshing(true);
    try {
      const res = await dataProvider.refreshCanboso('balance');
      const snapshot: CanbosoSnapshot = res?.data || res;
      setCanbosoSnapshot(snapshot);
      setCanbosoError(null);
    } catch (err: unknown) {
      if (handleAuthError(err)) return;
      setCanbosoError(friendlyError(err));
    } finally {
      canbosoRefreshPending.current = false;
      setIsCanbosoRefreshing(false);
    }
  };

  useEffect(() => {
    if (status !== 'authenticated') return;
    const controller = new AbortController();
    readWallet(controller.signal);
    readCanbosoWallet(controller.signal);

    const timer = window.setInterval(() => {
      void readWallet(controller.signal, true);
      void readCanbosoWallet(controller.signal, true);
    }, WALLET_SNAPSHOT_POLL_MS);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [readWallet, readCanbosoWallet, status]);

  const mapCanbosoError = (code: string | null) => {
    if (!code) return null;
    switch (code) {
      case 'CANBOSO_NOT_CONFIGURED':
        return 'Chưa cấu hình API Key đối tác CanBoSo trên hệ thống.';
      case 'CANBOSO_RATE_LIMITED':
        return 'Tần suất yêu cầu tới CanBoSo vượt giới hạn (429). Hệ thống tự động chờ cooldown.';
      case 'CANBOSO_AUTH_FAILED':
        return 'Xác thực API Key CanBoSo thất bại. Vui lòng kiểm tra lại cấu hình bảo mật.';
      case 'CANBOSO_SNAPSHOT_NOT_AVAILABLE':
        return 'Chưa có dữ liệu snapshot từ CanBoSo. Nhấn kiểm tra để đồng bộ lần đầu.';
      default:
        return `Trạng thái: ${code}`;
    }
  };

  return (
    <AdminShell title="Ví đối tác" isLoading={isLoading && isCanbosoLoading}>
      <div className="space-y-6">
        <PageHeader
          title="Ví Nhà Cung Cấp"
          subtitle="Quản lý số dư tài khoản nạp trước tại các đối tác cung ứng (SumiStore & CanBoSo)"
        />

        {/* SECTION 1: SUMISTORE WALLET */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SupplierBadge supplierId="sumistore" />
              <h3 className="text-sm font-bold text-slate-800">Cổng cung ứng SumiStore</h3>
            </div>
            <button
              type="button"
              onClick={refreshWallet}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 text-slate-500 ${isRefreshing ? 'animate-spin text-brand-600' : ''}`} />
              <span>{isRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra số dư SumiStore'}</span>
            </button>
          </div>

          {isLoading && <WalletLoadingSkeleton />}

          {!isLoading && error && (
            <ErrorState
              title="Không thể kết nối Ví đối tác SumiStore"
              description={error}
              onRetry={() => readWallet()}
            />
          )}

          {!isLoading && !error && wallet && (
            <div className="space-y-4">
              <WalletBalanceCard wallet={wallet} />

              <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div className="space-y-1 text-slate-600 max-w-xl">
                  <p className="font-semibold text-slate-700">Sao kê & lịch sử giao dịch gốc SumiStore</p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    API kết nối đồng bộ số dư VND tức thời sau mỗi giao dịch mua sỉ tự động. Để xem chi tiết nạp/rút ngân hàng, vui lòng truy cập cổng đối tác.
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
          )}
        </div>

        {/* SECTION 2: CANBOSO WALLET */}
        <div className="space-y-3 pt-4 border-t border-slate-200/80">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SupplierBadge supplierId="canboso" />
              <h3 className="text-sm font-bold text-slate-800">Cổng cung ứng CanBoSo (Buyer API 2.2.0)</h3>
            </div>
            <button
              type="button"
              onClick={refreshCanbosoWallet}
              disabled={isCanbosoRefreshing}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 text-slate-500 ${isCanbosoRefreshing ? 'animate-spin text-purple-600' : ''}`} />
              <span>{isCanbosoRefreshing ? 'Đang kiểm tra...' : 'Kiểm tra số dư CanBoSo'}</span>
            </button>
          </div>

          {isCanbosoLoading ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-6 animate-pulse space-y-3">
              <div className="h-4 w-40 bg-slate-200 rounded" />
              <div className="h-8 w-60 bg-slate-200 rounded-xl" />
              <div className="h-4 w-full bg-slate-100 rounded" />
            </div>
          ) : canbosoError ? (
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-3">
              <div className="flex items-center gap-2 text-amber-700 font-semibold text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Chưa thể tải số dư ví CanBoSo</span>
              </div>
              <p className="text-xs text-slate-600">{canbosoError}</p>
              <button
                type="button"
                onClick={() => readCanbosoWallet()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
              {/* CanBoSo Error Code Banner if exists */}
              {canbosoSnapshot?.error_code && (
                <div className="rounded-xl bg-amber-50 border border-amber-200/90 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">{mapCanbosoError(canbosoSnapshot.error_code)}</span>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Dữ liệu số dư hiển thị bên dưới là bản ghi snapshot gần nhất được lưu trong cơ sở dữ liệu.
                    </p>
                  </div>
                </div>
              )}

              {/* Main Balance Display */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Số dư ví chính</span>
                    {canbosoSnapshot?.is_stale ? (
                      <ActionBadge tone="warning" title="Dữ liệu snapshot chưa được làm mới gần đây">
                        Dữ liệu cũ
                      </ActionBadge>
                    ) : (
                      <StatusBadge tone="success" dot title="Dữ liệu đồng bộ trực tiếp">
                        Hoạt động
                      </StatusBadge>
                    )}
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums">
                    {canbosoSnapshot?.data?.money
                      ? `${canbosoSnapshot.data.money.amount} ${canbosoSnapshot.data.money.currency}`
                      : '—'}
                  </div>
                  <p className="text-xs text-slate-400">
                    Cập nhật lần cuối:{' '}
                    <span className="text-slate-600 font-medium">
                      {canbosoSnapshot?.fetched_at ? formatDateTimeVi(canbosoSnapshot.fetched_at) : 'Chưa có bản ghi'}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <a
                    href="https://canboso.com/api/swagger/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition"
                  >
                    <span>Tài liệu CanBoSo API</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </a>
                </div>
              </div>

              {/* Multi-Currency Breakdown (Never mixed into a single fake amount) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[11px] text-slate-400 block font-medium">Số dư VND</span>
                  <span className="font-bold text-slate-800 tabular-nums text-sm mt-0.5 block">
                    {canbosoSnapshot?.data?.balanceVnd ? `${Number(canbosoSnapshot.data.balanceVnd).toLocaleString('vi-VN')} ₫` : '—'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[11px] text-slate-400 block font-medium">Số dư USD</span>
                  <span className="font-bold text-slate-800 tabular-nums text-sm mt-0.5 block">
                    {canbosoSnapshot?.data?.balanceUsd ? `$${canbosoSnapshot.data.balanceUsd}` : '—'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[11px] text-slate-400 block font-medium">Số dư USDT</span>
                  <span className="font-bold text-slate-800 tabular-nums text-sm mt-0.5 block">
                    {canbosoSnapshot?.data?.usdtBalance ? `${canbosoSnapshot.data.usdtBalance} USDT` : '—'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[11px] text-slate-400 block font-medium">Tỷ giá USD tham chiếu</span>
                  <span className="font-bold text-slate-800 tabular-nums text-sm mt-0.5 block">
                    {canbosoSnapshot?.data?.usdRate ? `${Number(canbosoSnapshot.data.usdRate).toLocaleString('vi-VN')} ₫` : '—'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
