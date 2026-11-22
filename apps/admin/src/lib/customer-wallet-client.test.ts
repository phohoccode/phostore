import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatVnd,
  generateTopupIdempotencyKey,
  getWalletErrorMessage,
  getTopupStatusMeta,
  getLedgerOperationMeta,
  CustomerWalletApiError,
  fetchCustomerWallet,
  fetchCustomerWalletTransactions,
  createCustomerWalletTopup,
  fetchCustomerWalletTopupStatus,
} from './customer-wallet-client.js';

describe('customer-wallet-client', () => {
  it('formats integer VND correctly in vi-VN locale', () => {
    assert.match(formatVnd(0), /0.*₫/);
    assert.match(formatVnd(250000), /250\.000.*₫/);
    assert.match(formatVnd(1000000), /1\.000\.000.*₫/);
    assert.equal(formatVnd(NaN), '0 ₫');
  });

  it('generates compliant idempotency keys', () => {
    for (let i = 0; i < 20; i++) {
      const key = generateTopupIdempotencyKey();
      assert.ok(key.length >= 8 && key.length <= 64, `Length ${key.length} is within [8, 64]`);
      assert.match(key, /^[A-Za-z0-9_-]{8,64}$/, `Key ${key} matches pattern`);
      assert.ok(key.startsWith('top_'));
    }
  });

  it('maps wallet error codes to clear Vietnamese messages', () => {
    assert.match(getWalletErrorMessage('WALLET_DISABLED'), /chưa được kích hoạt/);
    assert.match(getWalletErrorMessage('INSUFFICIENT_BALANCE'), /không đủ/);
    assert.match(getWalletErrorMessage('INVALID_TOPUP_AMOUNT'), /10\.000/);
    assert.match(getWalletErrorMessage('INVALID_TOPUP_REQUEST'), /không hợp lệ/);
    assert.match(getWalletErrorMessage('TOPUP_NOT_FOUND'), /Không tìm thấy/);
    assert.match(getWalletErrorMessage('CUSTOMER_AUTH_REQUIRED'), /đăng nhập/);
    assert.match(getWalletErrorMessage('CUSTOMER_CSRF_INVALID'), /Phiên làm việc/);
    assert.match(getWalletErrorMessage('PAYMENT_RECONCILIATION_REQUIRED'), /đối soát/);
  });

  it('returns correct status meta for top-up states', () => {
    assert.equal(getTopupStatusMeta('PAID_CREDITED').tone, 'emerald');
    assert.equal(getTopupStatusMeta('PENDING').tone, 'amber');
    assert.equal(getTopupStatusMeta('CREATED').tone, 'amber');
    assert.equal(getTopupStatusMeta('RECONCILIATION_REQUIRED').tone, 'rose');
    assert.equal(getTopupStatusMeta('EXPIRED').tone, 'slate');
    assert.equal(getTopupStatusMeta('FAILED').tone, 'rose');
  });

  it('returns correct ledger operation meta', () => {
    const topup = getLedgerOperationMeta('TOPUP_CREDIT', 'CREDIT');
    assert.equal(topup.isCredit, true);
    assert.match(topup.label, /Nạp tiền/);

    const payment = getLedgerOperationMeta('WALLET_PAYMENT', 'DEBIT');
    assert.equal(payment.isCredit, false);
    assert.match(payment.label, /Thanh toán/);

    const refund = getLedgerOperationMeta('WALLET_REFUND', 'CREDIT');
    assert.equal(refund.isCredit, true);
    assert.match(refund.label, /Hoàn tiền/);
  });

  it('fetches customer wallet balance successfully', async () => {
    const originalFetch = global.fetch;
    try {
      global.fetch = async () =>
        new Response(
          JSON.stringify({
            data: {
              customerId: 'cust-123',
              currency: 'VND',
              availableBalanceVnd: 500000,
              updatedAt: '2026-11-22T10:00:00Z',
            },
            requestId: 'req-1',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );

      const res = await fetchCustomerWallet();
      assert.equal(res.customerId, 'cust-123');
      assert.equal(res.availableBalanceVnd, 500000);
      assert.equal(res.currency, 'VND');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('throws CustomerWalletApiError on API error envelope', async () => {
    const originalFetch = global.fetch;
    try {
      global.fetch = async () =>
        new Response(
          JSON.stringify({
            error: { code: 'WALLET_DISABLED' },
            requestId: 'req-err',
          }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        );

      await assert.rejects(
        () => fetchCustomerWallet(),
        (err: unknown) => {
          assert.ok(err instanceof CustomerWalletApiError);
          assert.equal(err.code, 'WALLET_DISABLED');
          assert.equal(err.status, 503);
          assert.equal(err.requestId, 'req-err');
          return true;
        },
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('creates wallet top-up intent successfully', async () => {
    const originalFetch = global.fetch;
    try {
      global.fetch = async (_url, init) => {
        const body = JSON.parse(init?.body as string);
        assert.equal(body.amountVnd, 200000);
        assert.ok(body.idempotencyKey);
        return new Response(
          JSON.stringify({
            data: {
              id: 'topup-uuid-1',
              amountVnd: 200000,
              currency: 'VND',
              status: 'PENDING',
              payosOrderCode: 123456,
              qrPayload: '000201010212...',
              checkoutUrl: 'https://pay.payos.vn/web/123456',
              expiresAt: '2026-11-22T10:15:00Z',
              createdAt: '2026-11-22T10:00:00Z',
            },
            requestId: 'req-topup-1',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      };

      const res = await createCustomerWalletTopup(
        { amountVnd: 200000, idempotencyKey: 'top_12345678_abcd' },
        'csrf-test',
      );
      assert.equal(res.id, 'topup-uuid-1');
      assert.equal(res.amountVnd, 200000);
      assert.equal(res.status, 'PENDING');
      assert.equal(res.payosOrderCode, 123456);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
