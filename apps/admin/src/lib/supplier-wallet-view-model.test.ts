import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';
import {
  toSumiStoreWalletViewModel,
  toCanbosoWalletViewModel,
  toVuaviaWalletViewModel,
  supplierWalletView,
} from './supplier-wallet';
import { formatCurrencyVnd } from './formatters';

test('toSumiStoreWalletViewModel handles standard, zero and custom threshold correctly', () => {
  const normalDto: CatalogWalletDto = {
    configured: true,
    supplierBalanceVnd: 250000,
    supplierBalanceCheckedAt: '2026-11-16T10:00:00.000Z',
    lowBalanceThresholdVnd: 100000,
    isLowBalance: false,
    freshness: 'FRESH',
    lastErrorCode: null,
    recentTransactions: [],
  };

  const normalVm = toSumiStoreWalletViewModel(normalDto);
  assert.equal(normalVm.configured, true);
  assert.equal(normalVm.hasData, true);
  assert.equal(normalVm.statusLabel, 'Hoạt động');
  assert.equal(normalVm.statusTone, 'success');
  assert.equal(normalVm.isPrimaryZero, false);
  assert.equal(normalVm.threshold?.isBelowThreshold, false);
  assert.equal(normalVm.threshold?.thresholdVnd, 100000);

  // Exact zero balance with custom threshold (e.g. 500,000 VND)
  const zeroDto: CatalogWalletDto = {
    ...normalDto,
    supplierBalanceVnd: 0,
    lowBalanceThresholdVnd: 500000,
    isLowBalance: true,
  };
  const zeroVm = toSumiStoreWalletViewModel(zeroDto);
  assert.equal(zeroVm.isPrimaryZero, true);
  assert.equal(zeroVm.statusLabel, 'Hết số dư');
  assert.equal(zeroVm.statusTone, 'danger');
  assert.equal(zeroVm.threshold?.isBelowThreshold, true);
  assert.equal(zeroVm.threshold?.thresholdVnd, 500000);

  // Low balance (positive but below threshold)
  const lowDto: CatalogWalletDto = {
    ...normalDto,
    supplierBalanceVnd: 83774,
    lowBalanceThresholdVnd: 100000,
    isLowBalance: true,
  };
  const lowVm = toSumiStoreWalletViewModel(lowDto);
  assert.equal(lowVm.isPrimaryZero, false);
  assert.equal(lowVm.statusLabel, 'Sắp hết tiền');
  assert.equal(lowVm.statusTone, 'warning');
  assert.equal(lowVm.threshold?.isBelowThreshold, true);

  // Stale retention with error
  const staleDto: CatalogWalletDto = {
    ...lowDto,
    lastErrorCode: 'SUPPLIER_TIMEOUT',
  };
  const staleVm = toSumiStoreWalletViewModel(staleDto);
  assert.equal(staleVm.hasData, true);
  assert.equal(staleVm.isStale, true);
  assert.equal(staleVm.statusLabel, 'Dữ liệu cũ');
  assert.equal(staleVm.statusTone, 'warning');
  assert.notEqual(staleVm.primaryAmountFormatted, null);
  assert.ok(staleVm.errorMessage);
});

test('supplierWalletView legacy projection maintains contract compatibility', () => {
  const dto: CatalogWalletDto = {
    configured: true,
    supplierBalanceVnd: 150000,
    supplierBalanceCheckedAt: '2026-11-16T10:00:00.000Z',
    lowBalanceThresholdVnd: 100000,
    isLowBalance: false,
    freshness: 'FRESH',
    lastErrorCode: null,
    recentTransactions: [],
  };
  const legacy = supplierWalletView(dto);
  assert.equal(legacy.supplierBalanceVnd, 150000);
  assert.equal(legacy.lowBalanceThresholdVnd, 100000);
  assert.equal(legacy.balanceFreshness, 'fresh');
});
