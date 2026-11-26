'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { useAdminAuth } from '@/lib/auth-context';
import { CustomerWalletAdminTabs } from '@/components/customer-wallet/admin/customer-wallet-admin-tabs';
import { CustomerWalletTopupsTab } from '@/components/customer-wallet/admin/customer-wallet-topups-tab';

const CustomerWalletLedgerTab = dynamic(
  () =>
    import('@/components/customer-wallet/admin/customer-wallet-ledger-tab').then(
      (m) => m.CustomerWalletLedgerTab,
    ),
  { ssr: false },
);

const CustomerWalletReconciliationTab = dynamic(
  () =>
    import('@/components/customer-wallet/admin/customer-wallet-reconciliation-tab').then(
      (m) => m.CustomerWalletReconciliationTab,
    ),
  { ssr: false },
);

const CustomerWalletRefundTab = dynamic(
  () =>
    import('@/components/customer-wallet/admin/customer-wallet-refund-tab').then(
      (m) => m.CustomerWalletRefundTab,
    ),
  { ssr: false },
);
import type {
  AdminWalletTopupItem,
  AdminWalletLedgerItem,
  CustomerWalletTabKey,
  WalletReconciliationData,
} from '@/components/customer-wallet/admin/customer-wallet-admin.types';

export default function AdminCustomerWalletsPage() {
  const { user, csrfToken } = useAdminAuth();
  const isOwner = user?.role === 'OWNER';
  const searchParams = useSearchParams();

  // Tab State with URL query sync
  const initialTab = useMemo<CustomerWalletTabKey>(() => {
    const param = searchParams.get('tab');
    if (param === 'ledger' || param === 'reconciliation' || (param === 'refund' && isOwner)) {
      return param as CustomerWalletTabKey;
    }
    return 'topups';
  }, [searchParams, isOwner]);

  const [activeTab, setActiveTab] = useState<CustomerWalletTabKey>(initialTab);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Topups state
  const [topups, setTopups] = useState<AdminWalletTopupItem[]>([]);
  const [isTopupsLoading, setIsTopupsLoading] = useState(false);
  const [topupsError, setTopupsError] = useState<string | null>(null);

  // Ledger state
  const [ledgerItems, setLedgerItems] = useState<AdminWalletLedgerItem[]>([]);
  const [isLedgerLoading, setIsLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);

  // Reconciliation state
  const [reconciliationData, setReconciliationData] = useState<unknown>(null);
  const [isReconciliationLoading, setIsReconciliationLoading] = useState(false);
  const [reconciliationError, setReconciliationError] = useState<string | null>(null);

  // Tab change handler with history sync
  const handleTabChange = (tab: CustomerWalletTabKey) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (tab === 'topups') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', tab);
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Load Topups (Tab 1)
  const loadTopups = useCallback(async () => {
    setIsTopupsLoading(true);
    setTopupsError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', '50');
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      const res = await fetch(`/api/admin/wallets?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(
          json?.error?.message || json?.error?.code || 'Không thể tải danh sách nạp tiền',
        );
      }
      setTopups(json.data?.topups || []);
    } catch (err: unknown) {
      setTopupsError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu');
    } finally {
      setIsTopupsLoading(false);
    }
  }, [statusFilter]);

  // Load Ledger (Tab 2)
  const loadLedger = useCallback(async () => {
    setIsLedgerLoading(true);
    setLedgerError(null);
    try {
      const res = await fetch('/api/admin/wallet-transactions?limit=50');
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(
          json?.error?.message || json?.error?.code || 'Không thể tải lịch sử giao dịch',
        );
      }
      setLedgerItems(json.data?.items || []);
    } catch (err: unknown) {
      setLedgerError(err instanceof Error ? err.message : 'Lỗi tải lịch sử giao dịch');
    } finally {
      setIsLedgerLoading(false);
    }
  }, []);

  // Load Reconciliation (Tab 3)
  const loadReconciliation = useCallback(async () => {
    setIsReconciliationLoading(true);
    setReconciliationError(null);
    try {
      const res = await fetch('/api/admin/wallet-reconciliation');
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(
          json?.error?.message || json?.error?.code || 'Không thể tải dữ liệu đối soát',
        );
      }
      setReconciliationData(json.data);
    } catch (err: unknown) {
      setReconciliationError(err instanceof Error ? err.message : 'Lỗi tải đối soát');
    } finally {
      setIsReconciliationLoading(false);
    }
  }, []);

  // Trigger data loads on tab switch
  useEffect(() => {
    if (activeTab === 'topups') {
      loadTopups();
    } else if (activeTab === 'ledger') {
      loadLedger();
    } else if (activeTab === 'reconciliation') {
      loadReconciliation();
    }
  }, [activeTab, loadTopups, loadLedger, loadReconciliation]);

  // Compute reconciliation issue count for tab badge
  const reconciliationIssuesCount = useMemo(() => {
    if (!reconciliationData || typeof reconciliationData !== 'object') return 0;
    const r = reconciliationData as Partial<WalletReconciliationData>;
    return (
      (r.balanceMismatchCount || 0) +
      (r.debitMismatchCount || 0) +
      (r.topupMismatchCount || 0) +
      (r.refundMismatchCount || 0) +
      (r.topupsRequiringReviewCount || 0)
    );
  }, [reconciliationData]);

  return (
    <AdminShell
      title="Ví khách hàng"
      subtitle="Quản lý yêu cầu nạp tiền, giao dịch, đối soát và hoàn tiền ví."
    >
      <div className="space-y-6">
        {/* Page Header */}
        <PageHeader
          title="Ví khách hàng"
          subtitle="Quản lý yêu cầu nạp tiền, giao dịch, đối soát và hoàn tiền ví."
        />

        {/* Flat Tabs Navigation */}
        <CustomerWalletAdminTabs
          activeTab={activeTab}
          onTabChange={handleTabChange}
          isOwner={isOwner}
          topupCount={topups.length}
          ledgerCount={ledgerItems.length}
          reconciliationIssues={reconciliationIssuesCount}
        />

        {/* Tab 1: Yêu cầu nạp tiền */}
        {activeTab === 'topups' && (
          <CustomerWalletTopupsTab
            topups={topups}
            isLoading={isTopupsLoading}
            error={topupsError}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            onRefresh={loadTopups}
          />
        )}

        {/* Tab 2: Lịch sử giao dịch */}
        {activeTab === 'ledger' && (
          <CustomerWalletLedgerTab
            ledgerItems={ledgerItems}
            isLoading={isLedgerLoading}
            error={ledgerError}
            onRefresh={loadLedger}
          />
        )}

        {/* Tab 3: Đối soát ví */}
        {activeTab === 'reconciliation' && (
          <CustomerWalletReconciliationTab
            data={reconciliationData}
            isLoading={isReconciliationLoading}
            error={reconciliationError}
            onRefresh={loadReconciliation}
          />
        )}

        {/* Tab 4: Hoàn tiền ví (Owner only) */}
        {activeTab === 'refund' && isOwner && (
          <CustomerWalletRefundTab
            csrfToken={csrfToken ?? undefined}
            onRefundSuccess={() => {
              loadLedger();
              loadReconciliation();
            }}
            onNavigateToLedger={() => handleTabChange('ledger')}
          />
        )}
      </div>
    </AdminShell>
  );
}
