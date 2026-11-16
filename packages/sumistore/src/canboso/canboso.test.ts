import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  CanbosoError,
  CanbosoQuotaGovernor,
  CanbosoReadClient,
  CanbosoSupplierAdapter,
  SupplierRegistry,
  buildCanbosoPurchaseContract,
  normalizeCanbosoPurchaseResponse,
  purchaseRequestFingerprint,
  classifyCanbosoPurchaseFailure,
  assertNoCanbosoPurchaseTransport,
  parseCanbosoJson,
  normalizeCanbosoProducts,
} from '../index.js';

const key = 'rotated-test-key-never-live';
const products = {
  success: true,
  walletCurrency: 'VND',
  products: [
    {
      productId: 'same-id',
      name: 'ChatGPT Plus',
      description: 'safe description',
      productType: 'account',
      price: { amount: 50000, currency: 'VND', text: '50.000 ₫' },
      availability: { available: 2, sold: 1 },
      promotions: [],
      purchaseRequirements: undefined,
    },
    {
      productId: 'slot-1',
      name: 'Business slot',
      productType: 'slot',
      price: { amount: 18.259259, currency: 'USD', text: '$18.26' },
      availability: { available: null, sold: 4 },
      promotions: [{ type: 'bulk_discount', minQty: 3, percent: 10 }],
      purchaseRequirements: { customerEmail: true, slotMonths: true, allowedMonths: [1, 3, 6] },
    },
  ],
};
function transport(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return vi.fn(async (input: string | URL, init?: RequestInit) => {
    expect(init?.method).toBe('GET');
    expect(String(input)).not.toContain('/purchase');
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });
  });
}
function client(fetchImpl: ReturnType<typeof transport>, extra: Record<string, unknown> = {}) {
  return new CanbosoReadClient({
    buyerKey: key,
    readOnlyEnabled: true,
    fetchImpl,
    governor: new CanbosoQuotaGovernor(0),
    maxRetries: 0,
    ...extra,
  });
}

