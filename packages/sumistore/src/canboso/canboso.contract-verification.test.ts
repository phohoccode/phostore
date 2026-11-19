import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CanbosoReadClient,
  CanbosoQuotaGovernor,
  SupplierRegistry,
  CanbosoSupplierAdapter,
  buildCanbosoPurchaseContract,
  classifyCanbosoPurchaseFailure,
  normalizeCanbosoProducts,
  normalizeCanbosoWallet,
  normalizeCanbosoHistory,
  normalizeCanbosoPurchaseResponse,
  parseCanbosoJson,
  safeCanbosoImage,
  canbosoProductsSchema,
  canbosoBalanceSchema,
  canbosoOrdersSchema,
  canbosoPurchaseResponseSchema,
  purchaseRequestFingerprint,
} from '../index.js';

// File lives outside src and is never imported by the runtime client.
const documented = JSON.parse(
  readFileSync(new URL('../../test/fixtures/canboso-documented.json', import.meta.url), 'utf8'),
);
const spec = JSON.parse(
  readFileSync(
    new URL('../../../../docs/suppliers/P02_1_CANBOSO_OPENAPI_SNAPSHOT.json', import.meta.url),
    'utf8',
  ),
);
const product = {
  productId: 'documented-product',
  name: 'Fixture product',
  productType: 'account',
  price: { amount: 50000, currency: 'VND', text: '50.000 ₫' },
  availability: { available: 60, sold: 40 },
  promotions: [{ type: 'bulk_discount', minQty: 3, percent: 10, bonusQty: 1 }],
};
const body = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const client = (fetchImpl: (input: string | URL, init?: RequestInit) => Promise<Response>) =>
  new CanbosoReadClient({
    buyerKey: 'fixture-only-rotated-key',
    readOnlyEnabled: true,
    fetchImpl,
    maxRetries: 0,
    governor: new CanbosoQuotaGovernor(0),
  });
afterEach(() => vi.restoreAllMocks());

