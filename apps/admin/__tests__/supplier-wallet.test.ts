import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CatalogWalletDto } from '@sumistore/contracts';
import { WalletBalanceCard } from '../src/components/WalletBalanceCard';
import { supplierWalletView } from '../src/lib/supplier-wallet';
import { LiveAdminDataProvider } from '../src/lib/admin-data-provider';

const dto: CatalogWalletDto = {
  supplierBalanceVnd: 0, supplierBalanceCheckedAt: '2026-11-07T00:00:00.000Z',
  lowBalanceThresholdVnd: 100000, isLowBalance: true, freshness: 'FRESH',
  lastErrorCode: null, recentTransactions: [],
};
const render = (value: CatalogWalletDto, isRefreshing = false) => renderToStaticMarkup(
  React.createElement(WalletBalanceCard, { wallet: supplierWalletView(value), isRefreshing }),
);
test('verified zero renders money, fresh badge and ICT timestamp; unknown stays null', () => {
  const zero = render(dto);
  assert.match(zero, /0\s*₫/);
  assert.match(zero, /Số dư mới nhất/);
  assert.match(zero, /07:00:00/);
  assert.match(zero, /Sắp hết tiền/);
  assert.doesNotMatch(zero, /Chưa xác minh/);
  const unknown = { ...dto, supplierBalanceVnd: null, supplierBalanceCheckedAt: null, isLowBalance: null, freshness: 'UNKNOWN' as const };
  assert.equal(supplierWalletView(unknown).isLowBalance, null);
  const html = render(unknown);
  assert.match(html, /Chưa xác minh/);
  assert.doesNotMatch(html, /Sắp hết tiền/);
});
test('positive balance, stale error and loading are honest without dropping verified amount', () => {
  const positive = render({ ...dto, supplierBalanceVnd: 150000, isLowBalance: false });
  assert.match(positive, /150\.000\s*₫/);
  assert.doesNotMatch(positive, /Sắp hết tiền/);
  const failed = render({ ...dto, freshness: 'STALE', lastErrorCode: 'SUPPLIER_HTTP_500' });
  assert.match(failed, /0\s*₫/);
  assert.match(failed, /Dữ liệu cũ/);
  assert.match(failed, /role="alert"/);
  assert.doesNotMatch(failed, /SUPPLIER_HTTP_500/);
  assert.match(render(dto, true), /Đang kiểm tra/);
  assert.match(render(dto, true), /disabled=""/);
});
test('refresh provider sends one POST with CSRF and no-store, never retries a failure', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls++;
    assert.equal(input, '/api/admin/supplier/wallet/refresh');
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('x-csrf-token'), 'synthetic-csrf');
    assert.equal(new Headers(init?.headers).get('authorization'), null);
    assert.equal(init?.cache, 'no-store');
    return Response.json({ error: { code: 'SUPPLIER_HTTP_500' }, requestId: 'safe-id' }, { status: 502 });
  };
  try {
    const provider = new LiveAdminDataProvider('synthetic-csrf');
    await assert.rejects(provider.refreshSupplierWallet());
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});
