import { describe, it, expect, vi } from 'vitest';
import {
  FakePartnerPurchaseProvider,
  BlockedLivePartnerPurchaseProvider,
  normalizePurchase,
  syntheticPurchaseBody,
  partnerPurchaseRequest,
} from './purchase.js';
const input = { productId: 'p_TEST', quantity: 1, partnerRef: 'TEST_REF', unitCostVnd: 10000 };
describe('P05 Partner purchase contract without network', () => {
  it('matches documented Partner header/body, refuses origins and classifies transport uncertainty', async () => {
    const transport = vi.fn(() => {
      throw new Error('NO_NETWORK');
    });
    vi.stubGlobal('fetch', transport);
    try {
      const plan = partnerPurchaseRequest(input, 'TEST_KEY');
      expect(plan.url).toBe('https://sumistore.me/api/partner/v1/orders');
      expect(plan.init.redirect).toBe('error');
      expect(plan.init.headers['X-Partner-API-Key']).toBe('TEST_KEY');
      expect(JSON.parse(plan.init.body)).toEqual({
        product_id: 'p_TEST',
        quantity: 1,
        partner_ref: 'TEST_REF',
      });
      expect(() => partnerPurchaseRequest(input, 'TEST_KEY', 'https://evil.test')).toThrow();
      await expect(
        new BlockedLivePartnerPurchaseProvider({ apiKey: 'TEST_KEY' }).purchase(input),
      ).resolves.toMatchObject({ kind: 'AMBIGUOUS', reason: 'TRANSPORT_OR_SCHEMA_UNKNOWN' });
      expect(transport).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('duplicates accounts and account_items once, strips metadata, rejects inconsistency and unsupported async', () => {
    const body = syntheticPurchaseBody(input),
      result = normalizePurchase(input, 201, body);
    expect(result.kind).toBe('CONFIRMED');
    if (result.kind !== 'CONFIRMED') throw new Error('TEST_EXPECTED_CONFIRMED');
    expect(result.items).toHaveLength(1);
    expect(JSON.stringify(result.items)).not.toMatch(
      /sumistore|SUPPLIER_SOURCE|remaining_balance|supplier_url/,
    );
    body.order.account_items[0]!.raw = 'DIFFERENT';
    expect(normalizePurchase(input, 201, body)).toMatchObject({
      kind: 'AMBIGUOUS',
      reason: 'CONFLICTING_ITEMS',
    });
    expect(normalizePurchase(input, 202, {})).toMatchObject({
      kind: 'AMBIGUOUS',
      reason: 'UNSUPPORTED_ASYNC',
    });
  });
  it('never silently repairs credentials or accepts empty/duplicate/partial/oversized/unsafe content', () => {
    for (const value of [
      '',
      '<script>secret</script>',
      'https://sumistore.me/private',
      'password\u202eabc',
      'password\u0000abc',
      'x'.repeat(1600),
    ]) {
      const body = syntheticPurchaseBody(input);
      body.order.account_items[0]!.password = value;
      expect(normalizePurchase(input, 201, body).kind).toBe('AMBIGUOUS');
    }
    const twice = { ...input, quantity: 2 },
      body = syntheticPurchaseBody(twice);
    body.order.accounts[1] = body.order.accounts[0]!;
    body.order.account_items[1] = { ...body.order.account_items[0]! };
    expect(normalizePurchase(twice, 201, body)).toMatchObject({
      kind: 'AMBIGUOUS',
      reason: 'MISSING_ITEMS',
    });
  });
  it('stable fake ref simulates duplicate requests and commit-then-socket-loss', async () => {
    const p = new FakePartnerPurchaseProvider();
    expect((await p.purchase(input)).kind).toBe('CONFIRMED');
    expect(await p.purchase(input)).toMatchObject({ kind: 'AMBIGUOUS', reason: 'DUPLICATE_REF' });
    expect(p.commits).toBe(1);
    const lost = new FakePartnerPurchaseProvider('socket_after_commit');
    expect((await lost.purchase(input)).kind).toBe('AMBIGUOUS');
    expect(lost.commits).toBe(1);
    expect(await lost.findHistoricalPurchase('TEST_REF')).toEqual({ kind: 'NOT_SUPPORTED' });
  });
  it('rejects contradictory or partial structured credentials even when raw/accounts agree', () => {
    for (const change of [
      (body: ReturnType<typeof syntheticPurchaseBody>) => {
        body.order.account_items[0]!.password = 'DIFFERENT_PASSWORD';
      },
      (body: ReturnType<typeof syntheticPurchaseBody>) => {
        Reflect.deleteProperty(body.order.account_items[0]!, 'password');
      },
      (body: ReturnType<typeof syntheticPurchaseBody>) => {
        body.order.accounts[0] = body.order.account_items[0]!.raw = 'SOURCE_SENTINEL';
      },
    ]) {
      const body = syntheticPurchaseBody(input);
      change(body);
      expect(normalizePurchase(input, 201, body).kind).toBe('AMBIGUOUS');
    }
    const body = syntheticPurchaseBody(input);
    const result = normalizePurchase(input, 201, body);
    expect(result.kind).toBe('CONFIRMED');
    if (result.kind === 'CONFIRMED') expect(result.items).toEqual(body.order.accounts);
  });
});
