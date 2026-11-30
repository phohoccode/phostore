(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { WalletTransactionsTable } from './wallet-transactions-table';
import type { CustomerWalletTransaction } from '@/lib/customer-wallet-client';

const mockTransactions: CustomerWalletTransaction[] = [
  {
    id: 'tx-1',
    operationType: 'TOPUP_CREDIT',
    direction: 'CREDIT',
    amountVnd: 50000,
    balanceAfterVnd: 50000,
    sourceType: 'WALLET_TOPUP',
    sourceId: 'topup-12345678-abcd',
    createdAt: '2026-11-22T08:00:00Z',
  },
  {
    id: 'tx-2',
    operationType: 'WALLET_PAYMENT',
    direction: 'DEBIT',
    amountVnd: 25000,
    balanceAfterVnd: 25000,
    sourceType: 'ORDER',
    sourceId: 'order-87654321-efgh',
    createdAt: '2026-11-22T09:30:00Z',
  },
  {
    id: 'tx-3',
    operationType: 'WALLET_REFUND',
    direction: 'CREDIT',
    amountVnd: 25000,
    balanceAfterVnd: 50000,
    sourceType: 'WALLET_REFUND',
    sourceId: 'refund-11223344-ijkl',
    createdAt: '2026-11-22T10:00:00Z',
  },
];

test('WalletTransactionsTable renders loading skeleton with accessibility label', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(WalletTransactionsTable, {
        transactions: [],
        isLoading: true,
        error: null,
        onRefresh: () => {},
      }),
    );
  });

  const root = renderer.root;
  const container = root.findByProps({ 'aria-busy': 'true' });
  assert.ok(container);
  assert.equal(container.props['aria-label'], 'Đang tải lịch sử giao dịch');
});

test('WalletTransactionsTable renders empty state when no transactions exist', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(WalletTransactionsTable, {
        transactions: [],
        isLoading: false,
        error: null,
        onRefresh: () => {},
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('Chưa có giao dịch nào'));
  assert.ok(jsonStr.includes('Mọi biến động số dư khi bạn nạp tiền'));
});

test('WalletTransactionsTable renders error banner with retry button', () => {
  let refreshed = false;
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(WalletTransactionsTable, {
        transactions: [],
        isLoading: false,
        error: 'Lỗi kết nối máy chủ ví',
        onRefresh: () => {
          refreshed = true;
        },
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('Lỗi kết nối máy chủ ví'));
  assert.ok(jsonStr.includes('Thử lại'));

  const root = renderer.root;
  const buttons = root.findAllByType('button');
  const retryBtn = buttons.find((b) => {
    return (
      b.findAll((node) => typeof node.props.children === 'string' && node.props.children.includes('Thử lại')).length >
      0
    );
  });
  assert.ok(retryBtn);
  act(() => {
    retryBtn.props.onClick();
  });
  assert.equal(refreshed, true);
});

test('WalletTransactionsTable renders both desktop 4-column table and mobile responsive list', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(WalletTransactionsTable, {
        transactions: mockTransactions,
        isLoading: false,
        error: null,
        onRefresh: () => {},
      }),
    );
  });

  const root = renderer.root;
  const jsonStr = JSON.stringify(renderer.toJSON());

  // 1. Verify Desktop table headers
  assert.ok(jsonStr.includes('Giao dịch'));
  assert.ok(jsonStr.includes('Biến động'));
  assert.ok(jsonStr.includes('Số dư sau'));
  assert.ok(jsonStr.includes('Thời gian'));

  // 2. Verify Desktop table element exists
  const tables = root.findAllByType('table');
  assert.equal(tables.length, 1);

  // 3. Verify labels and formatting
  assert.ok(jsonStr.includes('Nạp tiền vào ví'));
  assert.ok(jsonStr.includes('Thanh toán đơn hàng'));
  assert.ok(jsonStr.includes('Hoàn tiền đơn hàng'));
  assert.ok(jsonStr.includes('Mã nạp tiền') && jsonStr.includes('topup-12'));
  assert.ok(jsonStr.includes('Mã đơn hàng') && jsonStr.includes('order-87'));
  assert.ok(jsonStr.includes('Mã hoàn tiền') && jsonStr.includes('refund-1'));

  // 4. Verify amount numbers
  assert.ok(jsonStr.includes('50.000'));
  assert.ok(jsonStr.includes('25.000'));

  // 5. Verify Mobile balance indicator
  assert.ok(jsonStr.includes('Dư:'));
});

test('WalletTransactionsTable renders pagination load more button when nextCursor is provided', () => {
  let loadedMore = false;
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(WalletTransactionsTable, {
        transactions: mockTransactions,
        isLoading: false,
        error: null,
        onRefresh: () => {},
        nextCursor: 'cursor-token-page-2',
        onLoadMore: () => {
          loadedMore = true;
        },
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('Tải thêm giao dịch cũ hơn'));

  const root = renderer.root;
  const buttons = root.findAllByType('button');
  const loadMoreBtn = buttons.find((b) => {
    return (
      b.findAll((node) => typeof node.props.children === 'string' && node.props.children.includes('Tải thêm giao dịch')).length >
      0
    );
  });
  assert.ok(loadMoreBtn);
  act(() => {
    loadMoreBtn.props.onClick();
  });
  assert.equal(loadedMore, true);
});
