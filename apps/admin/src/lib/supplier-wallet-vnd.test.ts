import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';
import { supplierWalletsVnd } from './supplier-wallet-vnd';
import { SupplierWalletCard } from '../components/wallet/SupplierWalletCard';
import { WalletBalanceCard } from '../components/WalletBalanceCard';

const sumi: CatalogWalletDto = {
  configured: true,
  supplierBalanceVnd: 16274,
  supplierBalanceCheckedAt: '2026-11-19T10:00:00Z',
  lowBalanceThresholdVnd: 250000,
  isLowBalance: true,
  freshness: 'FRESH',
  lastErrorCode: null,
  recentTransactions: [],
};
const canboso: CanbosoWalletSnapshot = {
  supplier_id: 'canboso',
  configured: true,
  fetched_at: '2026-11-19T10:00:00Z',
  last_attempt_at: '2026-11-19T10:00:00Z',
  is_stale: false,
  error_code: null,
  data: {
    supplierId: 'canboso',
    money: { amount: '18.259259', currency: 'USD' },
    balanceVnd: '50000',
    usdtBalance: '20',
    updatedAt: null,
  },
};
const vuavia: VuaviaReadSnapshot = {
  supplier_id: 'vuavia',
  configured: true,
  fetched_at: '2026-11-19T10:00:00Z',
  last_attempt_at: '2026-11-19T10:00:00Z',
  is_stale: false,
  error_code: null,
  data: { money: { amount: '0', currency: 'VND' } },
};

test('all wallet cards share server threshold and display actual VND balance only', () => {
  const views = supplierWalletsVnd({ sumi, canboso, vuavia });
  assert.equal(views.thresholdVnd, 250000);
  assert.equal(views.sumi.primaryAmountFormatted, '16.274 ₫');
  assert.equal(views.canboso.primaryAmountFormatted, '50.000 ₫');
  assert.equal(views.canboso.statusLabel, 'Sắp hết tiền');
  assert.equal(views.vuavia.primaryAmountFormatted, '0 ₫');
  assert.equal(views.vuavia.statusLabel, 'Hết số dư');
  for (const view of [views.sumi, views.canboso, views.vuavia]) {
    assert.equal(view.threshold?.thresholdVnd, 250000);
    const html = renderToStaticMarkup(React.createElement(SupplierWalletCard, { viewModel: view }));
    assert.doesNotMatch(html, /Tài sản|Ngưỡng|ngưỡng|USD|USDT|API v|Buyer API|Thử:/);
    assert.match(html, /Số dư khả dụng/);
  }
});

test('legacy wallet card delegates to the shared VND UI and retains last known zero on failure', () => {
  const html = renderToStaticMarkup(
    React.createElement(WalletBalanceCard, {
      wallet: {
        supplierBalanceVnd: null,
        supplierBalanceCheckedAt: sumi.supplierBalanceCheckedAt,
        lastKnownGoodBalanceVnd: 0,
        lowBalanceThresholdVnd: 250000,
        isLowBalance: null,
        balanceFreshness: 'error',
        recentTransactions: [],
      },
    }),
  );
  assert.match(html, /0 ₫/);
  assert.match(html, /Dữ liệu cũ/);
  assert.match(html, /Số dư khả dụng/);
  assert.doesNotMatch(html, /Tài sản|Ngưỡng|ngưỡng|USD|USDT|Chưa xác minh/);
});

