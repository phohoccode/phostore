import { describe, expect, it, vi } from 'vitest';
import { CanbosoPurchaseProvider, newCanbosoIdempotencyKey, canbosoPurchaseInputFingerprint } from './canboso.purchase.js';

const input = {
  productId: 'catalog-account',
  quantity: 1,
  partnerRef: 'SS_TEST_REF',
  unitCostVnd: 50000,
  idempotencyKey: 'cb_fixture_key_001',
  productType: 'account',
};
const response = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
const completed = (status = 'completed') => ({
  success: true,
  lang: 'en',
  order: {
    orderCode: 'ORDER_FIXTURE_1',
    status,
    productId: input.productId,
    productName: 'Fixture account',
    productType: 'account',
    quantity: 1,
    bonusQuantity: 0,
    finalQuantity: 1,
  },
  payment: {
    amount: 50000,
    amountText: 'VND 50,000',
    originalAmount: 50000,
    originalAmountText: 'VND 50,000',
    discountPercent: 0,
    discountAmount: 0,
    discountAmountText: 'VND 0',
    currency: 'VND',
    balance: 100000,
    balanceText: 'VND 100,000',
  },
  delivery: {
    accounts: [{ user: 'fixture-user', password: 'fixture-password', verifyEmail: null }],
  },
});

