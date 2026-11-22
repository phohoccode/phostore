import test from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { PaymentError, type PaymentEngine } from '@sumistore/payments';
import { createApi } from './server.js';

const productId = '00000000-0000-4000-8000-000000000001';
const token = 'A'.repeat(24);

test('website checkout fails closed when its customer verifier is not configured', async () => {
  let called = false;
  const app = createApi({
    logger: pino({ level: 'silent' }),
    payments: {
      publicWebsiteCheckoutEnabled: true,
      publicWebsitePaymentEnabled: true,
      checkout: async () => {
        called = true;
      },
      websiteStatus: async () => {
        called = true;
      },
    } as unknown as PaymentEngine,
  });
  try {
    for (const input of [
      {
        method: 'POST' as const,
        url: '/checkout',
        payload: {
          productToken: `p${'A'.repeat(18)}`,
          checkoutKey: 'auth-disabled-checkout',
          quantity: 1,
        },
      },
      {
        method: 'POST' as const,
        url: '/checkout/quote',
        payload: { items: [{ productId, quantity: 1 }] },
      },
      { method: 'GET' as const, url: `/checkout/${token}` },
    ]) {
      const response = await app.inject(input);
      assert.equal(response.statusCode, 503);
      assert.equal(response.json().error.code, 'CUSTOMER_AUTH_UNAVAILABLE');
    }
    assert.equal(called, false);
  } finally {
    await app.close();
  }
});

test('website checkout routes require verified customer ownership and pass server identity', async () => {
  const calls: Array<{ operation: string; customerId: string }> = [];
  const ownerA = '00000000-0000-4000-8000-0000000000a1';
  const ownerB = '00000000-0000-4000-8000-0000000000b2';
  const payments = {
    enabled: true,
    publicWebsiteCheckoutEnabled: true,
    publicWebsitePaymentEnabled: true,
    async websiteQuote(customerId: string) {
      calls.push({ operation: 'quote', customerId });
      return {
        currency: 'VND',
        lines: [
          {
            productId,
            title: 'Fixture',
            quantity: 2,
            unitPriceVnd: 1000,
            lineTotalVnd: 2000,
            availableStock: 3,
            version: 1,
          },
        ],
        totalVnd: 2000,
        quotedAt: new Date(0).toISOString(),
        expiresAt: new Date(30_000).toISOString(),
        checkoutAllowed: true,
        checkoutBlockReason: null,
      };
    },
    async websiteCheckout(customerId: string) {
      calls.push({ operation: 'checkout', customerId });
      return { token, status: 'PENDING', amountVnd: 2000 };
    },
    async websiteStatusForCustomer(_token: string, customerId: string) {
      calls.push({ operation: 'status', customerId });
      if (customerId !== ownerA) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
      return { token, status: 'PENDING', amountVnd: 2000 };
    },
  } as unknown as PaymentEngine;
  const app = createApi({
    logger: pino({ level: 'silent' }),
    payments,
    verifyCustomer: async (request) => {
      if (request.headers.authorization === 'Bearer A')
        return { customerId: ownerA, subject: 'subject-a', email: 'a@example.test' };
      if (request.headers.authorization === 'Bearer B')
        return { customerId: ownerB, subject: 'subject-b', email: 'b@example.test' };
      return null;
    },
  });
  try {
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/checkout/quote',
          payload: { items: [{ productId, quantity: 2 }] },
        })
      ).statusCode,
      401,
    );
    const quote = await app.inject({
      method: 'POST',
      url: '/checkout/quote',
      headers: { authorization: 'Bearer A' },
      payload: { items: [{ productId: `product-${productId}`, quantity: 2 }] },
    });
    assert.equal(quote.statusCode, 200);
    assert.equal(quote.json().data.totalVnd, 2000);
    const checkout = await app.inject({
      method: 'POST',
      url: '/checkout',
      headers: { authorization: 'Bearer A' },
      payload: { productId, idempotencyKey: 'auth-checkout-1', quantity: 2 },
    });
    assert.equal(checkout.statusCode, 200);
    assert.equal(checkout.json().data.token, token);
    assert.equal(
      (await app.inject({ url: `/checkout/${token}`, headers: { authorization: 'Bearer A' } }))
        .statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ url: `/checkout/${token}`, headers: { authorization: 'Bearer B' } }))
        .statusCode,
      404,
    );
    assert.deepEqual(calls, [
      { operation: 'quote', customerId: ownerA },
      { operation: 'checkout', customerId: ownerA },
      { operation: 'status', customerId: ownerA },
      { operation: 'status', customerId: ownerB },
    ]);
  } finally {
    await app.close();
  }
});

test('supplier balance errors expose only the safe code and support URL', async () => {
  const customerId = '00000000-0000-4000-8000-0000000000a1';
  const app = createApi({
    logger: pino({ level: 'silent' }),
    payments: {
      publicWebsiteCheckoutEnabled: true,
      publicWebsitePaymentEnabled: true,
      websiteQuote: async () => {
        throw new PaymentError('SUPPLIER_BALANCE_INSUFFICIENT', 409);
      },
      websiteCheckout: async () => {
        throw new PaymentError('SUPPLIER_BALANCE_UNAVAILABLE', 503);
      },
    } as unknown as PaymentEngine,
    verifyCustomer: async () => ({
      customerId,
      subject: 'subject-a',
      email: 'a@example.test',
    }),
  });
  try {
    const quote = await app.inject({
      method: 'POST',
      url: '/checkout/quote',
      payload: { items: [{ productId, quantity: 1 }] },
    });
    assert.equal(quote.statusCode, 409);
    assert.deepEqual(quote.json().error, {
      code: 'SUPPLIER_BALANCE_INSUFFICIENT',
      message: 'Sản phẩm hiện tạm thời chưa thể thanh toán. Vui lòng liên hệ hỗ trợ.',
      supportUrl: 'https://t.me/phohoccode',
    });

    const checkout = await app.inject({
      method: 'POST',
      url: '/checkout',
      payload: { productId, idempotencyKey: 'balance-check-1', quantity: 1 },
    });
    assert.equal(checkout.statusCode, 503);
    assert.deepEqual(checkout.json().error, {
      code: 'SUPPLIER_BALANCE_UNAVAILABLE',
      message: 'Sản phẩm hiện tạm thời chưa thể thanh toán. Vui lòng liên hệ hỗ trợ.',
      supportUrl: 'https://t.me/phohoccode',
    });
  } finally {
    await app.close();
  }
});
