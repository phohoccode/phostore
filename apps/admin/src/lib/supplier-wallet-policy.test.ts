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
  createSupplierWalletViewModel,
} from './supplier-wallet';

const at = '2026-11-20T01:00:00Z';
function canboso(amount = '50000', currency = 'VND'): CanbosoWalletSnapshot {
  return {
    supplier_id: 'canboso',
    configured: true,
    fetched_at: at,
    last_attempt_at: at,
    is_stale: false,
    error_code: null,
    data: { supplierId: 'canboso', money: { amount, currency }, updatedAt: at },
  };
}
function vuavia(amount: unknown = '50000', currency = 'VND'): VuaviaReadSnapshot {
  return {
    supplier_id: 'vuavia',
    configured: true,
    fetched_at: at,
    last_attempt_at: at,
    is_stale: false,
    error_code: null,
    data: { money: { amount, currency } },
  };
}

test('all three wallets share VND status, threshold boundary and stale/error precedence', () => {
  const sumi: CatalogWalletDto = {
    supplierBalanceVnd: 50000,
    supplierBalanceCheckedAt: at,
    lowBalanceThresholdVnd: 100000,
    isLowBalance: false,
    freshness: 'FRESH',
    lastErrorCode: null,
    recentTransactions: [],
  };
  const adapters = [
    (amount: string, stale = false, error: string | null = null, configured = true) =>
      toSumiStoreWalletViewModel({
        ...sumi,
        supplierBalanceVnd: Number(amount),
        configured,
        freshness: stale ? 'STALE' : 'FRESH',
        lastErrorCode: error,
      }),
    (amount: string, stale = false, error: string | null = null, configured = true) =>
      toCanbosoWalletViewModel(
        { ...canboso(amount), configured, is_stale: stale, error_code: error },
        null,
        { thresholdVnd: 100000 },
      ),
    (amount: string, stale = false, error: string | null = null, configured = true) =>
      toVuaviaWalletViewModel(
        { ...vuavia(amount), configured, is_stale: stale, error_code: error },
        null,
        { thresholdVnd: 100000 },
      ),
  ];
  for (const build of adapters) {
    assert.equal(build('50000').statusLabel, 'Sắp hết tiền');
    assert.equal(build('100000').statusLabel, 'Hoạt động');
    assert.equal(build('100000').isReady, true);
    assert.equal(build('100000', true).isReady, false);
    assert.equal(build('100000', false, 'SUPPLIER_TIMEOUT').isReady, false);
    assert.equal(build('100000', false, null, false).isReady, false);
    assert.equal(build('0').isReady, false);
    assert.equal(build('50000').isReady, false);
    assert.equal(build('0').statusLabel, 'Hết số dư');
    assert.equal(build('0', true).statusLabel, 'Dữ liệu cũ');
    const failed = build('50000', false, 'SUPPLIER_TIMEOUT');
    assert.equal(failed.primaryAmountFormatted, '50.000 ₫');
    assert.equal(failed.statusLabel, 'Dữ liệu cũ');
    assert.equal(failed.isStale, true);
    const disabled = build('50000', false, null, false);
    assert.equal(disabled.statusLabel, 'Chưa cấu hình');
    assert.equal(disabled.primaryAmountFormatted, null);
    assert.equal(disabled.hasData, false);
  }
});

test('missing or malformed freshness cannot become ready and invalid cooldowns stay unavailable', () => {
  for (const fetchedAt of [null, '', 'PRIVATE_INVALID_TIMESTAMP']) {
    for (const view of [
      toCanbosoWalletViewModel({ ...canboso(), fetched_at: fetchedAt }),
      toVuaviaWalletViewModel({ ...vuavia(), fetched_at: fetchedAt }),
      toSumiStoreWalletViewModel({
        supplierBalanceVnd: 50000,
        supplierBalanceCheckedAt: fetchedAt,
        lowBalanceThresholdVnd: 0,
        freshness: 'FRESH',
        isLowBalance: false,
        lastErrorCode: null,
        recentTransactions: [],
      }),
    ]) {
      assert.equal(view.isReady, false);
      assert.equal(view.statusLabel, 'Chưa cập nhật');
      assert.equal(view.fetchedAtFormatted, null);
    }
  }
  assert.equal(
    toCanbosoWalletViewModel({ ...canboso(), refresh_available_at: 'invalid' }).refreshAvailableAt,
    null,
  );
  for (const last_attempt_at of ['invalid', '+275760-09-13T00:00:00.000Z'])
    assert.equal(
      toVuaviaWalletViewModel({ ...vuavia(), last_attempt_at }).refreshAvailableAt,
      null,
    );
  for (const data of [
    null,
    [],
    '50000',
    { balance: 50000 },
    { money: [] },
    { money: { currency: 'VND', amount: {} } },
  ]) {
    const view = toVuaviaWalletViewModel({ ...vuavia(), data });
    assert.equal(view.hasData, false);
    assert.equal(view.isReady, false);
  }
});

