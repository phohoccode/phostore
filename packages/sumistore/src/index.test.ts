import { describe, it, expect, vi } from 'vitest';
import {
  createPerformanceTrace,
  currentPerformanceTrace,
  performanceSummary,
  runWithPerformanceTrace,
} from '@sumistore/config';
import {
  createSupplierAdapter,
  MockSumistoreClient,
  purchaseDisabled,
  SUPPLIER_ORIGIN,
  SumistoreClient,
  SupplierHttpError,
} from './index.js';
describe('SumiStore Partner GET boundary', () => {
  it('measures complete bodies and failures without exposing query, key or payload', async () => {
    const trace = createPerformanceTrace('supplier-trace-test');
    let calls = 0;
    const client = new SumistoreClient({
      liveReadOnly: true,
      apiKey: 'PRIVATE_SUPPLIER_KEY',
      minIntervalMs: 0,
      fetchImpl: async () => {
        expect(currentPerformanceTrace()?.correlationId).toBe(trace.correlationId);
        calls++;
        return new Response(
          new ReadableStream({
            start(controller) {
              setTimeout(() => {
                controller.enqueue(
                  new TextEncoder().encode(
                    calls === 1 ? '{"private":"PRIVATE_PAYLOAD"}' : 'PRIVATE_INVALID_JSON',
                  ),
                );
                controller.close();
              }, 20);
            },
          }),
        );
      },
    });
    await runWithPerformanceTrace(trace, async () => {
      expect(await client.products({ search: 'PRIVATE_SEARCH' })).toEqual({
        private: 'PRIVATE_PAYLOAD',
      });
      await expect(client.balance()).rejects.toMatchObject({ code: 'invalid_json' });
    });
    const summary = performanceSummary(trace);
    expect(summary.supplierHttpCount).toBe(2);
    expect(summary.supplierHttpFailed).toBe(1);
    expect(summary.supplierHttpTotalMs).toBeGreaterThanOrEqual(30);
    expect(JSON.stringify(summary)).not.toMatch(/PRIVATE/);
  });
  it('explicit test mock does not call network', async () => {
    const transport = vi.fn(() => {
      throw new Error('network forbidden');
    });
    vi.stubGlobal('fetch', transport);
    try {
      const mock = new MockSumistoreClient();
      await mock.products();
      await mock.balance();
      await expect(
        purchaseDisabled({ productId: 'demo', quantity: 1, partnerRef: 'fixed' }),
      ).rejects.toThrow('SUPPLIER_PURCHASE_NOT_CONFIGURED');
      expect(transport).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('runtime factory fails closed without consent/key and uses live GET without mock fallback', async () => {
    expect(() => createSupplierAdapter({})).toThrow(/consent/i);
    expect(() => createSupplierAdapter({ LIVE_READ_ONLY_CONSENT: 'true' })).toThrow(/missing/);
    const env = {
      LIVE_READ_ONLY_CONSENT: 'true',
      SUMISTORE_PARTNER_API_KEY: 'synthetic-key',
      SUMISTORE_MAX_RETRIES: '0',
    };
    expect(() =>
      createSupplierAdapter({ ...env, SUMISTORE_BASE_URL: 'https://evil.test' }),
    ).toThrow(/origin/);
    const transport = vi.fn(async (_input: string | URL, init?: RequestInit) => {
      expect(init?.method).toBe('GET');
      return new Response('unavailable', { status: 503 });
    });
    const client = createSupplierAdapter(env, transport);
    expect(client).toBeInstanceOf(SumistoreClient);
    await expect(client.products()).rejects.toMatchObject({ status: 503 });
    await expect(
      client.purchase({ productId: 'demo', quantity: 1, partnerRef: 'fixed' }),
    ).rejects.toThrow('SUPPLIER_PURCHASE_NOT_CONFIGURED');
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it('uses only fixed Partner v1 GET paths and redacts error bodies', async () => {
    const fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      expect(String(input)).toBe(`${SUPPLIER_ORIGIN}/api/partner/v1/products?page=1&limit=100`);
      expect(init?.method).toBe('GET');
      return new Response(JSON.stringify({ data: [{ id: 'synthetic' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    const client = new SumistoreClient({
      liveReadOnly: true,
      apiKey: 'synthetic-key',
      fetchImpl: fetch,
    });
    expect(await client.products()).toEqual({ data: [{ id: 'synthetic' }] });
  });
  it('turns 401 into a safe status code and never includes response body', async () => {
    const fetch = vi.fn(async () => new Response('api-key-secret-account', { status: 401 }));
    const client = new SumistoreClient({
      liveReadOnly: true,
      apiKey: 'synthetic-key',
      fetchImpl: fetch,
    });
    await expect(client.balance()).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
    await expect(client.balance()).rejects.not.toThrow(/api-key-secret-account/);
  });
  it('rejects redirects, oversized bodies and invalid JSON safely', async () => {
    const redirect = vi.fn(
      async () => new Response(null, { status: 302, headers: { location: 'https://evil.test' } }),
    );
    await expect(
      new SumistoreClient({ liveReadOnly: true, apiKey: 'x', fetchImpl: redirect }).products(),
    ).rejects.toBeInstanceOf(SupplierHttpError);
    const big = vi.fn(async () => new Response('x'.repeat(100), { status: 200 }));
    await expect(
      new SumistoreClient({
        liveReadOnly: true,
        apiKey: 'x',
        fetchImpl: big,
        maxBodyBytes: 10,
      }).products(),
    ).rejects.toMatchObject({ code: 'response_too_large' });
    const bad = vi.fn(async () => new Response('not-json', { status: 200 }));
    await expect(
      new SumistoreClient({ liveReadOnly: true, apiKey: 'x', fetchImpl: bad }).products(),
    ).rejects.toMatchObject({ code: 'invalid_json' });
  });
});
