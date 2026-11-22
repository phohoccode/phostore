'use client';

import React, { useState, useEffect, useCallback } from 'react';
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
import { WalletTopupModal } from '@/components/customer-wallet/wallet-topup-modal';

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
      title="Ví PhoStore"
      description="Quản lý số dư tài khoản, nạp tiền 24/7 qua VietQR và theo dõi lịch sử biến động số dư."
    >
      <div className="space-y-6">
        {/* Wallet Balance Summary Card */}
        <WalletBalanceCard
          balance={balance}
          isLoading={isBalanceLoading}
          isRefreshing={isRefreshing}
          error={balanceError}
          onRefresh={handleRefreshAll}
          onOpenTopup={() => setIsTopupModalOpen(true)}
        />

        {/* Ledger Transactions Table */}
        <WalletTransactionsTable
          transactions={transactions}
          isLoading={isTxLoading}
          error={txError}
          onRefresh={() => loadTransactions()}
          nextCursor={nextCursor}
          onLoadMore={handleLoadMoreTransactions}
        />

        {/* PayOS VietQR Top-up Modal */}
        <WalletTopupModal
          isOpen={isTopupModalOpen}
          onClose={() => setIsTopupModalOpen(false)}
          onSuccess={handleTopupSuccess}
          csrfToken={session?.csrfToken}
        />
      </div>
    </AccountShell>
  );
}
