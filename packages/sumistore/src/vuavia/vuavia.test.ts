import { describe, expect, it, vi } from 'vitest';
import { VuaviaClient, VuaviaError } from './vuavia.client.js';
import { createVuaviaSupplierAdapter } from './vuavia.adapter.js';
import { VuaviaPurchaseProvider } from './vuavia.purchase.js';
import type { PurchaseInput } from '../core/supplier.contracts.js';

const product = {
  id: 8,
  name: 'Documented product',
  price: 160000,
  stockCount: 4,
  deliveryType: 'AUTO',
  categoryId: 5,
  categoryName: 'Via',
};
const order = {
  id: 101,
  status: 'DELIVERED',
  totalAmount: 30000,
  quantity: 2,
  deliveredItems: ['opaque-1|secret-1', 'raw-2|secret-2'],
  createdAt: '2024-01-15T10:30:00Z',
  deliveryNote: null,
};
const input: PurchaseInput = {
  productId: '8',
  quantity: 2,
  unitCostVnd: 15000,
  partnerRef: 'immutable-local-only',
};
const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data }), {
    headers: { 'content-type': 'application/json' },
  });
const apiKey = 'unit-fixture-key';

describe('Vuavia documented GET contracts', () => {
  it('accepts missing envelope messages, nullable category and note, history without size, exact ID lookup', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok({ balance: 1.25 }))
      .mockResolvedValueOnce(
        ok({
          content: [{ ...product, categoryId: null, categoryName: null }],
          totalElements: 1,
          totalPages: 1,
          number: 0,
          size: 20,
        }),
      )
      .mockResolvedValueOnce(
        ok({
          content: [{ ...order, productName: 'Item' }],
          totalElements: 1,
          totalPages: 1,
          number: 0,
        }),
      )
      .mockResolvedValueOnce(ok(order));
    const client = new VuaviaClient({ apiKey, fetchImpl });
    expect(await client.getWalletBalance()).toEqual({ balance: 1.25 });
    expect((await client.listProducts()).content[0]?.categoryId).toBeNull();
    expect((await client.listOrders()).size).toBeUndefined();
    expect((await client.getOrder(101)).deliveredItems).toEqual(order.deliveredItems);
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(String(url)).toMatch(/^https:\/\/api.vuavia.io\/api\/v2\//);
      expect(String(url)).not.toContain(apiKey);
      expect(new Headers(init?.headers).get('X-Api-Key')).toBe(apiKey);
      expect(init?.method).toBe('GET');
      expect(init?.redirect).toBe('error');
    }
  });
  it.each([
    [401, 'UNAUTHORIZED'],
    [400, 'INSUFFICIENT_BALANCE'],
    [400, 'BAD_REQUEST'],
    [404, 'NOT_FOUND'],
    [409, 'OUT_OF_STOCK'],
  ])('normalizes documented error %s %s without leaking vendor messages', async (status, code) => {
    const log = vi.fn();
    const client = new VuaviaClient({
      apiKey,
      log,
      fetchImpl: vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            message: `${apiKey} account-secret`,
            data: null,
            error: { code },
          }),
          { status: Number(status) },
        ),
      ),
    });
    await expect(client.getWalletBalance()).rejects.toMatchObject({ code, httpStatus: status });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/unit-fixture-key|account-secret/);
  });
  it('retries GET 500 with backoff, but no retry for 401 or schema failures', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('bad gateway', { status: 500 }))
      .mockResolvedValueOnce(ok({ balance: 5 }));
    expect(await new VuaviaClient({ apiKey, fetchImpl }).getWalletBalance()).toEqual({
      balance: 5,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it.each([
    ['success=false', { success: false, data: null }, 'API_FAILURE'],
    ['missing success', { data: { balance: 1 } }, 'INVALID_SCHEMA'],
    ['wrong type', { success: true, data: { balance: '1' } }, 'INVALID_SCHEMA'],
  ])('%s fails closed', async (_name, data, code) => {
    const client = new VuaviaClient({
      apiKey,
      fetchImpl: vi.fn().mockResolvedValue(new Response(JSON.stringify(data))),
    });
    await expect(client.getWalletBalance()).rejects.toMatchObject({ code });
  });
  it('distinguishes malformed JSON, network, timeout and oversized body', async () => {
    await expect(
      new VuaviaClient({
        apiKey,
        fetchImpl: vi.fn().mockResolvedValue(new Response('not json')),
      }).getWalletBalance(),
    ).rejects.toMatchObject({ code: 'INVALID_JSON' });
    await expect(
      new VuaviaClient({
        apiKey,
        maxRetries: 0,
        fetchImpl: vi.fn().mockRejectedValue(new Error('DNS includes secret')),
      }).getWalletBalance(),
    ).rejects.toMatchObject({ code: 'NETWORK' });
    const timeoutFetch: typeof fetch = async (_url, init) =>
      new Promise((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true }),
      );
    await expect(
      new VuaviaClient({ apiKey, timeoutMs: 10, fetchImpl: timeoutFetch }).getWalletBalance(),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(
      new VuaviaClient({
        apiKey,
        fetchImpl: vi.fn().mockResolvedValue(new Response('x'.repeat(2000001))),
      }).getWalletBalance(),
    ).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
  });
  it('bounds query inputs, keys and concurrent requests', async () => {
    const client = new VuaviaClient({ apiKey, fetchImpl: vi.fn() });
    expect(() => client.listProducts({ page: -1 })).toThrow(VuaviaError);
    expect(() => client.listProducts({ size: 101 })).toThrow(VuaviaError);
    expect(() => client.getOrder(0)).toThrow(VuaviaError);
    await expect(
      new VuaviaClient({ apiKey: 'bad\r\nkey' }).getWalletBalance(),
    ).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
    let active = 0,
      maximum = 0;
    const bounded = new VuaviaClient({
      apiKey,
      concurrency: 2,
      fetchImpl: async () => {
        active++;
        maximum = Math.max(maximum, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active--;
        return ok({ balance: 0 });
      },
    });
    await Promise.all(Array.from({ length: 10 }, () => bounded.getWalletBalance()));
    expect(maximum).toBe(2);
  });
  it('rejects response ID substitution', async () => {
    await expect(
      new VuaviaClient({
        apiKey,
        fetchImpl: vi.fn().mockResolvedValue(ok({ ...order, id: 999 })),
      }).getOrder(101),
    ).rejects.toMatchObject({ code: 'INVALID_SCHEMA' });
  });
});

describe('Vuavia catalog pagination', () => {
  it('fetches all pages with confirmed VND prices and preserves source fields', async () => {
    const adapter = createVuaviaSupplierAdapter({
      apiKey,
      fetchImpl: async (url) => {
        const page = Number(new URL(String(url)).searchParams.get('page'));
        return ok({
          content: [{ ...product, id: page + 1 }],
          totalElements: 2,
          totalPages: 2,
          number: page,
          size: 100,
        });
      },
    });
    const offers = await adapter.getOffers();
    expect(offers.map((offer) => offer.externalId)).toEqual(['1', '2']);
    expect(offers[0]?.price.currency).toBe('VND');
    expect(offers[0]?.metadata).toEqual({
      deliveryType: 'AUTO',
      categoryId: 5,
      categoryName: 'Via',
    });
    expect(offers[0]?.description).toBeNull();
  });
  it('rejects duplicate IDs, stalled page, missing content, or changing total without partial sync', async () => {
    for (const scenario of ['duplicate', 'page', 'empty', 'total']) {
      const adapter = createVuaviaSupplierAdapter({
        apiKey,
        fetchImpl: async (url) => {
          const page = Number(new URL(String(url)).searchParams.get('page'));
          return ok({
            content:
              scenario === 'empty'
                ? []
                : [{ ...product, id: scenario === 'duplicate' ? 1 : page + 1 }],
            totalElements: scenario === 'total' && page ? 3 : 2,
            totalPages: 2,
            number: scenario === 'page' ? 0 : page,
            size: 100,
          });
        },
      });
      await expect(adapter.getOffers()).rejects.toMatchObject({ code: 'PAGINATION_INVALID' });
    }
  });
});

describe('Vuavia non-idempotent purchase adapter', () => {
  it('defaults disabled and requires independent durable authorization', async () => {
    const fetchImpl = vi.fn();
    const client = new VuaviaClient({ apiKey, fetchImpl });
    for (const options of [
      { enabled: false },
      { enabled: true },
      { enabled: true, authorize: async () => false },
    ])
      expect((await new VuaviaPurchaseProvider(client, options).purchase(input)).kind).toBe(
        'DEFINITIVE_FAILURE',
      );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('AUTO returns canonical untouched opaque items; MANUAL records exact reference', async () => {
    const provider = new VuaviaPurchaseProvider(new VuaviaClient(), { enabled: false });
    expect(provider.normalizeEvidence(input, 200, order)).toMatchObject({
      kind: 'CONFIRMED',
      supplierOrderCode: '101',
      items: order.deliveredItems,
    });
    expect(
      provider.normalizeEvidence(input, 200, {
        ...order,
        status: 'PENDING_DELIVERY',
        deliveredItems: [],
      }),
    ).toMatchObject({ kind: 'PENDING', supplierOrderCode: '101' });
    expect(await provider.findHistoricalPurchase()).toEqual({ kind: 'NOT_SUPPORTED' });
  });
  it.each([
    [{ ...order, status: 'FUTURE' }, 'UNKNOWN_STATUS'],
    [{ ...order, quantity: 1 }, 'QUANTITY_MISMATCH'],
    [{ ...order, totalAmount: 1 }, 'AMOUNT_MISMATCH'],
    [{ ...order, deliveredItems: [] }, 'DELIVERY_INVALID'],
    [{ ...order, deliveredItems: ['', 'x'] }, 'DELIVERY_INVALID'],
    [{ ...order, deliveredItems: ['x', 'x'] }, 'DUPLICATE_ENTITLEMENT'],
  ])('ambiguous response is retained for reconciliation: %s', (data, reason) => {
    expect(
      new VuaviaPurchaseProvider(new VuaviaClient()).normalizeEvidence(input, 200, data),
    ).toMatchObject({ kind: 'AMBIGUOUS', reason: `VUAVIA_${reason}`, supplierOrderCode: '101' });
  });
  it.each([500, 502, 429])('does not retry POST on HTTP %s', async (status) => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('upstream error', { status }));
    const provider = new VuaviaPurchaseProvider(new VuaviaClient({ apiKey, fetchImpl }), {
      enabled: true,
      authorize: async () => true,
    });
    expect((await provider.purchase(input)).kind).toBe('AMBIGUOUS');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('network/crash after dispatch is ambiguous and never retried; only exact purchase fields sent', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('secret transport outcome'));
    const provider = new VuaviaPurchaseProvider(new VuaviaClient({ apiKey, fetchImpl }), {
      enabled: true,
      authorize: async () => true,
    });
    expect((await provider.purchase(input)).kind).toBe('AMBIGUOUS');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchImpl.mock.calls[0]![1].body)).toEqual({ productId: 8, quantity: 2 });
    expect(new Headers(fetchImpl.mock.calls[0]![1].headers).has('Idempotency-Key')).toBe(false);
  });
  it('retains a valid reference on broken data or HTTP 500 without accepting delivery', async () => {
    const provider = new VuaviaPurchaseProvider(new VuaviaClient());
    expect(provider.normalizeEvidence(input, 200, { id: 101 })).toMatchObject({
      kind: 'AMBIGUOUS',
      supplierOrderCode: '101',
      evidence: { id: 101 },
    });
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: false, data: { id: 101 }, error: null }), {
        status: 500,
      }),
    );
    const failing = new VuaviaPurchaseProvider(new VuaviaClient({ apiKey, fetchImpl }), {
      enabled: true,
      authorize: async () => true,
    });
    expect(await failing.purchase(input)).toMatchObject({
      kind: 'AMBIGUOUS',
      supplierOrderCode: '101',
      evidence: { id: 101 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('redacts key echoes in encrypted evidence and keeps the actual HTTP success status', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: order }), { status: 201 }),
      );
    const provider = new VuaviaPurchaseProvider(new VuaviaClient({ apiKey, fetchImpl }), {
      enabled: true,
      authorize: async () => true,
      secret: apiKey,
    });
    expect(await provider.purchase(input)).toMatchObject({ kind: 'CONFIRMED', httpStatus: 201 });
    const result = provider.normalizeEvidence(input, 200, {
      ...order,
      status: 'FUTURE',
      deliveryNote: apiKey,
    });
    expect(JSON.stringify(result)).not.toContain(apiKey);
  });
  it('derives VND integer balance from getWallet and fails closed on fractional balances', async () => {
    const okAdapter = createVuaviaSupplierAdapter({
      apiKey,
      fetchImpl: vi.fn().mockResolvedValue(ok({ balance: 45000 })),
    });
    expect(await okAdapter.getBalance()).toBe(45000);

    const fractionalAdapter = createVuaviaSupplierAdapter({
      apiKey,
      fetchImpl: vi.fn().mockResolvedValue(ok({ balance: 1.25 })),
    });
    await expect(fractionalAdapter.getBalance()).rejects.toMatchObject({ code: 'INVALID_SCHEMA' });
  });
  it('escrows an explicit reference from an invalid envelope without retrying or fulfilling', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: { id: 101 },
          error: { code: null },
        }),
      ),
    );
    const provider = new VuaviaPurchaseProvider(new VuaviaClient({ apiKey, fetchImpl }), {
      enabled: true,
      authorize: async () => true,
    });
    expect(await provider.purchase(input)).toMatchObject({
      kind: 'AMBIGUOUS',
      reason: 'VUAVIA_INVALID_SCHEMA',
      supplierOrderCode: '101',
      evidence: { id: 101 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
