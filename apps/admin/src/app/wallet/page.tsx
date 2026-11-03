'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Sparkles,
  Info,
  Clock,
  ShieldAlert,
  ExternalLink,
  Truck,
  AlertTriangle,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { WalletBalanceCard } from '@/components/WalletBalanceCard';
import { LoadingSkeletonCard, LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { INITIAL_WALLET } from '@/lib/mock-dashboard';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminWalletInfo, BalanceFreshness } from '@/types/dashboard-view';
import { useAdminAuth } from '@/lib/auth-context';
import { getAdminDataProvider } from '@/lib/admin-data-provider';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';

export default function WalletPage() {
  const { dataMode, token } = useAdminAuth();
  const dataProvider = getAdminDataProvider(dataMode, token);

  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [wallet, setWallet] = useState<AdminWalletInfo>(INITIAL_WALLET);

  // Fetch wallet data when in local real read mode
  useEffect(() => {
    let isMounted = true;
    if (dataMode === 'LOCAL_REAL_READ') {
      dataProvider
        .getSupplierWallet()
        .then((dto) => {
          if (!isMounted) return;
          setWallet({
            supplierBalanceVnd: dto.supplierBalanceVnd,
            supplierBalanceCheckedAt: dto.supplierBalanceCheckedAt,
            lowBalanceThresholdVnd: dto.lowBalanceThresholdVnd,
            isLowBalance: dto.isLowBalance ?? false,
            balanceFreshness: (dto.freshness.toLowerCase() as BalanceFreshness) || 'stale',
            lastKnownGoodBalanceVnd: dto.supplierBalanceVnd,
            errorNote: dto.lastErrorCode,
            recentTransactions: [], // Invariant: do not invent transactions if empty
          });
          setViewMode('NORMAL');
        })
        .catch(() => {
          if (isMounted) setViewMode('ERROR');
        });
    }
    return () => {
      isMounted = false;
    };
  }, [dataMode, dataProvider]);

  const handleRefreshDemo = (targetState: BalanceFreshness) => {
    if (targetState === 'error') {
      setWallet((prev) => ({
        ...prev,
        balanceFreshness: 'error',
        errorNote: 'HTTP 503 Gateway Timeout: Không kết nối được cổng Partner API. Giữ nguyên số dư lần cuối.',
        supplierBalanceVnd: prev.lastKnownGoodBalanceVnd || 420000,
      }));
    } else if (targetState === 'stale') {
      setWallet((prev) => ({
        ...prev,
        balanceFreshness: 'stale',
        supplierBalanceCheckedAt: '2026-11-02T18:00:00+07:00',
        supplierBalanceVnd: prev.lastKnownGoodBalanceVnd || 420000,
      }));
    } else {
      const nowIso = new Date().toISOString();
      setWallet((prev) => ({
        ...prev,
        balanceFreshness: 'fresh',
        supplierBalanceCheckedAt: nowIso,
        supplierBalanceVnd: 420000,
        lastKnownGoodBalanceVnd: 420000,
        errorNote: null,
      }));
    }
  };

  return (
    <AdminShell
      title="Ví Nhà Cung Cấp SumiStore"
      subtitle="Quản trị quỹ tiền mua hàng tự động đối tác và cảnh báo ngưỡng số dư"
    >
      <div className="space-y-6">
        {/* Top Demo State Switcher (in DEMO mode) */}
        {dataMode === 'DEMO' && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Sparkles className="w-4 h-4 text-brand-600" />
              <span className="font-semibold text-slate-800">Bộ giả lập trạng thái UI:</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('NORMAL')}
                className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                  viewMode === 'NORMAL'
                    ? 'bg-brand-500 text-white font-semibold'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                Dữ liệu mẫu
              </button>
              <button
                type="button"
                onClick={() => setViewMode('LOADING')}
                className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                  viewMode === 'LOADING'
                    ? 'bg-brand-500 text-white font-semibold'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                Chế độ Tải
              </button>
              <button
                type="button"
                onClick={() => setViewMode('EMPTY')}
                className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                  viewMode === 'EMPTY'
                    ? 'bg-brand-500 text-white font-semibold'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                Chế độ Trống
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ERROR')}
                className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                  viewMode === 'ERROR'
                    ? 'bg-rose-600 text-white font-semibold'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                Chế độ Lỗi
              </button>
            </div>
          </div>
        )}

        {viewMode === 'LOADING' ? (
          <div className="space-y-6">
            <LoadingSkeletonCard />
            <LoadingSkeletonTable rows={4} />
          </div>
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Lỗi tra cứu số dư ví SumiStore"
            message="Không nhận được phản hồi từ SumiStore Partner API v1 hoặc máy chủ backend (:3001). Giao diện vẫn bảo lưu giá trị số dư đã kiểm tra trước đó."
            onRetry={() => setViewMode('NORMAL')}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa kết nối ví đối tác"
            description="Chưa có thông tin số dư hoặc giao dịch nào được ghi nhận từ API."
            actionText="Nạp thông tin ví mẫu"
            onAction={() => setViewMode('NORMAL')}
          />
        ) : (
          <>
            {/* Wallet Balance Summary Card */}
            <WalletBalanceCard wallet={wallet} onRefreshDemo={handleRefreshDemo} />

            {/* Official Partner Portal Reference Info (Admin only, never telegram) */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <span className="font-bold text-slate-900">
                  Nạp tiền quỹ nhập hàng:
                </span>
                <p className="text-slate-500 text-[11px]">
                  Để nạp thêm tiền vào ví SumiStore, vui lòng đăng nhập trực tiếp vào cổng tài khoản đối tác của nhà cung cấp. Bot không hỗ trợ nạp tiền qua API và không có tính năng nạp ví tự động.
                </p>
              </div>
              <a
                href="https://sumistore.me"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors shrink-0"
              >
                <span>Cổng đối tác SumiStore</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </a>
            </div>

            {/* P05 Contextual Warning on Lack of Source Funds */}
            {wallet.isLowBalance && (
              <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 shadow-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-950">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">
                      Nguy cơ gián đoạn mua hàng tự động (P05 Fulfillment Alert):
                    </span>
                    <p className="text-amber-900 text-[11px] mt-0.5 leading-relaxed">
                      Số dư ví hiện tại ({wallet.supplierBalanceVnd !== null ? formatCurrencyVnd(wallet.supplierBalanceVnd) : 'Chưa xác minh'}) dưới ngưỡng an toàn ({formatCurrencyVnd(wallet.lowBalanceThresholdVnd)}). Nếu có đơn hàng mới được thanh toán nhưng ví hết tiền, worker sẽ tạm dừng lệnh mua và chuyển đơn sang trạng thái chờ nạp quỹ.
                    </p>
                  </div>
                </div>
                <Link
                  href="/fulfillment"
                  className="px-3.5 py-1.5 rounded-xl bg-amber-200/80 hover:bg-amber-300 text-amber-950 font-semibold text-xs shrink-0 border border-amber-300 shadow-xs transition-colors"
                >
                  Xem hàng chờ mua
                </Link>
              </div>
            )}

            {/* Recent Supplier Transactions Section */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-subtle p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Lịch sử biến động số dư ví
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Các giao dịch trừ tiền khi bot mua key hoặc cộng tiền khi nạp / hoàn
                  </p>
                </div>
              </div>

              {wallet.recentTransactions.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200/80 text-xs text-slate-500 space-y-1">
                  <p className="font-semibold text-slate-700">Chưa nhập lịch sử giao dịch nhà cung cấp</p>
                  <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                    Theo hợp đồng kỹ thuật P02/P05, backend không lưu trữ hay giả lập lịch sử nạp/trừ của SumiStore. Biến động số dư chỉ phản ánh qua số dư khả dụng thực tế.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {wallet.recentTransactions.map((tx) => {
                    const isDebit = tx.type === 'DEBIT_PURCHASE';
                    const isTopup = tx.type === 'TOPUP';

                    return (
                      <div
                        key={tx.id}
                        className="py-3.5 flex items-center justify-between gap-4 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                              isDebit
                                ? 'bg-slate-50 text-slate-600 border-slate-200'
                                : isTopup
                                ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                                : 'bg-blue-50 text-blue-600 border-blue-200'
                            }`}
                          >
                            {isDebit ? (
                              <ArrowDownLeft className="w-4 h-4 text-slate-500" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-800">
                              {tx.productTitle}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5 mt-0.5">
                              <span>Mã: {tx.orderCode}</span>
                              <span>•</span>
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatShortDateTimeVi(tx.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <div
                            className={`text-sm font-bold font-mono ${
                              isDebit
                                ? 'text-slate-800'
                                : isTopup
                                ? 'text-emerald-600'
                                : 'text-blue-600'
                            }`}
                          >
                            {tx.amountVnd > 0
                              ? `+${formatCurrencyVnd(tx.amountVnd)}`
                              : formatCurrencyVnd(tx.amountVnd)}
                          </div>
                          <span className="text-[10px] text-slate-400">
                            {isDebit
                              ? 'Trừ tiền mua tự động'
                              : isTopup
                              ? 'Nạp tiền thủ công'
                              : 'Hoàn tiền lỗi'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}
