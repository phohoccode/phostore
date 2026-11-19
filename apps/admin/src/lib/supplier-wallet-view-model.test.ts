import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogWalletDto, CanbosoWalletSnapshot, VuaviaReadSnapshot } from '@sumistore/contracts';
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

test('toCanbosoWalletViewModel preserves extreme precision, zeroes and arbitrary units', () => {
  const snapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T12:00:00.000Z',
    last_attempt_at: '2026-11-16T12:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    refresh_available_at: null,
    data: {
      supplierId: 'canboso',
      money: { amount: '9007199254740993.123456789123456789', currency: 'CREDIT_TOKEN' },
      balanceVnd: '0',
      balanceUsd: '25.50',
      usdtBalance: '0.000000000000000001',
      usdRate: '25450.50',
      updatedAt: '2026-11-16T11:59:00.000Z',
    },
  };

  const vm = toCanbosoWalletViewModel(snapshot);
  assert.equal(vm.configured, true);
  assert.equal(vm.hasData, true);
  assert.equal(vm.statusLabel, 'Hoạt động');
  assert.equal(vm.statusTone, 'success');
  assert.equal(vm.primaryAmountFormatted, '9.007.199.254.740.993,123456789123456789 CREDIT_TOKEN');
  assert.equal(vm.isPrimaryZero, false);

  // Check asset breakdown
  assert.equal(vm.assets.length, 3);
  assert.equal(vm.assets[0].key, 'vnd');
  assert.equal(vm.assets[0].displayValue, '0 ₫');
  assert.equal(vm.assets[1].key, 'usd');
  assert.equal(vm.assets[1].displayValue, '$25,50');
  assert.equal(vm.assets[2].key, 'usdt');
  assert.equal(vm.assets[2].displayValue, '0,000000000000000001 USDT');

  // Check USD Rate
  assert.ok(vm.usdRateInfo);
  assert.equal(vm.usdRateInfo?.rateFormatted, '1 USD = 25.450,50 ₫');

  // CanBoSo must NOT have a threshold or external portal URL
  assert.equal(vm.threshold, null);
  assert.equal(vm.externalUrl, null);
});

test('toCanbosoWalletViewModel handles zero primary with positive assets without marking entire wallet empty', () => {
  const snapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T12:00:00.000Z',
    last_attempt_at: '2026-11-16T12:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    data: {
      supplierId: 'canboso',
      money: { amount: '0', currency: 'USD' },
      balanceVnd: '500000',
      usdtBalance: '10.50',
      updatedAt: null,
    },
  };

  const vm = toCanbosoWalletViewModel(snapshot);
  assert.equal(vm.isPrimaryZero, true);
  assert.equal(vm.primaryAmountFormatted, '0 USD');
  // Secondary assets remain available!
  assert.equal(vm.assets.length, 2);
  assert.equal(vm.assets[0].displayValue, '500.000 ₫');
  assert.equal(vm.assets[1].displayValue, '10,50 USDT');
});

test('toCanbosoWalletViewModel handles missing snapshot, auth error 503 and rate limit 429', () => {
  // Missing snapshot
  const missingSnapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: null,
    last_attempt_at: '2026-11-16T12:00:00.000Z',
    is_stale: true,
    error_code: 'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
    configured: true,
    data: null,
  };
  const missingVm = toCanbosoWalletViewModel(missingSnapshot);
  assert.equal(missingVm.configured, true);
  assert.equal(missingVm.hasData, false);
  assert.equal(missingVm.statusLabel, 'Chưa có bản ghi');
  assert.equal(missingVm.statusTone, 'neutral');

  // Auth error 503
  const authSnapshot: CanbosoWalletSnapshot = {
    ...missingSnapshot,
    error_code: 'CANBOSO_AUTH_FAILED',
  };
  const authVm = toCanbosoWalletViewModel(authSnapshot);
  assert.equal(authVm.isAuthError, true);
  assert.equal(authVm.statusLabel, 'Lỗi xác thực');
  assert.equal(authVm.statusTone, 'danger');
  assert.ok(authVm.errorMessage?.includes('HTTP 503'));

  // Rate limit 429
  const rateLimitSnapshot: CanbosoWalletSnapshot = {
    ...missingSnapshot,
    error_code: 'CANBOSO_RATE_LIMITED',
  };
  const rateLimitVm = toCanbosoWalletViewModel(rateLimitSnapshot);
  assert.equal(rateLimitVm.isRateLimited, true);
  assert.equal(rateLimitVm.statusLabel, 'Giới hạn tần suất');
  assert.equal(rateLimitVm.statusTone, 'warning');
});

