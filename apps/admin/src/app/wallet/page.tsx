'use client';

import React, { useState } from 'react';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Sparkles,
  Info,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { WalletBalanceCard } from '@/components/WalletBalanceCard';
import { LoadingSkeletonCard, LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { INITIAL_WALLET } from '@/lib/mock-dashboard';
import { formatCurrencyVnd, formatShortDateTimeVi } from '@/lib/formatters';
import { AdminWalletInfo } from '@/types/dashboard-view';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';

export default function WalletPage() {
  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [wallet, setWallet] = useState<AdminWalletInfo>(INITIAL_WALLET);

  return (
    <AdminShell
      title="Ví Nhà Cung Cấp SumiStore"
      subtitle="Quản trị quỹ tiền mua hàng tự động đối tác và cảnh báo ngưỡng số dư"
    >
      <div className="space-y-6">
        {/* Top Demo State Switcher */}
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

        {viewMode === 'LOADING' ? (
          <div className="space-y-6">
            <LoadingSkeletonCard />
            <LoadingSkeletonTable rows={4} />
          </div>
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Lỗi tra cứu số dư ví SumiStore"
            message="Không nhận được phản hồi từ SumiStore Partner API v1. Vui lòng kiểm tra lại cấu hình."
            onRetry={() => setViewMode('NORMAL')}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa kết nối ví đối tác"
            description="Chưa có thông tin số dư hoặc giao dịch nào được ghi nhận."
            actionText="Nạp thông tin ví mẫu"
            onAction={() => setViewMode('NORMAL')}
          />
        ) : (
          <>
            {/* Wallet Balance Summary Card */}
            <WalletBalanceCard wallet={wallet} />

            {/* Recent Supplier Transactions */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-subtle p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Lịch sử biến động số dư ví (Minh hoạ)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Các giao dịch trừ tiền khi bot mua key hoặc cộng tiền khi nạp / hoàn
                  </p>
                </div>
              </div>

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
                          {tx.amountVnd > 0 ? `+${formatCurrencyVnd(tx.amountVnd)}` : formatCurrencyVnd(tx.amountVnd)}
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
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}

