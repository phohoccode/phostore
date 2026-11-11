import { describe, it, expect, vi } from 'vitest';
import {
  createPerformanceTrace,
  performanceSummary,
  runWithPerformanceTrace,
} from '@sumistore/config';
import {
  LiveQrPayosAdapter,
  PayosCreateError,
  PayosWebhookVerificationError,
  SdkQrTestAdapter,
  liveSdk,
  testSdk,
  PLATFORM_POLICY,
} from './p04.js';
import { BadRequestError, ConnectionTimeoutError } from '@payos/node';
const key = 'p04-test-checksum-not-a-secret';
const body = () => ({
  code: '00',
  desc: 'success',
  success: true,
  data: {
    orderCode: 1000000000,
    amount: 25000,
    description: 'TEST_ONLY',
    accountNumber: 'TEST_NOT_ACCOUNT',
    reference: 'TEST_REFERENCE',
    transactionDateTime: '2026-11-02 00:00:00',
    currency: 'VND',
    paymentLinkId: 'test-1000000000',
    code: '00',
    desc: 'TEST_ONLY',
  },
});
describe('P04 official payOS SDK 2.0.5 offline contract', () => {
  it('LIVE transport requires signed success and never retries POST/GET on malformed/HTTP/timeout failures', async () => {
    const req = {
      orderCode: 1000000001,
      amount: 25000,
      description: 'SAFE_ORDER',
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
      expiredAt: 2000000000,
    };
    for (const mode of ['unsigned', 'bad-signature', 'json', '429', '401', 'timeout'] as const) {
      let calls = 0;
      const sdk = liveSdk({
        clientId: 'fixture',
        apiKey: 'fixture',
        checksumKey: key,
        baseURL: 'https://provider.example',
        maxRetries: 4,
        fetchImpl: async () => {
          calls++;
          if (mode === 'timeout') throw new ConnectionTimeoutError();
          if (mode === 'json') return new Response('{bad-json');
          if (mode === '429' || mode === '401') return new Response('{}', { status: Number(mode) });
          return new Response(
            JSON.stringify({
              code: '00',
              data: req,
              ...(mode === 'bad-signature' ? { signature: '0'.repeat(64) } : {}),
            }),
          );
        },
      });
      const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 4 });
      await expect(adapter.create(req)).rejects.toBeInstanceOf(PayosCreateError);
      expect(calls).toBe(1);
      await expect(adapter.get(req.orderCode)).rejects.toThrow();
      expect(calls).toBe(2);
    }
  });
  it('LIVE GET maps pending/processing/paid/cancelled/expired conservatively using signed envelopes', async () => {
    let status = 'PENDING';
    const sdk = liveSdk({
      clientId: 'fixture',
      apiKey: 'fixture',
      checksumKey: key,
      baseURL: 'https://provider.example',
      fetchImpl: async () => {
        const data = {
          id: 'link',
          orderCode: 1000000001,
          amount: 25000,
          amountPaid: status === 'PAID' ? 25000 : 0,
          amountRemaining: status === 'PAID' ? 0 : 25000,
          status,
          createdAt: '2026-11-11T00:00:00Z',
          transactions:
            status === 'PAID' ? [{ reference: 'fixture-reference', amount: 25000 }] : [],
        };
        return new Response(
          JSON.stringify({
            code: '00',
            data,
            signature: await sdk.crypto.createSignatureFromObj(data, key),
          }),
        );
      },
    });
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    for (const [remote, expected] of [
      ['PENDING', 'PENDING'],
      ['PROCESSING', 'PAYMENT_REVIEW'],
      ['PAID', 'PAID'],
      ['CANCELLED', 'CANCELED'],
      ['EXPIRED', 'EXPIRED'],
    ]) {
      status = remote!;
      expect(await adapter.get(1000000001)).toMatchObject({
        status: expected,
        linkAmount: 25000,
        linkId: 'link',
      });
    }
  });
  it('LIVE create rejects unsafe order numbers before transport and accepts the JS safe maximum', async () => {
    let calls = 0;
    const sdk = liveSdk({
      clientId: 'fixture',
      apiKey: 'fixture',
      checksumKey: key,
      baseURL: 'https://provider.example',
      fetchImpl: async (_url, init) => {
        calls++;
        const data = {
          ...JSON.parse(String(init?.body)),
          currency: 'VND',
          status: 'PENDING',
          paymentLinkId: 'link',
          checkoutUrl: 'https://provider.example/private',
          qrCode: 'PRIVATE_QR',
        };
        return new Response(
          JSON.stringify({
            code: '00',
            data,
            signature: await sdk.crypto.createSignatureFromObj(data, key),
          }),
        );
      },
    });
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    const req = {
      orderCode: 1000000001,
      amount: 25000,
      description: 'SAFE_ORDER',
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
      expiredAt: 2000000000,
    };
    for (const orderCode of [0, -1, 1.1, Number.MAX_SAFE_INTEGER + 1])
      await expect(adapter.create({ ...req, orderCode })).rejects.toMatchObject({
        stage: 'REQUEST_VALIDATION',
      });
    expect(calls).toBe(0);
    expect((await adapter.create({ ...req, orderCode: Number.MAX_SAFE_INTEGER })).orderCode).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(calls).toBe(1);
  });
  it('classifies HTTP 200/provider 231 as a business collision without treating it as success', async () => {
    const sdk = liveSdk({
      clientId: 'fixture-client',
      apiKey: 'fixture-api',
      checksumKey: key,
      baseURL: 'https://provider.example',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            code: '231',
            desc: 'Đơn thanh toán đã tồn tại',
            data: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    });
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    await expect(
      adapter.create({
        orderCode: 1000000001,
        amount: 25000,
        description: 'SAFE_ORDER',
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        expiredAt: 2000000000,
      }),
    ).rejects.toMatchObject({
      diagnostics: {
        failureCategory: 'PROVIDER_BUSINESS_REJECTED',
        providerCode: '231',
        httpStatus: 200,
        outcome: 'rejected',
        isOutcomeAmbiguous: false,
      },
    });
  });
  it('maps a PayOS business rejection into safe diagnostics without swallowing code or desc', async () => {
    const sdk = liveSdk({
      clientId: 'fixture-client',
      apiKey: 'fixture-api',
      checksumKey: key,
      baseURL: 'https://provider.example',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            code: '101',
            desc: 'Mã thanh toán không tồn tại https://private.example/pay?token=secret-token',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    });
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    await expect(
      adapter.create({
        orderCode: 1000000001,
        amount: 25000,
        description: 'SAFE_ORDER',
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        expiredAt: 2000000000,
      }),
    ).rejects.toMatchObject({
      stage: 'PROVIDER_REQUEST',
      diagnostics: {
        failureCategory: 'PROVIDER_BUSINESS_REJECTED',
        providerCode: '101',
        isOutcomeAmbiguous: false,
        outcome: 'rejected',
      },
    });
    try {
      await adapter.create({
        orderCode: 1000000001,
        amount: 25000,
        description: 'SAFE_ORDER',
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        expiredAt: 2000000000,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(PayosCreateError);
      expect(JSON.stringify(error)).not.toContain('private.example');
      expect(JSON.stringify(error)).not.toContain('secret-token');
      expect((error as PayosCreateError).diagnostics.providerDescSafe).toContain('[redacted-url]');
    }
  });

  it('preserves timeout and HTTP diagnostics and marks create outcome ambiguous only when appropriate', async () => {
    const sdk = liveSdk({
      clientId: 'fixture-client',
      apiKey: 'fixture-api',
      checksumKey: key,
      baseURL: 'https://provider.example',
      fetchImpl: async () => {
        throw new Error('transport should be replaced');
      },
    });
    const timeoutSdk = sdk.paymentRequests.create;
    sdk.paymentRequests.create = async () => {
      throw new ConnectionTimeoutError();
    };
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    await expect(
      adapter.create({
        orderCode: 1000000001,
        amount: 25000,
        description: 'SAFE_ORDER',
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        expiredAt: 2000000000,
      }),
    ).rejects.toMatchObject({
      diagnostics: {
        failureCategory: 'PROVIDER_TIMEOUT',
        isOutcomeAmbiguous: true,
        reconciliationNeeded: true,
      },
    });
    sdk.paymentRequests.create = async () => {
      throw new BadRequestError(400, {}, 'invalid request', new Headers());
    };
    await expect(
      adapter.create({
        orderCode: 1000000001,
        amount: 25000,
        description: 'SAFE_ORDER',
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        expiredAt: 2000000000,
      }),
    ).rejects.toMatchObject({
      diagnostics: {
        failureCategory: 'PROVIDER_HTTP_ERROR',
        httpStatus: 400,
        outcome: 'unknown',
        isOutcomeAmbiguous: true,
      },
    });
    sdk.paymentRequests.create = timeoutSdk;
  });
  it.each(['TEST', 'LIVE'] as const)(
    '%s webhook rejection distinguishes payload and signature without retaining sensitive input',
    async (mode) => {
      const network = vi.fn(async () => {
        throw new Error('NETWORK_FORBIDDEN');
      });
      const sdk =
        mode === 'TEST'
          ? testSdk(network, key)
          : liveSdk({
              clientId: 'fixture-client',
              apiKey: 'fixture-api',
              checksumKey: key,
              baseURL: 'https://provider.example',
              fetchImpl: network,
            });
      const adapter =
        mode === 'TEST'
          ? new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false })
          : new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
      const data = body();
      const signature = await sdk.crypto.createSignatureFromObj(data.data, key);
      await expect(
        adapter.verify({
          ...data,
          success: 'PRIVATE_VALUE',
          data: { ...data.data, amount: -1 },
          signature,
        }),
      ).rejects.toMatchObject({
        stage: 'PAYLOAD_VALIDATION',
        invalidFields: ['data.amount'],
      });
      await expect(adapter.verify({ ...data, signature: undefined })).rejects.toMatchObject({
        stage: 'PAYLOAD_VALIDATION',
        invalidFields: ['signature'],
      });
      await expect(
        adapter.verify({
          ...data,
          signature: await sdk.crypto.createSignatureFromObj(data.data, 'other-channel-checksum'),
        }),
      ).rejects.toMatchObject({ stage: 'SIGNATURE_VERIFICATION', invalidFields: [] });
      const original = sdk.webhooks.verify;
      sdk.webhooks.verify = async () => {
        throw new Error('PRIVATE_PROVIDER_ERROR');
      };
      try {
        await expect(adapter.verify({ ...data, signature })).rejects.toMatchObject({
          message: 'PAYOS_WEBHOOK_SIGNATURE_VERIFICATION_FAILED',
        });
        try {
          await adapter.verify({ ...data, signature });
        } catch (error) {
          expect(error).toBeInstanceOf(PayosWebhookVerificationError);
          expect(JSON.stringify(error)).not.toContain('PRIVATE_PROVIDER_ERROR');
          expect(error).not.toHaveProperty('cause');
        }
      } finally {
        sdk.webhooks.verify = original;
      }
      expect((await adapter.verify({ ...data, signature })).status).toBe('PAID');
      // The unsigned envelope flag never authorizes payment. Both absent and
      // non-boolean metadata still require the original signed data.
      for (const success of [undefined, null, 'true', 'false', 0, 1, false]) {
        expect((await adapter.verify({ ...data, success, signature })).status).toBe('PAID');
        await expect(
          adapter.verify({ ...data, success, signature: '0'.repeat(64) }),
        ).rejects.toMatchObject({ stage: 'SIGNATURE_VERIFICATION' });
      }
      const reviewData = { ...data.data, code: '99' };
      const reviewSignature = await sdk.crypto.createSignatureFromObj(reviewData, key);
      expect(
        (
          await adapter.verify({
            ...data,
            success: true,
            data: reviewData,
            signature: reviewSignature,
          })
        ).status,
      ).toBe('PAYMENT_REVIEW');
      expect(network).not.toHaveBeenCalled();
    },
  );
  it('verifies signed fixture using SDK, rejects tampering and unsigned samples without network', async () => {
    const network = vi.fn(async () => {
      throw new Error('NETWORK_FORBIDDEN');
    });
    const sdk = testSdk(network, key),
      adapter = new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false });
    const data = body();
    const signature = await sdk.crypto.createSignatureFromObj(data.data, key);
    expect((await adapter.verify({ ...data, signature })).status).toBe('PAID');
    await expect(
      adapter.verify({ ...data, data: { ...data.data, amount: 1 }, signature }),
    ).rejects.toThrow();
    await expect(adapter.verify({ ...data, signature: '0'.repeat(64) })).rejects.toThrow();
    await expect(adapter.verify(data)).rejects.toThrow();
    expect(network).not.toHaveBeenCalled();
  });
  it('SDK create/get/cancel calls use exact methods, signatures and bounded test transport only', async () => {
    const calls: { method: string; url: string }[] = [];
    let canceled = false;
    const transport: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ method: init?.method ?? 'GET', url });
      expect(url.startsWith('https://example.invalid/')).toBe(true);
      if (url.endsWith('/cancel')) canceled = true;
      const data = url.endsWith('/payment-requests')
        ? {
            bin: 'TEST',
            accountNumber: 'TEST',
            accountName: 'TEST',
            amount: 25000,
            description: 'TEST',
            orderCode: 1000000000,
            currency: 'VND',
            paymentLinkId: 'test-1000000000',
            status: 'PENDING',
            checkoutUrl: 'https://example.invalid/test/1000000000',
            qrCode: 'TEST_ONLY|1000000000|25000',
          }
        : {
            id: 'test-1000000000',
            orderCode: 1000000000,
            amount: 25000,
            amountPaid: 0,
            amountRemaining: 25000,
            status: canceled ? 'CANCELLED' : 'PENDING',
            createdAt: '2026-11-02T00:00:00Z',
            transactions: [],
            cancellationReason: null,
            canceledAt: null,
          };
      const signature = await sdk.crypto.createSignatureFromObj(data, key);
      return new Response(JSON.stringify({ code: '00', desc: 'success', data, signature }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const sdk = testSdk(transport, key);
    const adapter = new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false });
    const result = await adapter.create({
      orderCode: 1000000000,
      amount: 25000,
      description: 'TEST',
      returnUrl: 'https://example.invalid/return',
      cancelUrl: 'https://example.invalid/cancel',
      expiredAt: 2000000000,
    });
    expect(result.qrCode).toContain('1000000000');
    expect((await adapter.get(1000000000)).status).toBe('PENDING');
    expect((await adapter.cancel(1000000000)).status).toBe('CANCELED');
    expect(calls.map((c) => c.method)).toEqual(['POST', 'GET', 'POST', 'GET']);
  });
  it('policy/test gates and URL/QR validation cannot activate live operations', async () => {
    const sdk = testSdk(async () => {
      throw new Error('NO_NETWORK');
    });
    expect(() => new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: true })).toThrow(
      PLATFORM_POLICY,
    );
    expect(() => new SdkQrTestAdapter(sdk, { testMode: false, liveEnabled: false })).toThrow(
      PLATFORM_POLICY,
    );
    const adapter = new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false });
    await expect(
      adapter.create({
        orderCode: 1,
        amount: 1,
        description: 'TEST',
        returnUrl: 'https://evil.test',
        cancelUrl: 'https://example.invalid/cancel',
        expiredAt: 2000000000,
      }),
    ).rejects.toThrow();
  });
  it('reconciliation captures only one signed identifiable transaction; ambiguous or malformed totals are refused', async () => {
    let transactions: { reference: string; amount: number }[] = [
      { reference: 'TEST_REFERENCE', amount: 25000 },
    ];
    let amountPaid = 25000;
    const sdk = testSdk(async () => {
      const data = {
        id: 'test-1000000000',
        orderCode: 1000000000,
        amount: 25000,
        amountPaid,
        amountRemaining: 0,
        status: 'PAID',
        transactions,
      };
      return new Response(
        JSON.stringify({
          code: '00',
          desc: 'TEST',
          data,
          signature: await sdk.crypto.createSignatureFromObj(data, key),
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    }, key);
    const adapter = new SdkQrTestAdapter(sdk, { testMode: true, liveEnabled: false });
    expect((await adapter.get(1000000000)).status).toBe('PAID');
    transactions = [];
    expect((await adapter.get(1000000000)).status).toBe('PAYMENT_REVIEW');
    transactions = [
      { reference: 'TEST_ONE', amount: 12500 },
      { reference: 'TEST_TWO', amount: 12500 },
    ];
    expect((await adapter.get(1000000000)).status).toBe('PAYMENT_REVIEW');
    amountPaid = -1;
    await expect(adapter.get(1000000000)).rejects.toThrow();
  });
  it('live adapter uses configured credentials and never accepts a synthetic QR', async () => {
    const transport: typeof fetch = async (input, _init) => {
      const url = String(input);
      const data = url.endsWith('/payment-requests')
        ? {
            bin: '970415',
            accountNumber: '123456789',
            accountName: 'MERCHANT',
            amount: 25000,
            description: 'LIVE_ORDER',
            orderCode: 1000000001,
            currency: 'VND',
            paymentLinkId: 'live-link-1',
            status: 'PENDING',
            checkoutUrl: 'https://payos.example/checkout/live-link-1',
            qrCode: '00020101021238570010A000000727012700069704150113LIVE_ORDER6304ABCD',
          }
        : {
            id: 'live-link-1',
            orderCode: 1000000001,
            amount: 25000,
            amountPaid: 0,
            amountRemaining: 25000,
            status: 'PENDING',
            createdAt: '2026-11-05T00:00:00Z',
            transactions: [],
            cancellationReason: null,
            canceledAt: null,
          };
      const signature = await sdk.crypto.createSignatureFromObj(data, 'live-checksum');
      return new Response(JSON.stringify({ code: '00', desc: 'success', data, signature }), {
        status: 200,
      });
    };
    const sdk = liveSdk({
      clientId: 'live-client',
      apiKey: 'live-api',
      checksumKey: 'live-checksum',
      baseURL: 'https://payos.example',
      fetchImpl: transport,
      timeoutMs: 1000,
      maxRetries: 0,
    });
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    const trace = createPerformanceTrace('payos-live-test');
    const created = await runWithPerformanceTrace(trace, () =>
      adapter.create({
        orderCode: 1000000001,
        amount: 25000,
        description: 'LIVE_ORDER',
        returnUrl: 'https://shop.example/return',
        cancelUrl: 'https://shop.example/cancel',
        expiredAt: 2000000000,
      }),
    );
    expect(created.qrCode).not.toContain('TEST_ONLY');
    expect((await runWithPerformanceTrace(trace, () => adapter.get(1000000001))).status).toBe(
      'PENDING',
    );
    expect(performanceSummary(trace).payosHttpCount).toBe(2);
    expect(performanceSummary(trace).payosHttpFailed).toBe(0);
    expect(JSON.stringify(performanceSummary(trace))).not.toMatch(
      /live-client|live-api|live-checksum|LIVE_ORDER|qrCode/,
    );
  });
  it('accepts a signed bank-prefixed description longer than the request limit and preserves it', async () => {
    const sdk = liveSdk({
      clientId: 'live-client',
      apiKey: 'live-api',
      checksumKey: 'live-checksum',
      baseURL: 'https://payos.example',
      fetchImpl: async () => {
        const data = {
          orderCode: 1000000002,
          amount: 25000,
          description: 'CS31LXTMV75 SS4DF3B8F2CE83E8F0',
          currency: 'VND',
          paymentLinkId: 'live-link-2',
          status: 'PENDING',
          checkoutUrl: 'https://pay.payos.vn/web/live-link-2',
          qrCode: '000201SIGNED_BANK_QR',
        };
        return new Response(
          JSON.stringify({
            code: '00',
            desc: 'success',
            data,
            signature: await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
          }),
        );
      },
    });
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 0 });
    const result = await adapter.create({
      orderCode: 1000000002,
      amount: 25000,
      description: 'SS4DF3B8F2CE83E8F0',
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
      expiredAt: 2000000000,
    });
    expect(result.description).toBe('CS31LXTMV75 SS4DF3B8F2CE83E8F0');
    expect(result.qrCode).toBe('000201SIGNED_BANK_QR');
  });
  it('rejects signed create responses for another amount/order/description, synthetic QR, unsafe URL and invalid signature', async () => {
    const req = {
      orderCode: 1000000001,
      amount: 30000,
      description: 'SS_FIXTURE',
      returnUrl: 'https://shop.example/return',
      cancelUrl: 'https://shop.example/cancel',
      expiredAt: 2000000000,
    };
    let changes: Record<string, unknown> = {};
    let corruptSignature = false;
    let calls = 0;
    const sdk = liveSdk({
      clientId: 'fixture',
      apiKey: 'fixture',
      checksumKey: 'fixture',
      baseURL: 'https://provider.example',
      fetchImpl: async () => {
        calls++;
        const data = {
          ...req,
          currency: 'VND',
          status: 'PENDING',
          paymentLinkId: 'fixture-link',
          checkoutUrl: 'https://provider.example/checkout',
          qrCode: 'ISOLATED_QR_FIXTURE',
          ...changes,
        };
        return new Response(
          JSON.stringify({
            code: '00',
            desc: 'fixture',
            data,
            signature: corruptSignature
              ? '0'.repeat(64)
              : await sdk.crypto.createSignatureFromObj(data, sdk.checksumKey),
          }),
        );
      },
    });
    const adapter = new LiveQrPayosAdapter(sdk, { timeoutMs: 1000, maxRetries: 3 });
    for (const invalid of [
      { amount: 1 },
      { orderCode: 2 },
      { description: 'OTHER_ORDER' },
      { description: 'CS123 OTHER_ORDER' },
      { description: 'CS123SS_FIXTURE' },
      { description: 'CS123 SS_FIXTURE EXTRA' },
      { qrCode: 'TEST_ONLY|30000' },
      { qrCode: 'MOCK_NOT_A_PAYMENT' },
      { checkoutUrl: 'http://provider.example/checkout' },
      { currency: 'USD' },
    ]) {
      changes = invalid;
      await expect(adapter.create(req)).rejects.toThrow();
    }
    changes = {};
    corruptSignature = true;
    await expect(adapter.create(req)).rejects.toThrow();
    expect(calls).toBe(11); // A create failure never automatically repeats POST.
  });
});
