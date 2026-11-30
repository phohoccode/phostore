'use client';

import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { Zap, CheckCircle2, ShieldCheck } from 'lucide-react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import {
  fetchCustomerWallet,
  fetchCustomerWalletTransactions,
  type CustomerWalletBalance,
  type CustomerWalletTransaction,
} from '@/lib/customer-wallet-client';
import { WalletBalanceCard } from '@/components/customer-wallet/wallet-balance-card';
import { WalletTransactionsTable } from '@/components/customer-wallet/wallet-transactions-table';

const WalletTopupModal = dynamic(
  () => import('@/components/customer-wallet/wallet-topup-modal').then((m) => m.WalletTopupModal),
  { ssr: false },
);

export default function CustomerWalletPage() {
  const { session } = useCustomerAuth();
  const [balance, setBalance] = useState<CustomerWalletBalance | null>(null);
  const [transactions, setTransactions] = useState<CustomerWalletTransaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [isBalanceLoading, setIsBalanceLoading] = useState(true);
  const [isTxLoading, setIsTxLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [isTopupModalOpen, setIsTopupModalOpen] = useState(false);

  const loadWalletBalance = useCallback(async (isRefresh = false) => {
    if (isRefresh) setIsRefreshing(true);
    else setIsBalanceLoading(true);
    setBalanceError(null);

    try {
      const data = await fetchCustomerWallet();
      setBalance(data);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Không thể tải thông tin số dư ví.';
      setBalanceError(message);
    } finally {
      setIsBalanceLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  const loadTransactions = useCallback(async (cursor?: string) => {
    setIsTxLoading(true);
    setTxError(null);

    try {
      const data = await fetchCustomerWalletTransactions({ limit: 25, cursor });
      if (cursor) {
        setTransactions((prev) => [...prev, ...data.items]);
      } else {
        setTransactions(data.items);
      }
      setNextCursor(data.nextCursor);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Không thể tải lịch sử giao dịch ví.';
      setTxError(message);
    } finally {
      setIsTxLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWalletBalance();
    loadTransactions();
  }, [loadWalletBalance, loadTransactions]);

  const handleRefreshAll = () => {
    loadWalletBalance(true);
    loadTransactions();
  };

  const handleTopupSuccess = () => {
    loadWalletBalance(true);
    loadTransactions();
  };

  const handleLoadMoreTransactions = () => {
    if (nextCursor) {
      loadTransactions(nextCursor);
    }
  };

  return (
    <AccountShell
      title="Ví của tôi"
      description="Quản lý số dư tài khoản, nạp tiền 24/7 qua VietQR và theo dõi lịch sử biến động số dư."
    >
      <div className="space-y-6">
        {/* Wallet Balance Summary Hero - Flat UI */}
        <WalletBalanceCard
          balance={balance}
          isLoading={isBalanceLoading}
          isRefreshing={isRefreshing}
          error={balanceError}
          onRefresh={handleRefreshAll}
          onOpenTopup={() => setIsTopupModalOpen(true)}
        />

        {/* Flat Micro-Features Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pb-6 border-b border-slate-200/80 text-xs">
          <div className="flex items-start gap-3 rounded-none bg-slate-50 p-3.5 border border-slate-100">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-emerald-50 text-emerald-600 font-bold">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <span className="font-bold text-slate-800 block text-xs">Nạp VietQR 24/7</span>
              <span className="text-[11px] text-slate-500 leading-relaxed block mt-0.5">
                Quét mã ngân hàng NAPAS, tiền vào ví tự động trong vài giây.
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-none bg-slate-50 p-3.5 border border-slate-100">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-brand-50 text-brand-600 font-bold">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <div>
              <span className="font-bold text-slate-800 block text-xs">Thanh toán 1 chạm</span>
              <span className="text-[11px] text-slate-500 leading-relaxed block mt-0.5">
                Thanh toán nhanh bằng số dư ví khi đặt hàng, nhận sản phẩm ngay lập tức.
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-none bg-slate-50 p-3.5 border border-slate-100">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-blue-50 text-blue-600 font-bold">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <span className="font-bold text-slate-800 block text-xs">Lịch sử giao dịch minh bạch</span>
              <span className="text-[11px] text-slate-500 leading-relaxed block mt-0.5">
                Cập nhật số dư và lịch sử giao dịch chính xác theo thời gian thực.
              </span>
            </div>
          </div>
        </div>

        {/* Ledger Transactions Table - Flat UI */}
        <WalletTransactionsTable
          transactions={transactions}
          isLoading={isTxLoading}
          error={txError}
          onRefresh={() => loadTransactions()}
          nextCursor={nextCursor}
          onLoadMore={handleLoadMoreTransactions}
        />

        {/* PayOS VietQR Top-up Modal */}
        {isTopupModalOpen && (
          <WalletTopupModal
            isOpen={isTopupModalOpen}
            onClose={() => setIsTopupModalOpen(false)}
            onSuccess={handleTopupSuccess}
            csrfToken={session?.csrfToken}
          />
        )}
      </div>
    </AccountShell>
  );
}