test('toCanbosoWalletViewModel evaluates multi-currency low-balance threshold correctly', () => {
  // Case 1: CanBoSo VND below default 100k threshold
  const lowVndSnapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T12:00:00.000Z',
    last_attempt_at: '2026-11-16T12:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    data: {
      supplierId: 'canboso',
      money: { amount: '45000', currency: 'VND' },
      updatedAt: null,
    },
  };
  const lowVndVm = toCanbosoWalletViewModel(lowVndSnapshot);
  assert.equal(lowVndVm.statusLabel, 'Sắp hết tiền');
  assert.equal(lowVndVm.statusTone, 'warning');
  assert.equal(lowVndVm.threshold?.isBelowThreshold, true);
  assert.equal(lowVndVm.threshold?.thresholdCurrency, 'VND');
  assert.equal(lowVndVm.threshold?.formattedThreshold, formatCurrencyVnd(100000));

  // Case 2: CanBoSo VND above threshold
  const okVndSnapshot: CanbosoWalletSnapshot = {
    ...lowVndSnapshot,
    data: {
      supplierId: 'canboso',
      money: { amount: '500000', currency: 'VND' },
      updatedAt: null,
    },
  };
  const okVndVm = toCanbosoWalletViewModel(okVndSnapshot);
  assert.equal(okVndVm.statusLabel, 'Hoạt động');
  assert.equal(okVndVm.statusTone, 'success');
  assert.equal(okVndVm.threshold?.isBelowThreshold, false);

  // Case 3: CanBoSo USDT below default 5 USDT threshold
  const lowUsdtSnapshot: CanbosoWalletSnapshot = {
    ...lowVndSnapshot,
    data: {
      supplierId: 'canboso',
      money: { amount: '2.50', currency: 'USDT' },
      updatedAt: null,
    },
  };
  const lowUsdtVm = toCanbosoWalletViewModel(lowUsdtSnapshot);
  assert.equal(lowUsdtVm.statusLabel, 'Sắp hết tiền');
  assert.equal(lowUsdtVm.statusTone, 'warning');
  assert.equal(lowUsdtVm.threshold?.isBelowThreshold, true);
  assert.equal(lowUsdtVm.threshold?.thresholdCurrency, 'USDT');
  assert.equal(lowUsdtVm.threshold?.formattedThreshold, '5 USDT');

  // Case 4: Custom threshold options
  const customVm = toCanbosoWalletViewModel(okVndSnapshot, null, { thresholdVnd: 1_000_000 });
  assert.equal(customVm.threshold?.isBelowThreshold, true);
  assert.equal(customVm.threshold?.formattedThreshold, formatCurrencyVnd(1_000_000));
  assert.equal(customVm.statusLabel, 'Sắp hết tiền');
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

test('toVuaviaWalletViewModel handles normal balance with unverified currency correctly', () => {
  const snapshot: VuaviaReadSnapshot = {
    supplier_id: 'vuavia',
    configured: true,
    fetched_at: '2026-11-19T10:00:00.000Z',
    last_attempt_at: '2026-11-19T10:00:00.000Z',
    is_stale: false,
    error_code: null,
    data: {
      supplierId: 'vuavia',
      money: { amount: '1500000', currency: 'UNVERIFIED' },
      updatedAt: null,
    },
  };

  const vm = toVuaviaWalletViewModel(snapshot);
  assert.equal(vm.supplierId, 'vuavia');
  assert.equal(vm.supplierName, 'Vuavia');
  assert.equal(vm.configured, true);
  assert.equal(vm.hasData, true);
  assert.equal(vm.statusLabel, 'Hoạt động');
  assert.equal(vm.statusTone, 'success');
  // Raw unit formatted WITHOUT VND or ₫ symbol
  assert.equal(vm.primaryAmountFormatted, '1.500.000');
  assert.equal(vm.primaryAmountFormatted?.includes('₫'), false);
  assert.equal(vm.primaryAmountFormatted?.includes('VND'), false);
  assert.equal(vm.isPrimaryZero, false);
  assert.equal(vm.assets.length, 1);
  assert.equal(vm.assets[0].key, 'unverified-currency');
  assert.ok(vm.disclaimer.includes('UNVERIFIED'));
});