describe('P02.1 raw contract evidence', () => {
  it('keeps required/nullable evidence separate from examples and local safety requirements', () => {
    expect(spec.components.schemas.ProductsResponse.required).toBeUndefined();
    expect(spec.components.schemas.BalanceResponse.required).toBeUndefined();
    expect(spec.components.schemas.Product.properties.productType.enum).toEqual([
      'account',
      'slot',
      'upgrade_account',
    ]);
    expect(canbosoBalanceSchema.safeParse({}).success).toBe(true);
    expect(() => normalizeCanbosoWallet({})).toThrow(/balance_fields_missing/);
    expect(canbosoProductsSchema.safeParse({}).success).toBe(true);
    expect(() => normalizeCanbosoProducts({})).toThrow(/products_missing/);
    expect(canbosoOrdersSchema.safeParse({ success: true, orders: [] }).success).toBe(true);
    expect(
      canbosoPurchaseResponseSchema.safeParse(documented.purchase.examples.normalProduct.value)
        .success,
    ).toBe(true);
  });
  it('normalizes documented VND/USD wallets without merging components or leaking requester', () => {
    const vnd = normalizeCanbosoWallet(documented.balance.examples.vndWallet.value);
    const usd = normalizeCanbosoWallet(documented.balance.examples.usdWallet.value);
    expect(vnd).toMatchObject({
      money: { amount: '250000', currency: 'VND' },
      balanceVnd: '250000',
      usdtBalance: '0',
      updatedAt: '2026-03-25T09:15:00.000Z',
    });
    expect(usd).toMatchObject({
      money: { amount: '18.259259', currency: 'USD' },
      balanceUsd: '18.259259',
      balanceVnd: '277000',
      usdtBalance: '8',
      usdRate: '27000',
    });
    expect(JSON.stringify([vnd, usd])).not.toMatch(
      /requester|chatId|buyer_demo|botSource|balanceText/,
    );
    expect(normalizeCanbosoWallet({ walletCurrency: 'VND', balance: 0 }).money.amount).toBe('0');
    expect(() => normalizeCanbosoWallet({ walletCurrency: 'VND' })).toThrow();
  });
  it('preserves nullable order amounts/timestamps and never creates a delivery DTO from completed history', () => {
    const rows = normalizeCanbosoHistory(documented.orders.examples.recent.value);
    expect(rows[0]).toMatchObject({
      supplierId: 'canboso',
      status: 'completed',
      amountUsd: null,
      paidAt: null,
      deliveredAt: null,
    });
    expect(rows[0]).not.toHaveProperty('delivery');
    expect(normalizeCanbosoHistory(documented.orders.examples.empty.value)).toEqual([]);
    const item = documented.orders.examples.recent.value.orders[0];
    expect(() =>
      normalizeCanbosoHistory({ success: true, orders: [{ ...item, createdAt: 'bad-date' }] }),
    ).toThrow();
    expect(
      normalizeCanbosoHistory({
        success: true,
        orders: [{ ...item, status: 'completed_later' }],
      })[0]!.status,
    ).toBe('unknown');
  });
  it.each([0, null, undefined, 1.5])(
    'keeps source availability %s safe for integer stock',
    (available) => {
      const result = normalizeCanbosoProducts({
        success: true,
        products: [{ ...product, availability: { available } }],
      })[0]!;
      expect(result.stockStatus).toBe(available === 0 ? 'OUT_OF_STOCK' : 'UNKNOWN');
      expect(result.stockCount).toBe(available === 0 ? 0 : null);
    },
  );
  it('derives a stable namespaced category from CanBoSo emoji metadata', () => {
    const result = normalizeCanbosoProducts({
      products: [{ ...product, emoji: 'microsoft_office_365' }],
    })[0]!;
    expect(result.metadata).toMatchObject({
      categoryId: 'emoji:microsoft_office_365',
      categoryName: 'Microsoft Office 365',
    });
  });
  it('accepts absent stock/partial requirements but rejects duplicate IDs, unsafe amounts and unsupported storage currencies', () => {
    const { availability: _availability, ...withoutStock } = product;
    const result = normalizeCanbosoProducts({
      products: [
        {
          ...withoutStock,
          purchaseRequirements: { customerAccounts: true },
          productType: 'future-type',
        },
      ],
    })[0]!;
    expect(result.stockStatus).toBe('UNKNOWN');
    expect(result.metadata).toMatchObject({
      purchaseRequirements: { customerAccounts: true },
      purchaseSupported: false,
      promotions: product.promotions,
    });
    expect(() =>
      normalizeCanbosoProducts({ products: [{ ...product, productId: undefined }] }),
    ).toThrow();
    expect(() => normalizeCanbosoProducts({ products: [product, product] })).toThrow(/duplicate/);
    expect(() =>
      normalizeCanbosoProducts({
        products: [{ ...product, price: { ...product.price, amount: -1 } }],
      }),
    ).toThrow();
    expect(() =>
      normalizeCanbosoProducts({
        products: [{ ...product, price: { ...product.price, currency: 'UNVERIFIED' } }],
      }),
    ).toThrow(/storage_unsupported/);
  });
  it.each([
    'javascript:alert(1)',
    'data:image/png;base64,eA==',
    '//evil.invalid/x',
    'https://evil.invalid/x',
    '/uploads/../private',
    '/uploads/%2e%2e/private',
    '/uploads/%5cprivate',
    'https://canboso.com@evil.invalid/x',
  ])('drops unsafe image %s', (value) => {
    expect(safeCanbosoImage(value)).toBeNull();
  });
  it('resolves allowed relative images without fetching or overwriting store images', () => {
    expect(safeCanbosoImage('/uploads/product.png')).toBe(
      'https://canboso.com/uploads/product.png',
    );
    expect(safeCanbosoImage('https://canboso.com/uploads/product.png')).toBe(
      'https://canboso.com/uploads/product.png',
    );
  });
  it('returns documented 404 and 503 codes as safe metadata, never vendor payloads', async () => {
    const notFound = client(async () =>
      body({ success: false, code: 'ORDER_NOT_FOUND', message: 'private buyer key' }, 404),
    );
    await expect(notFound.orders('MISSING')).rejects.toMatchObject({
      status: 404,
      canbosoCode: 'NOT_FOUND',
      documentedCode: 'ORDER_NOT_FOUND',
      retryable: false,
    });
    const unavailable = client(async () =>
      body({ success: false, code: 'ORDER_HISTORY_UNAVAILABLE' }, 503),
    );
    await expect(unavailable.orders()).rejects.toMatchObject({
      status: 503,
      documentedCode: 'ORDER_HISTORY_UNAVAILABLE',
      retryable: true,
    });
    const unsafe = client(async () => body({ code: 'PRIVATE_KEY_VALUE' }, 404));
    await expect(unsafe.orders()).rejects.toMatchObject({ documentedCode: undefined });
  });
  it('marks malformed JSON/HTML responses invalid with redacted log outcomes', async () => {
    const log = vi.fn();
    const c = new CanbosoReadClient({
      buyerKey: 'fixture-key',
      readOnlyEnabled: true,
      governor: new CanbosoQuotaGovernor(0),
      log,
      maxRetries: 0,
      fetchImpl: async () =>
        new Response('{bad JSON', { headers: { 'content-type': 'application/json' } }),
    });
    await expect(c.products()).rejects.toMatchObject({ canbosoCode: 'INVALID_RESPONSE' });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'INVALID_RESPONSE' }));
    expect(JSON.stringify(log.mock.calls)).not.toContain('fixture-key');
  });
});

