import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogWalletDto, CanbosoWalletSnapshot } from '@sumistore/contracts';
import {
  toSumiStoreWalletViewModel,
  toCanbosoWalletViewModel,
} from './supplier-wallet';
import { formatCurrencyVnd } from './formatters';
import { createWalletReadGate } from './wallet-read';
import { errorFromResponse } from './admin-feedback';
import { AdminAuthRequiredError, AdminApiError } from './admin-errors';

test('1. SumiStore: handles balance 0, low balance, and custom configured threshold', () => {
  const customThresholdDto: CatalogWalletDto = {
    configured: true,
    supplierBalanceVnd: 0,
    supplierBalanceCheckedAt: '2026-11-16T15:00:00.000Z',
    lowBalanceThresholdVnd: 500000, // Non-default threshold
    isLowBalance: true,
    freshness: 'FRESH',
    lastErrorCode: null,
    recentTransactions: [],
  };

  const vm = toSumiStoreWalletViewModel(customThresholdDto);
  assert.equal(vm.isPrimaryZero, true);
  assert.equal(vm.primaryAmountFormatted, formatCurrencyVnd(0));
  assert.equal(vm.statusLabel, 'Hết số dư');
  assert.equal(vm.statusTone, 'danger');
  assert.equal(vm.threshold?.thresholdVnd, 500000);
  assert.equal(vm.threshold?.isBelowThreshold, true);
  assert.equal(vm.threshold?.formattedThreshold, formatCurrencyVnd(500000));
});

test('2. CanBoSo: handles missing snapshot without fabricating data or healthy badge', () => {
  const missingSnapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: null,
    last_attempt_at: '2026-11-16T15:00:00.000Z',
    is_stale: true,
    error_code: 'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
    configured: true,
    data: null,
  };

  const vm = toCanbosoWalletViewModel(missingSnapshot);
  assert.equal(vm.hasData, false);
  assert.equal(vm.primaryAmountFormatted, null);
  assert.equal(vm.statusLabel, 'Chưa có bản ghi');
  assert.equal(vm.statusTone, 'neutral');
  assert.notEqual(vm.statusTone, 'success');
  assert.equal(vm.assets.length, 0);
  assert.equal(vm.threshold, null);
});

test('3. CanBoSo: handles primary balance only without breakdown as valid complete response', () => {
  const primaryOnlySnapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T15:00:00.000Z',
    last_attempt_at: '2026-11-16T15:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    data: {
      supplierId: 'canboso',
      money: { amount: '125.75', currency: 'USD' },
      updatedAt: '2026-11-16T14:55:00.000Z',
    },
  };

  const vm = toCanbosoWalletViewModel(primaryOnlySnapshot);
  assert.equal(vm.hasData, true);
  assert.equal(vm.primaryAmountFormatted, '125,75 USD');
  assert.equal(vm.statusLabel, 'Hoạt động');
  assert.equal(vm.statusTone, 'success');
  assert.equal(vm.assets.length, 0); // No extra assets
  assert.equal(vm.usdRateInfo, null); // No USD rate
});

test('4. Decimal string precision: preserves > 53-bit integers and 18 decimal places verbatim', () => {
  const extremeSnapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T15:00:00.000Z',
    last_attempt_at: '2026-11-16T15:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    data: {
      supplierId: 'canboso',
      money: { amount: '9007199254740993.123456789123456789', currency: 'SPECIAL_TOKEN' },
      balanceVnd: '0',
      usdtBalance: '0.000000000000000001',
      updatedAt: null,
    },
  };

  const vm = toCanbosoWalletViewModel(extremeSnapshot);
  assert.equal(
    vm.primaryAmountFormatted,
    '9.007.199.254.740.993,123456789123456789 SPECIAL_TOKEN',
  );
  assert.equal(vm.assets[0].displayValue, '0 ₫');
  assert.equal(vm.assets[1].displayValue, '0,000000000000000001 USDT');
});

test('5. CanBoSo: primary 0 does NOT mark entire wallet empty when other assets have positive balance', () => {
  const zeroPrimarySnapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T15:00:00.000Z',
    last_attempt_at: '2026-11-16T15:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    data: {
      supplierId: 'canboso',
      money: { amount: '0', currency: 'USD' },
      balanceVnd: '1000000',
      usdtBalance: '50.25',
      updatedAt: null,
    },
  };

  const vm = toCanbosoWalletViewModel(zeroPrimarySnapshot);
  assert.equal(vm.isPrimaryZero, true);
  assert.equal(vm.primaryAmountFormatted, '0 USD');
  assert.equal(vm.assets.length, 2);
  assert.equal(vm.assets[0].displayValue, '1.000.000 ₫');
  assert.equal(vm.assets[1].displayValue, '50,25 USDT');
});