test('VND projection preserves zero, decimal precision and does not fabricate FX equivalents', () => {
  const zero = supplierWalletsVnd({
    sumi,
    vuavia,
    canboso: { ...canboso, data: { ...canboso.data!, balanceVnd: '0' } },
  });
  assert.equal(zero.canboso.primaryAmountFormatted, '0 ₫');
  assert.equal(zero.canboso.statusLabel, 'Hết số dư');
  const noVnd = supplierWalletsVnd({
    sumi,
    vuavia,
    canboso: {
      ...canboso,
      data: {
        supplierId: 'canboso',
        money: { amount: '25', currency: 'USD' },
        usdRate: '27000',
        updatedAt: null,
      },
    },
  });
  assert.equal(noVnd.canboso.primaryAmountFormatted, null);
  assert.equal(noVnd.canboso.hasData, false);
  assert.equal(noVnd.canboso.statusTone, 'neutral');
  const precise = supplierWalletsVnd({
    sumi,
    vuavia,
    canboso: { ...canboso, data: { ...canboso.data!, balanceVnd: '9007199254740993.123456789' } },
  });
  assert.equal(precise.canboso.primaryAmountFormatted, '9.007.199.254.740.993,123456789 ₫');
  assert.equal(precise.canboso.threshold?.isBelowThreshold, false);
});

test('missing policy is not replaced with a hardcoded threshold; stale and failures retain priority', () => {
  const missing = supplierWalletsVnd({ sumi: null, canboso, vuavia });
  assert.equal(missing.thresholdVnd, null);
  assert.equal(missing.canboso.threshold, null);
  const stale = supplierWalletsVnd({
    sumi: { ...sumi, freshness: 'STALE' },
    canboso: { ...canboso, is_stale: true },
    vuavia,
    errors: { vuavia: 'Không thể kết nối nguồn.' },
  });
  assert.equal(stale.sumi.statusLabel, 'Dữ liệu cũ');
  assert.equal(stale.canboso.statusLabel, 'Dữ liệu cũ');
  assert.equal(stale.vuavia.statusLabel, 'Dữ liệu cũ');
  const disabled = supplierWalletsVnd({
    sumi: { ...sumi, lowBalanceThresholdVnd: 0 },
    canboso,
    vuavia,
  });
  assert.equal(disabled.canboso.threshold?.isBelowThreshold, false);
});

test('nghienai VND wallet renders integer VND balance and retains configured=false when unconfigured', () => {
  const withNghienai = supplierWalletsVnd({
    sumi,
    canboso,
    vuavia,
    nghienai: {
      supplier_id: 'nghienai',
      fetched_at: '2026-11-19T10:00:00Z',
      last_attempt_at: '2026-11-19T10:00:00Z',
      is_stale: false,
      error_code: null,
      data: { money: { amount: '125000', currency: 'VND' } },
    },
  });
  assert.equal(withNghienai.nghienai.primaryAmountFormatted, '125.000 ₫');
  assert.equal(withNghienai.nghienai.statusLabel, 'Sắp hết tiền');

  const unconfigured = supplierWalletsVnd({
    sumi,
    canboso,
    vuavia,
    nghienai: {
      supplier_id: 'nghienai',
      fetched_at: null,
      last_attempt_at: null,
      is_stale: true,
      error_code: 'NGHIENAI_NOT_CONFIGURED',
      data: null,
    },
  });
  assert.equal(unconfigured.nghienai.statusLabel, 'Chưa cấu hình');
});

test('lehai VND wallet renders integer VND balance and retains configured=false when unconfigured', () => {
  const withLehai = supplierWalletsVnd({
    sumi,
    canboso,
    vuavia,
    lehai: {
      supplier_id: 'lehai',
      fetched_at: '2026-12-04T10:00:00Z',
      last_attempt_at: '2026-12-04T10:00:00Z',
      is_stale: false,
      error_code: null,
      data: { money: { amount: '250000', currency: 'VND' } },
    },
  });
  assert.equal(withLehai.lehai.primaryAmountFormatted, '250.000 ₫');

  const unconfigured = supplierWalletsVnd({
    sumi,
    canboso,
    vuavia,
    lehai: {
      supplier_id: 'lehai',
      fetched_at: null,
      last_attempt_at: null,
      is_stale: true,
      error_code: 'LEHAI_NOT_CONFIGURED',
      data: null,
    },
  });
  assert.equal(unconfigured.lehai.statusLabel, 'Chưa cấu hình');
});