describe('CanBoSo P03 purchase provider (fake transport only)', () => {
  it('maps Business Slot email and month exactly at the adapter boundary using only an injected fixture', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toEqual({ key: 'fixture-key', product_id: 'slot_chatgpt_business',
        quantity: 1, customer_email: 'fixture@example.invalid', slot_months: 3 });
      return response({}, 503);
    });
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-key', enabled: true, fetchImpl });
    expect((await provider.purchase({ ...input, productId: 'slot_chatgpt_business', productType: 'slot',
      customerEmail: 'fixture@example.invalid', slotMonths: 3,
      purchaseRequirements: { customerEmail: true, slotMonths: true, allowedMonths: [1, 3], quantityFixed: 1 },
    })).kind).toBe('AMBIGUOUS');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('fails closed without making a request when the feature is disabled', async () => {
    const fetchImpl = vi.fn();
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-key', enabled: false, fetchImpl });
    await expect(provider.purchase(input)).resolves.toMatchObject({
      kind: 'DEFINITIVE_FAILURE',
      reason: 'CANBOSO_PURCHASE_DISABLED',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps the documented request and completed delivery without logging credentials', async () => {
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      expect(String(url)).toBe('https://canboso.com/api/v2/telegram-buyer/purchase');
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).get('Idempotency-Key')).toBe(input.idempotencyKey);
      expect(JSON.parse(String(init?.body))).toEqual({
        key: 'fixture-buyer-key',
        product_id: input.productId,
        quantity: 1,
      });
      return response(completed());
    });
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-buyer-key', enabled: true, fetchImpl });
    await expect(provider.purchase(input)).resolves.toMatchObject({
      kind: 'CONFIRMED',
      supplierOrderCode: 'ORDER_FIXTURE_1',
      items: [JSON.stringify({ user: 'fixture-user', password: 'fixture-password' })],
    });
    expect(JSON.stringify(fetchImpl.mock.calls)).not.toContain('fixture-password');
  });

  it('keeps paid responses pending and never retries ambiguous statuses', async () => {
    const paid = new CanbosoPurchaseProvider({
      buyerKey: 'fixture-buyer-key',
      enabled: true,
      fetchImpl: async () => response(completed('paid')),
    });
    await expect(paid.purchase(input)).resolves.toMatchObject({
      kind: 'PENDING',
      supplierOrderCode: 'ORDER_FIXTURE_1',
    });
    const fetchImpl = vi.fn(async () => response({ success: false, code: 'ORDER_IN_PROGRESS' }, 409));
    const conflict = new CanbosoPurchaseProvider({ buyerKey: 'fixture-buyer-key', enabled: true, fetchImpl });
    await expect(conflict.purchase(input)).resolves.toMatchObject({
      kind: 'AMBIGUOUS',
      reason: 'IDEMPOTENCY_OR_INVENTORY_CONFLICT',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('requires the same durable key and validates product-specific inputs before POST', async () => {
    expect(newCanbosoIdempotencyKey()).toMatch(/^cb_[A-Za-z0-9]{32}$/);
    const fetchImpl = vi.fn();
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-buyer-key', enabled: true, fetchImpl });
    const { idempotencyKey: _discarded, ...withoutKey } = input;
    await expect(provider.purchase(withoutKey)).resolves.toMatchObject({
      reason: 'IDEMPOTENCY_KEY_REQUIRED',
    });
    await expect(provider.purchase({
      ...input,
      productId: 'slot_chatgpt_business',
      productType: 'slot',
      customerEmail: 'fixture@example.invalid',
    })).resolves.toMatchObject({ reason: 'PURCHASE_INPUT_INVALID' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 404, 409, 429, 503])('classifies HTTP %s without a retry', async (status) => {
    const fetchImpl = vi.fn(async () => response({ success: false, message: 'private-message' }, status));
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-key', enabled: true, fetchImpl });
    const result = await provider.purchase(input);
    expect(result.kind).toBe([400, 401, 403, 404].includes(status) ? 'DEFINITIVE_FAILURE' : 'AMBIGUOUS');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain('private-message');
    if (status === 401 || status === 403) {
      await provider.purchase(input);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it('propagates Retry-After to the shared penalty store without retrying', async () => {
    const penalize = vi.fn(async () => {});
    const fetchImpl = vi.fn(async () => response({}, 429, { 'retry-after': '3600' }));
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-key', enabled: true, fetchImpl, penalize });
    expect((await provider.purchase(input)).kind).toBe('AMBIGUOUS');
    expect(penalize).toHaveBeenCalledWith(3_600_000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each(['socket-reset', 'timeout'])('keeps %s after dispatch unknown without retry', async () => {
    const fetchImpl = vi.fn(async () => { throw new Error('private-transport-data'); });
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-key', enabled: true, fetchImpl });
    expect((await provider.purchase(input)).kind).toBe('AMBIGUOUS');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await provider.findHistoricalPurchase(input)).toEqual({ kind: 'NOT_SUPPORTED' });
  });

  it.each(['identity', 'amount', 'bonus', 'partial', 'unknown', 'malformed'])('rejects unsafe %s evidence', async (scenario) => {
    const body = completed();
    if (scenario === 'identity') body.order.productId = 'different';
    if (scenario === 'amount') body.payment.originalAmount = 1;
    if (scenario === 'bonus') { body.order.bonusQuantity = 1; body.order.finalQuantity = 2; }
    if (scenario === 'partial') body.delivery.accounts = [];
    if (scenario === 'unknown') body.order.status = 'future-status';
    const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-key', enabled: true,
      fetchImpl: async () => response(scenario === 'malformed' ? {} : body) });
    expect((await provider.purchase(input)).kind).toBe('AMBIGUOUS');
  });

  it('uses only the injected transport, preserves input identity and removes echoed keys', async () => {
    const native = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('REAL_POST_FORBIDDEN'));
    try {
      const body = { ...completed('paid'), echoed: { key: 'fixture-key' } };
      const fetchImpl = vi.fn(async () => response(body));
      const provider = new CanbosoPurchaseProvider({ buyerKey: 'fixture-key', enabled: true, fetchImpl });
      const result = await provider.purchase(input);
      expect(JSON.stringify(result)).not.toContain('fixture-key');
      expect(native).toHaveBeenCalledTimes(0);
      expect(canbosoPurchaseInputFingerprint(input)).toBe(canbosoPurchaseInputFingerprint({ ...input, idempotencyKey: 'other-key' }));
      expect(canbosoPurchaseInputFingerprint(input)).not.toBe(canbosoPurchaseInputFingerprint({ ...input, quantity: 2 }));
    } finally { native.mockRestore(); }
  });
});