test('toVuaviaWalletViewModel handles zero balance and unconfigured state', () => {
  const zeroSnapshot: VuaviaReadSnapshot = {
    supplier_id: 'vuavia',
    configured: true,
    fetched_at: '2026-11-19T10:00:00.000Z',
    last_attempt_at: '2026-11-19T10:00:00.000Z',
    is_stale: false,
    error_code: null,
    data: {
      supplierId: 'vuavia',
      money: { amount: '0', currency: 'UNVERIFIED' },
      updatedAt: null,
    },
  };
  const zeroVm = toVuaviaWalletViewModel(zeroSnapshot);
  assert.equal(zeroVm.hasData, true);
  assert.equal(zeroVm.isPrimaryZero, true);
  assert.equal(zeroVm.statusLabel, 'Hết số dư');
  assert.equal(zeroVm.statusTone, 'danger');

  // Unconfigured state
  const unconfiguredSnapshot: VuaviaReadSnapshot = {
    supplier_id: 'vuavia',
    configured: false,
    fetched_at: null,
    last_attempt_at: null,
    is_stale: false,
    error_code: 'VUAVIA_NOT_CONFIGURED',
    data: null,
  };
  const unconfiguredVm = toVuaviaWalletViewModel(unconfiguredSnapshot);
  assert.equal(unconfiguredVm.configured, false);
  assert.equal(unconfiguredVm.statusLabel, 'Chưa cấu hình');
  assert.equal(unconfiguredVm.statusTone, 'neutral');
});

test('Vuavia confirmed VND formats balance, zero and stale amounts and exposes refresh cooldown', () => {
  const snapshot: VuaviaReadSnapshot = {
    supplier_id: 'vuavia', configured: true,
    fetched_at: '2026-11-19T10:00:01.000Z',
    last_attempt_at: '2026-11-19T10:00:00.000Z',
    is_stale: false, error_code: null,
    data: { money: { amount: '1500000', currency: 'VND' } },
  };
  const vm = toVuaviaWalletViewModel(snapshot);
  assert.equal(vm.primaryAmountFormatted, '1.500.000 ₫');
  assert.equal(vm.primaryCurrency, 'VND');
  assert.equal(vm.primaryAmountLabel, 'Số dư khả dụng (VND)');
  assert.equal(vm.assets[0].displayValue, 'VND');
  assert.equal(vm.statusLabel, 'Hoạt động');
  assert.doesNotMatch(vm.disclaimer, /UNVERIFIED/);
  assert.equal(vm.refreshAvailableAt, '2026-11-19T10:01:00.000Z');
  const zero = toVuaviaWalletViewModel({ ...snapshot, data: { money: { amount: '0', currency: 'VND' } } });
  assert.equal(zero.primaryAmountFormatted, '0 ₫');
  assert.equal(zero.statusLabel, 'Hết số dư');
  const stale = toVuaviaWalletViewModel({ ...snapshot, is_stale: true, error_code: 'VUAVIA_TIMEOUT' });
  assert.equal(stale.primaryAmountFormatted, '1.500.000 ₫');
  assert.equal(stale.statusLabel, 'Dữ liệu cũ');
});

test('toVuaviaWalletViewModel handles auth errors, rate limits and stale retention', () => {
  // Auth error
  const authErrSnapshot: VuaviaReadSnapshot = {
    supplier_id: 'vuavia',
    configured: true,
    fetched_at: null,
    last_attempt_at: '2026-11-19T10:00:00.000Z',
    is_stale: true,
    error_code: 'VUAVIA_AUTH_FAILED',
    data: null,
  };
  const authVm = toVuaviaWalletViewModel(authErrSnapshot);
  assert.equal(authVm.isAuthError, true);
  assert.equal(authVm.statusLabel, 'Lỗi xác thực');
  assert.equal(authVm.statusTone, 'danger');

  // Rate limit
  const rateLimitSnapshot: VuaviaReadSnapshot = {
    supplier_id: 'vuavia',
    configured: true,
    fetched_at: null,
    last_attempt_at: '2026-11-19T10:00:00.000Z',
    is_stale: true,
    error_code: 'VUAVIA_RATE_LIMITED',
    data: null,
  };
  const rateVm = toVuaviaWalletViewModel(rateLimitSnapshot);
  assert.equal(rateVm.isRateLimited, true);
  assert.equal(rateVm.statusLabel, 'Giới hạn tần suất');
  assert.equal(rateVm.statusTone, 'warning');

  // Stale retention with prior data
  const staleSnapshot: VuaviaReadSnapshot = {
    supplier_id: 'vuavia',
    configured: true,
    fetched_at: '2026-11-19T09:00:00.000Z',
    last_attempt_at: '2026-11-19T10:00:00.000Z',
    is_stale: true,
    error_code: 'SUPPLIER_TIMEOUT',
    data: {
      supplierId: 'vuavia',
      money: { amount: '750000', currency: 'UNVERIFIED' },
      updatedAt: null,
    },
  };
  const staleVm = toVuaviaWalletViewModel(staleSnapshot);
  assert.equal(staleVm.hasData, true);
  assert.equal(staleVm.isStale, true);
  assert.equal(staleVm.statusLabel, 'Dữ liệu cũ');
  assert.equal(staleVm.statusTone, 'warning');
  assert.equal(staleVm.primaryAmountFormatted, '750.000');
});