describe('P02.1 mock purchase gate', () => {
  it('distinguishes completed deliverable handoff, business invitation and paid manual response', () => {
    const normal = normalizeCanbosoPurchaseResponse(
      documented.purchase.examples.normalProduct.value,
    );
    expect(normal).toMatchObject({
      supplierPurchaseAccepted: true,
      status: 'completed',
      quantity: 2,
      bonusQuantity: 1,
      finalQuantity: 3,
      payment: { amount: '90000', originalAmount: '100000', discountAmount: '10000' },
      deliverableHandoff: { source: 'purchase_response', requiresEncryption: true },
    });
    expect(normal.customerDeliveryCompleted).toBe(false);
    const business = normalizeCanbosoPurchaseResponse(
      documented.purchase.examples.slotProduct.value,
    );
    expect(business).toMatchObject({
      slotMonths: 3,
      fulfillmentStatus: 'invited',
      deliverableHandoff: null,
    });
    const manual = normalizeCanbosoPurchaseResponse(
      documented.purchase.examples.manualSlotProduct.value,
    );
    expect(manual).toMatchObject({
      status: 'paid',
      deliveryPresent: false,
      deliverableHandoff: null,
      customerDeliveryCompleted: false,
    });
    expect(JSON.stringify([normal, business, manual])).not.toMatch(
      /password|verifyEmail|customerEmail|REDACTED_EXAMPLE/,
    );
  });
  it('keeps exact purchase monetary lexemes and rejects inconsistent bonus quantities', () => {
    const raw = documented.purchase.examples.normalProduct.value;
    const precise = parseCanbosoJson(
      JSON.stringify(raw).replace(
        '"originalAmount":100000',
        '"originalAmount":18.259259123456789123',
      ),
    );
    expect(normalizeCanbosoPurchaseResponse(precise).payment.originalAmount).toBe(
      '18.259259123456789123',
    );
    expect(() =>
      normalizeCanbosoPurchaseResponse({ ...raw, order: { ...raw.order, finalQuantity: 1 } }),
    ).toThrow();
    const unknown = normalizeCanbosoPurchaseResponse({
      ...raw,
      order: { ...raw.order, productType: 'future-type', status: 'future-status' },
    });
    expect(unknown).toMatchObject({
      productType: null,
      rawProductType: 'future-type',
      purchaseSupported: false,
      status: 'unknown',
      deliverableHandoff: null,
    });
  });
  it('reuses the same mock intent/payload and conflicts on changed payload with zero real network calls', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new Error('network_forbidden_in_contract_tests');
    });
    const saved = new Map<string, { hash: string; response: unknown }>();
    const fakeHttp = vi.fn(async (input: string, init: RequestInit) => {
      expect(input).toBe('https://fixture.invalid/api/v2/telegram-buyer/purchase');
      expect(init.method).toBe('POST');
      const idempotency = new Headers(init.headers).get('Idempotency-Key')!;
      const payload = JSON.parse(String(init.body));
      const hash = purchaseRequestFingerprint(buildCanbosoPurchaseContract(idempotency, payload));
      const existing = saved.get(idempotency);
      if (existing && existing.hash !== hash) return body({ success: false }, 409);
      const response = existing?.response ?? documented.purchase.examples.normalProduct.value;
      saved.set(idempotency, { hash, response });
      return body(response);
    });
    const contract = buildCanbosoPurchaseContract('intent-durable-fixture', {
      key: 'fixture-only',
      product_id: 'normal',
    });
    const execute = (payload: unknown) =>
      fakeHttp('https://fixture.invalid/api/v2/telegram-buyer/purchase', {
        method: 'POST',
        headers: { 'Idempotency-Key': contract.idempotencyKey },
        body: JSON.stringify(payload),
      });
    expect(await (await execute(contract.payload)).json()).toEqual(
      await (await execute(contract.payload)).json(),
    );
    const conflict = await execute({ ...contract.payload, quantity: 2 });
    expect(conflict.status).toBe(409);
    expect(classifyCanbosoPurchaseFailure(conflict.status)).toMatchObject({
      outcome: 'unknown',
      retryPurchase: false,
    });
    for (const status of [429, 503, null])
      expect(classifyCanbosoPurchaseFailure(status).retryPurchase).toBe(false);
    expect(() =>
      new SupplierRegistry()
        .register(new CanbosoSupplierAdapter(client(async () => body({}))))
        .purchaseProvider('canboso'),
    ).toThrow(/not_supported/);
    expect(network).not.toHaveBeenCalled();
  });
});