test('a fourth supplier uses the same VND policy without adding branches to the model', () => {
  const input = {
    supplierId: 'fourth',
    supplierName: 'Fourth',
    configured: true,
    amountVnd: '100000.0001',
    thresholdVnd: 100000,
    freshness: 'FRESH' as const,
    pending: false,
    errorCode: null,
    errorKind: null,
    fetchedAt: at,
  };
  const ready = createSupplierWalletViewModel(input);
  assert.equal(ready.isReady, true);
  assert.equal(ready.primaryAmountFormatted, '100.000,0001 ₫');
  assert.equal('assets' in ready, false);
  assert.equal('usdRateInfo' in ready, false);
  const failed = createSupplierWalletViewModel({
    ...input,
    errorCode: 'FOURTH_TIMEOUT',
    errorKind: 'failure',
  });
  assert.equal(failed.primaryAmountFormatted, ready.primaryAmountFormatted);
  assert.equal(failed.statusLabel, 'Dữ liệu cũ');
  assert.equal(failed.isReady, false);
});

test('USD/USDT never offset VND; unknown denominations stay unavailable; raw data stays intact', () => {
  for (const currency of ['USD', 'USDT', 'UNVERIFIED']) {
    for (const view of [
      toCanbosoWalletViewModel(canboso('50000', currency)),
      toVuaviaWalletViewModel(vuavia('50000', currency)),
    ]) {
      assert.equal(view.hasData, false);
      assert.equal(view.primaryAmountFormatted, null);
      assert.equal(view.isReady, false);
    }
  }
  const snapshot = canboso('9000', 'USD');
  const raw = {
    ...snapshot,
    data: { ...snapshot.data!, balanceUsd: '9000', usdtBalance: '9999', usdRate: '27000' },
  };
  const before = structuredClone(raw);
  assert.equal(toCanbosoWalletViewModel(raw).hasData, false);
  assert.equal(toCanbosoWalletViewModel(raw).primaryAmountFormatted, null);
  assert.equal(toVuaviaWalletViewModel(vuavia('50000', 'UNVERIFIED')).hasData, false);
  assert.equal(toVuaviaWalletViewModel({ ...vuavia(), data: { balance: 50000 } }).hasData, false);
  const low = toCanbosoWalletViewModel(
    { ...raw, data: { ...raw.data, balanceVnd: '0.0001' } },
    null,
    { thresholdVnd: 1 },
  );
  assert.equal(low.primaryAmountFormatted, '0,0001 ₫');
  assert.equal(low.statusLabel, 'Sắp hết tiền');
  const zero = toCanbosoWalletViewModel({ ...raw, data: { ...raw.data, balanceVnd: '0.0000' } });
  assert.equal(zero.statusLabel, 'Hết số dư');
  assert.equal(zero.isPrimaryZero, true);
  assert.deepEqual(raw, before);
});

test('VND precision survives large decimals; absent or invalid thresholds never become defaults', () => {
  const precise = '9007199254740993.123456789123456789';
  for (const view of [
    toCanbosoWalletViewModel(canboso(precise)),
    toVuaviaWalletViewModel(vuavia(precise)),
  ]) {
    assert.equal(view.primaryAmountFormatted, '9.007.199.254.740.993,123456789123456789 ₫');
    assert.equal(view.threshold, null);
  }
  for (const thresholdVnd of [-1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(toCanbosoWalletViewModel(canboso(), null, { thresholdVnd }).threshold, null);
  }
  assert.equal(
    toCanbosoWalletViewModel(canboso('999.9999'), null, { thresholdVnd: 1000 }).threshold
      ?.isBelowThreshold,
    true,
  );
  assert.equal(
    toCanbosoWalletViewModel(canboso('1000.0001'), null, { thresholdVnd: 1000 }).threshold
      ?.isBelowThreshold,
    false,
  );
  assert.equal(
    toCanbosoWalletViewModel(canboso('0'), null, { thresholdVnd: 0 }).threshold?.isBelowThreshold,
    false,
  );
  for (const amount of ['-1', 'NaN', '1e9', '', Number.MAX_SAFE_INTEGER + 1, 0.1]) {
    assert.equal(toVuaviaWalletViewModel(vuavia(amount)).hasData, false);
  }
});

test('authentication, rate limit, unknown freshness and cooldown remain distinct from healthy balance', () => {
  for (const [code, label] of [
    ['CANBOSO_AUTH_FAILED', 'Lỗi xác thực'],
    ['CANBOSO_RATE_LIMITED', 'Giới hạn tần suất'],
  ]) {
    const view = toCanbosoWalletViewModel({ ...canboso('0'), error_code: code });
    assert.equal(view.statusLabel, label);
    assert.equal(view.isStale, true);
  }
  assert.equal(
    toCanbosoWalletViewModel({
      ...canboso(),
      data: null,
      error_code: 'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
    }).statusLabel,
    'Chưa có bản ghi',
  );
  assert.equal(
    toVuaviaWalletViewModel({ ...vuavia(), error_code: 'VUAVIA_AUTH_FAILED' }).statusLabel,
    'Lỗi xác thực',
  );
  assert.equal(
    toVuaviaWalletViewModel({ ...vuavia(), error_code: 'VUAVIA_REFRESH_COOLDOWN' }).statusLabel,
    'Giới hạn tần suất',
  );
  assert.equal(
    toVuaviaWalletViewModel({ ...vuavia(), fetched_at: null }).statusLabel,
    'Chưa cập nhật',
  );
  assert.equal(toVuaviaWalletViewModel(vuavia()).refreshAvailableAt, '2026-11-20T01:01:00.000Z');
  assert.equal(toVuaviaWalletViewModel(null).statusLabel, 'Đang kiểm tra...');
  assert.equal(toVuaviaWalletViewModel(null, 'Lỗi mạng').statusLabel, 'Lỗi kết nối');
});