test('6. Stale retention: failed refresh preserves last-known good snapshot and labels stale', () => {
  const priorSnapshot: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T14:00:00.000Z',
    last_attempt_at: '2026-11-16T14:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    data: {
      supplierId: 'canboso',
      money: { amount: '500.00', currency: 'USD' },
      balanceVnd: '12000000',
      updatedAt: null,
    },
  };

  // When a refresh fails, the existing snapshot is kept and an errorNote is passed
  const vmAfterFailedRefresh = toCanbosoWalletViewModel(
    priorSnapshot,
    'CanBoSo đang giới hạn tần suất. Hãy chờ cooldown rồi thử lại.',
  );

  assert.equal(vmAfterFailedRefresh.hasData, true);
  assert.equal(vmAfterFailedRefresh.primaryAmountFormatted, '500,00 USD');
  assert.equal(vmAfterFailedRefresh.isStale, true);
  assert.equal(vmAfterFailedRefresh.statusLabel, 'Dữ liệu cũ');
  assert.equal(vmAfterFailedRefresh.statusTone, 'warning');
  assert.ok(vmAfterFailedRefresh.errorMessage?.includes('giới hạn tần suất'));
});

test('7. Auth separation: CANBOSO_AUTH_FAILED is HTTP 503 and does NOT trigger Admin session logout', () => {
  const supplierAuthErr = errorFromResponse(
    { error: { code: 'CANBOSO_AUTH_FAILED' } },
    503,
    'req-123',
  );

  assert.ok(supplierAuthErr instanceof AdminApiError);
  assert.equal(supplierAuthErr instanceof AdminAuthRequiredError, false);
  assert.equal(supplierAuthErr.statusCode, 503);
  assert.equal(supplierAuthErr.code, 'CANBOSO_AUTH_FAILED');

  // Verify Admin session auth error is distinct (HTTP 401)
  const sessionAuthErr = errorFromResponse(
    { error: { code: 'ADMIN_AUTH_REQUIRED' } },
    401,
    'req-456',
  );
  assert.ok(sessionAuthErr instanceof AdminAuthRequiredError);
  assert.equal(sessionAuthErr.statusCode, 401);
});

test('8. Cooldown uses real metadata: retryAfterSeconds and refreshAvailableAt', () => {
  const rateLimitErr = errorFromResponse(
    { error: { code: 'CANBOSO_RATE_LIMITED', retryAfterSeconds: 45 } },
    429,
    'req-789',
  );

  assert.equal(rateLimitErr.statusCode, 429);
  assert.equal(rateLimitErr.retryAfterSeconds, 45);

  const snapshotWithCooldown: CanbosoWalletSnapshot = {
    supplier_id: 'canboso',
    fetched_at: '2026-11-16T15:00:00.000Z',
    last_attempt_at: '2026-11-16T15:00:00.000Z',
    is_stale: false,
    error_code: null,
    configured: true,
    refresh_available_at: '2026-11-16T15:01:00.000Z',
    data: null,
  };

  const vm = toCanbosoWalletViewModel(snapshotWithCooldown);
  assert.equal(vm.refreshAvailableAt, '2026-11-16T15:01:00.000Z');
});

test('9. Request coordination: older background GET cannot overwrite newer refresh result', () => {
  const gate = createWalletReadGate();

  // Background poll starts
  const bgToken = gate.start(true);
  assert.notEqual(bgToken, null);

  // User triggers manual foreground refresh
  const fgToken = gate.start(false);
  assert.notEqual(fgToken, null);

  // Background poll returns later: it is now superseded
  assert.equal(gate.isCurrent(bgToken!), false);
  // Foreground refresh is current
  assert.equal(gate.isCurrent(fgToken!), true);

  gate.finish(fgToken!);
});

test('10. Independent cards: SumiStore and CanBoSo gates operate completely independently', () => {
  const sumiGate = createWalletReadGate();
  const canbosoGate = createWalletReadGate();

  const sumiToken = sumiGate.start(false);
  const canbosoToken = canbosoGate.start(false);

  assert.equal(sumiGate.isCurrent(sumiToken!), true);
  assert.equal(canbosoGate.isCurrent(canbosoToken!), true);

  sumiGate.finish(sumiToken!);
  assert.equal(canbosoGate.isCurrent(canbosoToken!), true);
  canbosoGate.finish(canbosoToken!);
});