describe('CanBoSo read-only client and adapter', () => {
  it('parses the official embedded OpenAPI and locks the verified auth/pagination contract', () => {
    const spec = JSON.parse(
      readFileSync(
        new URL('../../../../docs/suppliers/P02_CANBOSO_OPENAPI_SNAPSHOT.json', import.meta.url),
        'utf8',
      ),
    );
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info.version).toBe('2.2.0');
    expect(Object.keys(spec.paths)).toHaveLength(4);
    for (const path of ['products', 'balance']) {
      expect(spec.paths[`/api/v2/telegram-buyer/${path}`].get.parameters).toContainEqual(
        expect.objectContaining({ name: 'key', in: 'query', required: true }),
      );
    }
    const orders = spec.paths['/api/v2/telegram-buyer/orders'].get;
    expect(orders.security).toContainEqual({ BuyerKeyHeader: [] });
    expect(orders.parameters.map((p: { name: string }) => p.name)).toEqual(['orderCode']);
    expect(spec.components.schemas.OrderHistoryResponse.properties.orders.maxItems).toBe(10);
    expect(spec.paths['/api/v2/telegram-buyer/purchase'].post.parameters).toContainEqual(
      expect.objectContaining({ name: 'Idempotency-Key', in: 'header', required: true }),
    );
  });
  it('fails closed when read-only mode/key is not configured', async () => {
    await expect(
      new CanbosoReadClient({ governor: new CanbosoQuotaGovernor(0) }).products(),
    ).rejects.toMatchObject({ canbosoCode: 'NOT_CONFIGURED' });
    await expect(
      new CanbosoReadClient({
        buyerKey: 'replace_me',
        readOnlyEnabled: true,
        governor: new CanbosoQuotaGovernor(0),
      }).balance(),
    ).rejects.toMatchObject({ canbosoCode: 'NOT_CONFIGURED' });
  });
  it('is registered as read-only and has no purchase provider', () => {
    const adapter = new CanbosoSupplierAdapter(
      new CanbosoReadClient({
        buyerKey: key,
        readOnlyEnabled: true,
        governor: new CanbosoQuotaGovernor(0),
      }),
    );
    expect(() => new SupplierRegistry().register(adapter).purchaseProvider('canboso')).toThrow(
      /not_supported/,
    );
  });
  it('normalizes products, preserves USD without VND conversion, and exposes unknown stock', async () => {
    const fetch = transport(products),
      adapter = new CanbosoSupplierAdapter(client(fetch));
    const result = await adapter.getProducts({ page: 1, limit: 10 });
    expect(result.products).toHaveLength(2);
    expect(result.products[0]).toMatchObject({
      externalId: 'same-id',
      costVnd: 50000,
      stockStatus: 'IN_STOCK',
    });
    expect(result.products[1]).toMatchObject({
      externalId: 'slot-1',
      costVnd: null,
      stockStatus: 'UNKNOWN',
    });
    await expect(adapter.getProducts({ page: 2 })).rejects.toMatchObject({
      canbosoCode: 'NOT_SUPPORTED',
    });
    expect(new URL(String(fetch.mock.calls[0]?.[0])).searchParams.get('key')).toBe(key);
  });
  it('keeps optional requirements, unknown product types and safe image metadata fail-closed', async () => {
    const body = {
      products: [
        {
          productId: 'future-1',
          name: 'Future product',
          productType: 'future_type',
          price: { amount: 10, currency: 'USD', text: '$10' },
          availability: { available: null },
          promotions: [],
          image: '/uploads/product.png',
          purchaseRequirements: { customerEmail: true },
        },
        {
          productId: 'safe-2',
          name: 'Unsafe image',
          productType: 'account',
          price: { amount: 20, currency: 'VND', text: '20' },
          availability: { available: 0 },
          promotions: [],
          image: '//evil.invalid/x',
        },
        {
          productId: 'safe-3',
          name: 'Traversal image',
          productType: 'account',
          price: { amount: 20, currency: 'VND', text: '20' },
          availability: { available: 1 },
          promotions: [],
          image: '/uploads/%2e%2e/secret.png',
        },
      ],
    };
    const rows = await new CanbosoReadClient({
      buyerKey: key,
      readOnlyEnabled: true,
      fetchImpl: transport(body),
      governor: new CanbosoQuotaGovernor(0),
      maxRetries: 0,
    }).products();
    expect(rows[0]).toMatchObject({
      productType: 'future_type',
      stockStatus: 'UNKNOWN',
      metadata: {
        purchaseSupported: false,
        image: 'https://canboso.com/uploads/product.png',
        purchaseRequirements: { customerEmail: true },
      },
    });
    expect(rows[1]).toMatchObject({ stockStatus: 'OUT_OF_STOCK' });
    expect(rows[1]!.metadata).not.toHaveProperty('image');
    expect(rows[2]!.metadata).not.toHaveProperty('image');
  });
  it('normalizes balance and supplier order history without creating PhoStore orders', async () => {
    const fetch = vi.fn(async (input: string | URL) => {
      const path = new URL(input).pathname;
      const body = path.endsWith('/balance')
        ? {
            success: true,
            walletCurrency: 'USD',
            balance: 18.259259,
            balanceUsd: 18.259259,
            balanceVnd: 277000,
            usdtBalance: 8,
            usdRate: 27000,
            requester: { chatId: 123, name: 'buyer' },
            updatedAt: '2026-03-25T09:15:00.000Z',
          }
        : {
            success: true,
            orders: [
              {
                orderCode: 'ORDER1',
                productName: 'Slot',
                status: 'paid',
                quantity: 1,
                payment: { amountVnd: 100000, amountUsd: null },
                createdAt: '2026-03-25T09:15:00.000Z',
                paidAt: null,
                deliveredAt: null,
              },
            ],
          };
      return new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' },
      });
    });
    const adapter = new CanbosoSupplierAdapter(client(fetch));
    await expect(adapter.getWallet()).resolves.toMatchObject({
      money: { currency: 'USD', amount: '18.259259' },
      balanceVnd: '277000',
      balanceUsd: '18.259259',
      usdtBalance: '8',
    });
    await expect(adapter.getSupplierOrders('ORDER1')).resolves.toEqual([
      expect.objectContaining({ supplierOrderId: 'ORDER1', status: 'paid' }),
    ]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('coalesces concurrent identical GETs and never retries auth/429 in a tight loop', async () => {
    const fetch = transport(products, 401),
      c = client(fetch);
    await expect(Promise.all([c.products(), c.products()])).rejects.toMatchObject({
      canbosoCode: 'AUTH_FAILED',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const retry = client(transport({}, 429, { 'retry-after': '30' }));
    await expect(retry.products()).rejects.toMatchObject({
      canbosoCode: 'RATE_LIMITED',
      retryAfterMs: 30000,
    });
  });
  it('maps documented HTTP errors distinctly and trims exact order lookup input', async () => {
    for (const [status, code] of [
      [400, 'INVALID_INPUT'],
      [403, 'FORBIDDEN'],
      [404, 'NOT_FOUND'],
      [409, 'CONFLICT'],
      [503, 'UNAVAILABLE'],
    ] as const)
      await expect(
        client(transport({ success: false, message: key }, status)).products(),
      ).rejects.toMatchObject({ canbosoCode: code, status });
    const fetch = vi.fn(async (input: string | URL) => {
      expect(new URL(input).searchParams.get('orderCode')).toBe('ORDER1');
      return new Response(
        JSON.stringify({
          success: true,
          orders: [
            {
              orderCode: 'order1',
              productName: null,
              status: 'paid',
              quantity: null,
              payment: { amountVnd: null, amountUsd: null },
              createdAt: null,
              paidAt: null,
              deliveredAt: null,
            },
          ],
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    });
    await expect(client(fetch).orders(' ORDER1 ')).resolves.toHaveLength(1);
    await expect(
      client(transport({ success: true, orders: [] })).orders('ORDER1'),
    ).rejects.toMatchObject({ canbosoCode: 'NOT_FOUND', status: 404 });
  });
  it('rejects malformed/schema/PII unsafe responses and redacts operational logs', async () => {
    const log = vi.fn(),
      fetch = transport({ success: true, products: [{ productId: 'x' }] });
    await expect(
      new CanbosoReadClient({
        buyerKey: key,
        readOnlyEnabled: true,
        fetchImpl: fetch,
        governor: new CanbosoQuotaGovernor(0),
        maxRetries: 0,
        log,
      }).products(),
    ).rejects.toMatchObject({ canbosoCode: 'INVALID_RESPONSE' });
    expect(JSON.stringify(log.mock.calls)).not.toContain(key);
    await expect(
      client(transport({ success: true, walletCurrency: 'VND', balance: 1.25 })).balance(),
    ).resolves.toMatchObject({ money: { amount: '1.25', currency: 'VND' } });
  });
  it('preserves JSON money lexemes beyond IEEE precision and rejects duplicate/truncated catalogs', async () => {
    const raw = parseCanbosoJson(
      '{"success":true,"walletCurrency":"USD","balance":18.259259123456789123}',
    );
    const response = vi.fn(
      async () =>
        new Response('{"success":true,"walletCurrency":"USD","balance":18.259259123456789123}', {
          headers: { 'content-type': 'application/json' },
        }),
    );
    expect(raw).toMatchObject({ balance: '18.259259123456789123' });
    await expect(client(response).balance()).resolves.toMatchObject({
      money: { amount: '18.259259123456789123', currency: 'USD' },
    });
    expect(normalizeCanbosoProducts({ success: true, products: [] })).toEqual([]);
    await expect(
      client(
        transport({ ...products, products: [products.products[0], products.products[0]] }),
      ).products(),
    ).rejects.toMatchObject({ canbosoCode: 'INVALID_RESPONSE' });
    await expect(
      client(
        transport({ success: true, products: Array(2001).fill(products.products[0]) }),
      ).products(),
    ).rejects.toMatchObject({ canbosoCode: 'INVALID_RESPONSE' });
  });
  it('uses only the official HTTPS origin and documented query/header auth without logging secrets', async () => {
    const log = vi.fn();
    const fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(input);
      expect(url.origin).toBe('https://canboso.com');
      expect(init?.method).toBe('GET');
      expect(init?.redirect).toBe('error');
      if (url.pathname.endsWith('/orders')) {
        expect(url.searchParams.toString()).toBe('orderCode=ORDER1');
        expect(new Headers(init?.headers).get('x-buyer-key')).toBe(key);
        return new Response(
          JSON.stringify({
            success: true,
            orders: [
              {
                orderCode: 'ORDER1',
                productName: null,
                status: 'paid',
                quantity: null,
                payment: { amountVnd: null, amountUsd: null },
                createdAt: null,
                paidAt: null,
                deliveredAt: null,
              },
            ],
          }),
          {
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      expect([...url.searchParams.keys()]).toEqual(['key']);
      expect(url.searchParams.get('key')).toBe(key);
      return new Response(JSON.stringify(products), {
        headers: { 'content-type': 'application/json' },
      });
    });
    const c = client(fetch, { log });
    await c.products();
    await c.orders('ORDER1');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(
      /https:|rotated-test-key|orderCode|password/,
    );
    await expect(c.orders('https://evil.invalid')).rejects.toMatchObject({
      canbosoCode: 'INVALID_INPUT',
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it.each([
    [401, 'AUTH_FAILED'],
    [403, 'FORBIDDEN'],
  ] as const)(
    'blocks subsequent calls after HTTP %i without leaking vendor messages',
    async (status, code) => {
      const fetch = transport({ message: key, delivery: { password: 'secret' } }, status),
        c = client(fetch, { maxRetries: 1 });
      await expect(c.products()).rejects.toMatchObject({ canbosoCode: code });
      await expect(c.balance()).rejects.toMatchObject({ canbosoCode: code });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
  it('honors long Retry-After across endpoints and clients sharing the governor', async () => {
    const fetch = transport({}, 429, {
      'retry-after': '108000',
      'x-ratelimit-scope': 'api_key',
      'x-ratelimit-penalty-level': '5',
    });
    const governor = new CanbosoQuotaGovernor(0),
      penalize = vi.fn(async () => {}),
      reserve = vi.fn(async () => {});
    const a = client(fetch, { governor, maxRetries: 1, quotaStore: { reserve, penalize } });
    await expect(a.products()).rejects.toMatchObject({ retryAfterMs: 108000000 });
    const b = client(fetch, { governor });
    await expect(b.balance()).rejects.toMatchObject({ canbosoCode: 'RATE_LIMITED' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(penalize).toHaveBeenCalledWith(108000000);
  });
  it('serializes different endpoints, coalesces identical calls and retries a 5xx only once', async () => {
    let active = 0,
      maximum = 0,
      calls = 0;
    const fetch = vi.fn(async (input: string | URL) => {
      active++;
      maximum = Math.max(maximum, active);
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      active--;
      return new Response(
        JSON.stringify(
          new URL(input).pathname.endsWith('/balance')
            ? { success: true, walletCurrency: 'VND', balance: 3 }
            : { success: true, orders: [] },
        ),
        { headers: { 'content-type': 'application/json' } },
      );
    });
    const c = client(fetch);
    await Promise.all([c.balance(), c.orders(), c.balance()]);
    expect(calls).toBe(2);
    expect(maximum).toBe(1);
    const unavailable = transport({ message: key }, 503);
    await expect(client(unavailable, { maxRetries: 1 }).products()).rejects.toMatchObject({
      canbosoCode: 'UNAVAILABLE',
    });
    expect(unavailable).toHaveBeenCalledTimes(2);
  });
  it('bounds response bytes, validates content type and aborts timed-out HTTP', async () => {
    await expect(
      client(transport(products), { maxBodyBytes: 20 }).products(),
    ).rejects.toMatchObject({ canbosoCode: 'INVALID_RESPONSE' });
    await expect(
      client(transport(products, 200, { 'content-type': 'text/html' })).products(),
    ).rejects.toMatchObject({ canbosoCode: 'INVALID_RESPONSE' });
    const fetch = vi.fn(
      (_input: string | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error(`private ${key}`)), {
            once: true,
          });
        }),
    );
    await expect(client(fetch, { timeoutMs: 10 }).balance()).rejects.toMatchObject({
      canbosoCode: 'TIMEOUT_UNKNOWN',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('keeps only safe supplier history metadata and never treats unknown status as completed', async () => {
    const body = {
      success: true,
      orders: ['paid', 'processing', 'completed', 'pending'].map((status, index) => ({
        orderCode: `O${index}`,
        productName: 'Fixture',
        quantity: 1,
        status,
        payment: { amountVnd: 3, amountUsd: null },
        createdAt: null,
        paidAt: null,
        deliveredAt: null,
        customerEmail: 'private@example.invalid',
        delivery: { password: 'secret' },
      })),
    };
    const rows = await client(transport(body)).orders();
    expect(rows.map((row) => row.status)).toEqual(['paid', 'processing', 'completed', 'unknown']);
    expect(JSON.stringify(rows)).not.toMatch(/private|password|delivery|secret/);
    await expect(
      client(transport({ ...body, orders: Array(11).fill(body.orders[0]) })).orders(),
    ).rejects.toMatchObject({ canbosoCode: 'INVALID_RESPONSE' });
    await expect(client(transport(body)).orders('OTHER')).rejects.toMatchObject({
      canbosoCode: 'INVALID_RESPONSE',
    });
  });
});

describe('CanBoSo purchase contract is mock-only', () => {
  it('builds normal/business/catalog-slot/upgrade requests and validates dynamic requirements', () => {
    expect(
      buildCanbosoPurchaseContract('intent-normal', { key, product_id: 'account', quantity: 2 })
        .payload.quantity,
    ).toBe(2);
    const business = {
      productType: 'slot' as const,
      requirements: { customerEmail: true, allowedMonths: [1, 3, 6], quantityFixed: 1 },
    };
    expect(
      buildCanbosoPurchaseContract(
        'intent-business',
        {
          key,
          product_id: 'slot_chatgpt_business',
          customer_email: 'buyer@example.invalid',
          slot_months: 3,
        },
        business,
      ).payload.slot_months,
    ).toBe(3);
    expect(() =>
      buildCanbosoPurchaseContract(
        'intent-business',
        {
          key,
          product_id: 'slot_chatgpt_business',
          customer_email: 'buyer@example.invalid',
          slot_months: 2,
        },
        business,
      ),
    ).toThrow();
    const slot = { productType: 'slot' as const };
    expect(
      buildCanbosoPurchaseContract(
        'intent-catalog',
        { key, product_id: 'slot-id', customer_email: 'buyer@example.invalid' },
        slot,
      ).payload.slot_months,
    ).toBeUndefined();
    expect(() =>
      buildCanbosoPurchaseContract('intent-catalog', { key, product_id: 'slot-id' }, slot),
    ).toThrow();
    expect(() =>
      buildCanbosoPurchaseContract(
        'intent-catalog',
        { key, product_id: 'slot-id', customer_email: 'buyer@example.invalid', slot_months: 3 },
        slot,
      ),
    ).toThrow();
    const upgrade = { productType: 'upgrade_account' as const };
    expect(
      buildCanbosoPurchaseContract(
        'intent-upgrade',
        { key, product_id: 'upgrade', quantity: 2, customer_accounts: ['first', 'second'] },
        upgrade,
      ).payload.customer_accounts,
    ).toHaveLength(2);
    expect(
      buildCanbosoPurchaseContract(
        'intent-upgrade',
        { key, product_id: 'upgrade', customer_accounts: ['first'] },
        upgrade,
      ).payload.quantity,
    ).toBeUndefined();
    expect(() =>
      buildCanbosoPurchaseContract(
        'intent-upgrade',
        { key, product_id: 'upgrade', quantity: 2, customer_accounts: ['first', 'first'] },
        upgrade,
      ),
    ).toThrow();
  });
  it.each([400, 401, 404, 409, 429, 503, null])(
    'never retries mock purchase failure %s',
    (status) => {
      const failure = classifyCanbosoPurchaseFailure(status);
      expect(failure.retryPurchase).toBe(false);
      expect(failure.outcome).toBe(
        status === null || status === 409 || status === 429 || status === 503
          ? 'unknown'
          : 'rejected',
      );
    },
  );
  it('uses only a fake purchase transport for official response examples and leaves runtime purchase disabled', async () => {
    const spec = JSON.parse(
      readFileSync(
        new URL('../../../../docs/suppliers/P02_CANBOSO_OPENAPI_SNAPSHOT.json', import.meta.url),
        'utf8',
      ),
    );
    const fixtures =
      spec.paths['/api/v2/telegram-buyer/purchase'].post.responses['200'].content[
        'application/json'
      ].examples;
    const fakeHttp = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe('https://fixture.invalid/api/v2/telegram-buyer/purchase');
      expect(init.method).toBe('POST');
      expect(new Headers(init.headers).get('Idempotency-Key')).toMatch(/^intent-/);
      expect(new Headers(init.headers).get('content-type')).toBe('application/json');
      const payload = JSON.parse(String(init.body));
      expect(payload.key).toBe(key);
      return new Response(JSON.stringify(fixtures[payload.product_id].value), {
        headers: { 'content-type': 'application/json' },
      });
    });
    const executeFixture = async (name: string) => {
      const contract = buildCanbosoPurchaseContract(`intent-${name}`, { key, product_id: name });
      const response = await fakeHttp('https://fixture.invalid/api/v2/telegram-buyer/purchase', {
        method: 'POST',
        headers: { 'Idempotency-Key': contract.idempotencyKey, 'content-type': 'application/json' },
        body: JSON.stringify(contract.payload),
      });
      return normalizeCanbosoPurchaseResponse(await response.json());
    };
    const normal = await executeFixture('normalProduct');
    const business = await executeFixture('slotProduct');
    const manual = await executeFixture('manualSlotProduct');
    expect(normal).toMatchObject({
      status: 'completed',
      deliveryPresent: true,
      customerDeliveryCompleted: false,
    });
    expect(business).toMatchObject({ fulfillmentStatus: 'invited', deliveryPresent: false });
    expect(manual).toMatchObject({
      status: 'paid',
      fulfillmentStatus: 'waiting_seller',
      autoCompleted: false,
      customerDeliveryCompleted: false,
    });
    expect(JSON.stringify([normal, business, manual])).not.toMatch(
      /REDACTED_PASSWORD|buyer@example|recovery@example/,
    );
    expect(() => assertNoCanbosoPurchaseTransport()).toThrow(/disabled_in_p02/);
  });
  it('builds a stable idempotency fingerprint and rejects conflicting account cardinality', () => {
    const a = buildCanbosoPurchaseContract('purchase-20260726-abc123', {
      key: 'buyer',
      product_id: 'upgrade',
      quantity: 2,
      customer_accounts: ['a', 'b'],
    });
    const b = buildCanbosoPurchaseContract('purchase-20260726-abc123', {
      key: 'buyer',
      product_id: 'upgrade',
      quantity: 2,
      customer_accounts: ['a', 'b'],
    });
    expect(purchaseRequestFingerprint(a)).toBe(purchaseRequestFingerprint(b));
    expect(purchaseRequestFingerprint(a)).not.toBe(
      purchaseRequestFingerprint(
        buildCanbosoPurchaseContract(a.idempotencyKey, { ...a.payload, product_id: 'different' }),
      ),
    );
    expect(() => buildCanbosoPurchaseContract('short', { key: 'buyer', product_id: 'x' })).toThrow(
      CanbosoError,
    );
    expect(() =>
      buildCanbosoPurchaseContract('purchase-20260726-abc123', {
        key: 'buyer',
        product_id: 'x',
        quantity: 2,
        customer_accounts: ['a'],
      }),
    ).toThrow(/quantity/);
  });
  it.each([
    ['completed', true, true],
    ['paid', false, true],
    ['processing', false, true],
    ['mystery', false, true],
  ] as const)('maps %s without retaining delivery credentials', (status, delivered, accepted) => {
    const result = normalizeCanbosoPurchaseResponse({
      success: accepted,
      lang: 'en',
      order: {
        orderCode: 'O1',
        status,
        productId: 'p',
        productName: 'Fixture',
        productType: 'account',
        quantity: 1,
        bonusQuantity: 0,
        finalQuantity: 1,
      },
      payment: {
        amount: 1,
        currency: 'VND',
        amountText: '1',
        originalAmount: 1,
        originalAmountText: '1',
        discountPercent: 0,
        discountAmount: 0,
        discountAmountText: '0',
        balance: 1,
        balanceText: '1',
      },
      delivery: { accounts: delivered ? [{ user: 'secret-user', password: 'secret-pass' }] : [] },
    });
    expect(result.status).toBe(status === 'mystery' ? 'unknown' : status);
    expect(result.deliveryPresent).toBe(delivered);
    expect(result.delivery).toBeNull();
    expect(JSON.stringify(result)).not.toMatch(/secret/);
  });
});
