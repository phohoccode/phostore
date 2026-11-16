import { describe, expect, it, vi } from 'vitest';
import {
  SumistoreClient, SumistoreSupplierAdapter, LiveCatalogSource, LivePartnerPurchaseProvider,
  SupplierRegistry, SupplierError, supplierErrorCode, SupplierAvailabilityService,
} from './index.js';
import { fixtureProduct, fixturePage, fixtureCategories, fixtureBalance } from './fixtures.js';
import { syntheticPurchaseBody } from './purchase.js';

const input = { productId: 'p_synthetic', quantity: 1, partnerRef: 'safe_ref', unitCostVnd: 10000 };
function client(fetchImpl: (url: string | URL, init?: RequestInit) => Promise<Response>) {
  return new SumistoreClient({ liveReadOnly: true, apiKey: 'isolated-only', minIntervalMs: 0, maxRetries: 0, fetchImpl });
}

describe('canonical SumiStore adapter compatibility', () => {
  it('preserves normalized products, pagination, detail, categories, wallet and stock semantics', async () => {
    const transport = vi.fn(async (url: string | URL) => {
      const path = new URL(url).pathname;
      if (path.endsWith('/categories')) return Response.json(fixtureCategories);
      if (path.endsWith('/balance')) return Response.json(fixtureBalance);
      if (path.endsWith('/p_synthetic')) return Response.json({ success: true, code: 'OK', data: fixtureProduct });
      return Response.json(fixturePage());
    });
    const shared = client(transport);
    const old = new LiveCatalogSource(shared);
    const registry = new SupplierRegistry().register(new SumistoreSupplierAdapter(shared));
    const source = registry.catalog('sumistore');
    expect(await source.products({page: 1, limit: 2})).toEqual(await old.products({page: 1, limit: 2}));
    expect(await source.product(input.productId)).toEqual(await old.product(input.productId));
    expect(await source.categories()).toEqual(await old.categories());
    expect(await source.balance()).toBe(await old.balance());
    expect(registry.require('sumistore').capabilities.idempotency).toBe('unverified');
    expect(await registry.orderHistory('sumistore')).toHaveLength(1);
    expect(transport.mock.calls.every(([url]) => new URL(url).origin === 'https://sumistore.me')).toBe(true);
  });

  it.each([[401, 'authentication'], [403, 'authentication'], [429, 'rate_limited'], [503, 'unavailable']] as const)(
    'maps HTTP %s into a bounded typed error and preserves the legacy operational code', async (status, code) => {
      const shared = client(async () => new Response('PRIVATE_BODY_PASSWORD', {status, headers: {'retry-after':'2'}}));
      const adapter = new SumistoreSupplierAdapter(shared);
      let error: unknown;
      try { await adapter.getBalance(); } catch (caught) { error = caught; }
      expect(error).toBeInstanceOf(SupplierError);
      expect(error).toMatchObject({supplierId: 'sumistore', code, retryAfterMs: 2000});
      expect(JSON.stringify(error)).not.toMatch(/PRIVATE_BODY|isolated-only/);
      const availability = await new SupplierAvailabilityService({product: adapter.getProduct.bind(adapter)}).check('p_synthetic', 1);
      expect(availability.reason).toBe(status === 401 ? 'SUPPLIER_UNAUTHORIZED' : `SUPPLIER_HTTP_${status}`);
    },
  );

  it('keeps purchase normalization and one-dispatch unknown outcomes unchanged', async () => {
    const transport = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      expect(init?.headers).toMatchObject({'X-Partner-API-Key': 'isolated-only'});
      expect(JSON.parse(String(init?.body))).toEqual({product_id: input.productId, quantity: 1, partner_ref: input.partnerRef});
      return Response.json(syntheticPurchaseBody(input), {status: 201});
    });
    const shared = client(transport);
    const adapter = new SumistoreSupplierAdapter(shared);
    const old = new LivePartnerPurchaseProvider({apiKey: '', client: shared});
    expect(await adapter.purchaseProvider.purchase(input)).toEqual(await old.purchase(input));
    const broken = vi.fn(async () => {throw new Error('SECRET_UNKNOWN');});
    const unknown = new SumistoreSupplierAdapter(client(broken));
    expect(await unknown.purchaseProvider.purchase(input)).toEqual({kind:'AMBIGUOUS', httpStatus:null, reason:'PURCHASE_TIMEOUT_UNKNOWN'});
    expect(broken).toHaveBeenCalledTimes(1);
  });

  it('does not equate successful HTTP status or pending supplier status with delivery', async () => {
    for (const status of [200, 201, 202]) {
      const adapter = new SumistoreSupplierAdapter(client(async () => Response.json({status:'paid'}, {status})));
      expect((await adapter.purchaseProvider.purchase(input)).kind).toBe('AMBIGUOUS');
    }
    expect(supplierErrorCode(0,'INSUFFICIENT_SUPPLIER_BALANCE')).toBe('insufficient_balance');
    expect(supplierErrorCode(0,'SUPPLIER_STOCK_UNAVAILABLE')).toBe('out_of_stock');
    expect(supplierErrorCode(0,'PURCHASE_TIMEOUT_UNKNOWN')).toBe('timeout_unknown');
    expect(supplierErrorCode(202,'SUPPLIER_PENDING')).toBe('reconciliation_required');
  });
});
