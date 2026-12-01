import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CustomerWalletAdminTabs } from './customer-wallet-admin-tabs.js';
import { CustomerWalletTopupsTab } from './customer-wallet-topups-tab.js';
import { CustomerWalletLedgerTab } from './customer-wallet-ledger-tab.js';
import { CustomerWalletReconciliationTab } from './customer-wallet-reconciliation-tab.js';
import { CustomerWalletRefundTab } from './customer-wallet-refund-tab.js';
import type {
  AdminWalletTopupItem,
  AdminWalletLedgerItem,
  WalletReconciliationData,
} from './customer-wallet-admin.types.js';

describe('CustomerWalletAdminTabs', () => {
  it('renders 3 tabs for non-owner and 4 tabs for owner', () => {
    const markupNonOwner = renderToStaticMarkup(
      React.createElement(CustomerWalletAdminTabs, {
        activeTab: 'topups',
        onTabChange: () => {},
        isOwner: false,
      }),
    );
    assert.match(markupNonOwner, /Yêu cầu nạp tiền/);
    assert.match(markupNonOwner, /Lịch sử giao dịch/);
    assert.match(markupNonOwner, /Đối soát ví/);
    assert.doesNotMatch(markupNonOwner, /Hoàn tiền ví/);

    const markupOwner = renderToStaticMarkup(
      React.createElement(CustomerWalletAdminTabs, {
        activeTab: 'topups',
        onTabChange: () => {},
        isOwner: true,
      }),
    );
    assert.match(markupOwner, /Hoàn tiền ví/);
  });

  it('renders badges when counts are provided', () => {
    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletAdminTabs, {
        activeTab: 'topups',
        onTabChange: () => {},
        isOwner: true,
        topupCount: 15,
        reconciliationIssues: 2,
      }),
    );
    assert.match(markup, /15/);
    assert.match(markup, /2/);
  });
});

describe('CustomerWalletTopupsTab', () => {
  const sampleTopups: AdminWalletTopupItem[] = [
    {
      id: 'topup-uuid-1',
      customerId: '00000000-0000-0000-0000-000000000001',
      amountVnd: 50000,
      currency: 'VND',
      status: 'PAID_CREDITED',
      payosOrderCode: 987654321,
      walletBalanceVnd: 150000,
      expiresAt: '2026-11-22T10:00:00Z',
      createdAt: '2026-11-22T09:30:00Z',
    },
  ];

  it('renders topup items with formatted currency, order code, and status badge', () => {
    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletTopupsTab, {
        topups: sampleTopups,
        isLoading: false,
        error: null,
        statusFilter: 'ALL',
        onStatusFilterChange: () => {},
        onRefresh: () => {},
      }),
    );
    assert.match(markup, /#987654321/);
    assert.match(markup, /50\.000/);
    assert.match(markup, /150\.000/);
    assert.match(markup, /Đã nạp thành công/);
  });

  it('renders EmptyState when topups list is empty', () => {
    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletTopupsTab, {
        topups: [],
        isLoading: false,
        error: null,
        statusFilter: 'ALL',
        onStatusFilterChange: () => {},
        onRefresh: () => {},
      }),
    );
    assert.match(markup, /Không tìm thấy yêu cầu nạp tiền nào/);
  });

  it('renders ErrorState when error is passed', () => {
    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletTopupsTab, {
        topups: [],
        isLoading: false,
        error: 'Mạng bị gián đoạn',
        statusFilter: 'ALL',
        onStatusFilterChange: () => {},
        onRefresh: () => {},
      }),
    );
    assert.match(markup, /Mạng bị gián đoạn/);
  });
});

describe('CustomerWalletLedgerTab', () => {
  const sampleLedger: AdminWalletLedgerItem[] = [
    {
      id: 'tx-1',
      customerId: '00000000-0000-0000-0000-000000000001',
      direction: 'CREDIT',
      operationType: 'TOPUP_CREDIT',
      amountVnd: 50000,
      sourceType: 'wallet_topups',
      sourceId: 'topup-uuid-1',
      balanceBeforeVnd: 0,
      balanceAfterVnd: 50000,
      createdAt: '2026-11-22T09:30:00Z',
    },
    {
      id: 'tx-2',
      customerId: '00000000-0000-0000-0000-000000000001',
      direction: 'DEBIT',
      operationType: 'WALLET_PAYMENT',
      amountVnd: 20000,
      sourceType: 'orders',
      sourceId: 'order-uuid-1',
      balanceBeforeVnd: 50000,
      balanceAfterVnd: 30000,
      createdAt: '2026-11-22T09:40:00Z',
    },
  ];

  it('renders ledger entries with operation labels and balance transitions', () => {
    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletLedgerTab, {
        ledgerItems: sampleLedger,
        isLoading: false,
        error: null,
        onRefresh: () => {},
      }),
    );
    assert.match(markup, /Nạp tiền vào ví/);
    assert.match(markup, /Thanh toán đơn hàng/);
    assert.match(markup, /\+50\.000/);
    assert.match(markup, /-20\.000/);
  });
});

describe('CustomerWalletReconciliationTab', () => {
  it('renders healthy banner when all mismatch counts are 0', () => {
    const healthyData: WalletReconciliationData = {
      checkedAt: '2026-11-22T10:00:00Z',
      balanceMismatchCount: 0,
      debitMismatchCount: 0,
      topupMismatchCount: 0,
      refundMismatchCount: 0,
      topupsRequiringReviewCount: 0,
    };

    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletReconciliationTab, {
        data: healthyData,
        isLoading: false,
        error: null,
        onRefresh: () => {},
      }),
    );
    assert.match(markup, /Không phát hiện sai lệch số dư/);
    assert.match(markup, /Khớp tuyệt đối/);
  });

  it('renders warning banner and metric badges when issues exist', () => {
    const issueData: WalletReconciliationData = {
      checkedAt: '2026-11-22T10:00:00Z',
      balanceMismatchCount: 1,
      debitMismatchCount: 0,
      topupMismatchCount: 2,
      refundMismatchCount: 0,
      topupsRequiringReviewCount: 1,
    };

    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletReconciliationTab, {
        data: issueData,
        isLoading: false,
        error: null,
        onRefresh: () => {},
      }),
    );
    assert.match(markup, /Phát hiện 4 vấn đề cần rà soát/);
    assert.match(markup, /Phát hiện sai lệch/);
  });
});

describe('CustomerWalletRefundTab', () => {
  it('renders operational form and safety guidelines', () => {
    const markup = renderToStaticMarkup(
      React.createElement(CustomerWalletRefundTab, {
        csrfToken: 'test-csrf-token',
      }),
    );
    assert.match(markup, /Hoàn tiền đơn hàng vào ví khách hàng/);
    assert.match(markup, /Mã đơn hàng \(SS\.\.\. hoặc UUID 36 ký tự\)/);
    assert.match(markup, /Lý do hoàn tiền/);
    assert.match(markup, /Lưu ý trước khi hoàn tiền/);
    assert.match(markup, /Chỉ áp dụng đơn mua bằng ví/);
  });
});
