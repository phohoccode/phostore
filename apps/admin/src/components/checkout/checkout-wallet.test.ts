import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCheckoutErrorMessage,
  createCheckout,
  type CreateCheckoutPayload,
} from '../../lib/checkout-client.js';

describe('checkout-wallet payment method integration', () => {
  it('maps wallet specific checkout error codes correctly', () => {
    assert.match(getCheckoutErrorMessage('INSUFFICIENT_BALANCE'), /Số dư tài khoản không đủ/);
    assert.match(getCheckoutErrorMessage('WALLET_DISABLED'), /chưa được bật/);
  });

  it('constructs checkout request with WALLET paymentMethod', async () => {
    const originalFetch = global.fetch;
    try {
      let interceptedBody: unknown = null;
      global.fetch = async (_url, init) => {
        interceptedBody = JSON.parse(init?.body as string);
        return new Response(
          JSON.stringify({
            data: {
              token: 'tok_wallet_123',
              publicCode: 'ORD_WAL_01',
              productId: 'prod_1',
              title: 'ChatGPT Plus 1 Tháng',
              unitPriceVnd: 250000,
              quantity: 1,
              amountVnd: 250000,
              expiresAt: '2026-11-22T12:00:00Z',
              status: 'PAID',
              mode: 'TEST',
              policy: 'NONE',
              paymentMethod: 'WALLET',
            },
            requestId: 'req_checkout_wal',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      };

      const payload: CreateCheckoutPayload = {
        productId: 'prod_1',
        quantity: 1,
        idempotencyKey: 'ck_wallet_test_123',
        quoteToken: 'quote_tok_abc',
        paymentMethod: 'WALLET',
      };

      const result = await createCheckout(payload, undefined, 'csrf_token_test');
      assert.equal(result.token, 'tok_wallet_123');
      assert.equal(result.status, 'PAID');
      assert.equal(result.paymentMethod, 'WALLET');
      assert.equal((interceptedBody as Record<string, unknown>).paymentMethod, 'WALLET');
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('defaults to PAYOS_QR when paymentMethod is PAYOS_QR', async () => {
    const originalFetch = global.fetch;
    try {
      let interceptedBody: unknown = null;
      global.fetch = async (_url, init) => {
        interceptedBody = JSON.parse(init?.body as string);
        return new Response(
          JSON.stringify({
            data: {
              token: 'tok_payos_123',
              publicCode: 'ORD_QR_01',
              productId: 'prod_1',
              title: 'Canva Pro 1 Năm',
              unitPriceVnd: 150000,
              quantity: 1,
              amountVnd: 150000,
              expiresAt: '2026-11-22T10:15:00Z',
              status: 'PENDING',
              mode: 'TEST',
              policy: 'NONE',
              paymentMethod: 'PAYOS_QR',
              qrPayload: '00020101...',
            },
            requestId: 'req_checkout_qr',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      };

      const payload: CreateCheckoutPayload = {
        productId: 'prod_1',
        quantity: 1,
        idempotencyKey: 'ck_qr_test_123',
        quoteToken: 'quote_tok_xyz',
        paymentMethod: 'PAYOS_QR',
      };

      const result = await createCheckout(payload);
      assert.equal(result.token, 'tok_payos_123');
      assert.equal(result.status, 'PENDING');
      assert.equal(result.paymentMethod, 'PAYOS_QR');
      assert.equal((interceptedBody as Record<string, unknown>).paymentMethod, 'PAYOS_QR');
    } finally {
      global.fetch = originalFetch;
    }
  });
});
