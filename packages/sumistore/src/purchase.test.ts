import { describe, it, expect, vi } from 'vitest';
import {
  FakePartnerPurchaseProvider,
  BlockedLivePartnerPurchaseProvider,
  normalizePurchase,
  parseEntitlement,
  syntheticPurchaseBody,
  partnerPurchaseRequest,
} from './purchase.js';
import { SupplierHttpError, SumistoreClient } from './index.js';
const input = { productId: 'p_TEST', quantity: 1, partnerRef: 'TEST_REF', unitCostVnd: 10000 };
describe('P05 Partner purchase contract without network', () => {
  const observed = (
    value = JSON.stringify({ accessToken: 'ISOLATED_ONLY_' + 'x'.repeat(4500) }, null, 2),
  ) => ({
    success: true,
    code: 'ORDER_COMPLETED',
    data: {
      order_code: 'ORDER_OBSERVED_FIXTURE',
      partner_ref: input.partnerRef,
      product_id: input.productId,
      quantity: 1,
      currency: 'VND',
      total_amount: input.unitCostVnd,
      plain_accounts: value,
      items: [{ index: 1, raw: value, key: value }],
    },
  });
  const observedAccounts = (quantity = 1) => {
    const items = Array.from({ length: quantity }, (_, i) => {
      const email = `fixture-${i}@example.invalid`;
      const password = `ISOLATED_PASSWORD_${i}`;
      const two_factor = `ISOLATED_2FA_${i}`;
      return {
        index: i + 1,
        raw: [email, password, two_factor].join('|'),
        email,
        password,
        two_factor,
      };
    });
    return {
      success: true,
      code: 'ORDER_COMPLETED',
      data: {
        order_code: 'ORDER_ACCOUNT_FIXTURE',
        partner_ref: input.partnerRef,
        product_id: input.productId,
        quantity,
        currency: 'VND',
        total_amount: input.unitCostVnd * quantity,
        plain_accounts: items.map((item) => item.raw).join('\n'),
        items,
      },
    };
  };
  it('accepts observed 200 email/password/2FA without key and preserves exact raw accounts for quantities 1/2/3/5/10', () => {
    for (const quantity of [1, 2, 3, 5, 10]) {
      const body = observedAccounts(quantity);
      expect(normalizePurchase({ ...input, quantity }, 200, body)).toEqual({
        kind: 'CONFIRMED',
        httpStatus: 200,
        supplierOrderCode: body.data.order_code,
        items: body.data.items.map((item) => item.raw),
      });
    }
    const body = observedAccounts();
    Reflect.deleteProperty(body.data.items[0]!, 'two_factor');
    body.data.items[0]!.raw = [body.data.items[0]!.email, body.data.items[0]!.password].join('|');
    body.data.plain_accounts = body.data.items[0]!.raw;
    expect(normalizePurchase(input, 200, body).kind).toBe('CONFIRMED');
  });
  it('refuses conflicting or partial 200 account fields instead of falling back to raw', () => {
    const changes = [
      (body: ReturnType<typeof observedAccounts>) => {
        body.data.items[0]!.password = 'DIFFERENT';
      },
      (body: ReturnType<typeof observedAccounts>) => {
        Reflect.deleteProperty(body.data.items[0]!, 'password');
      },
      (body: ReturnType<typeof observedAccounts>) => {
        Reflect.deleteProperty(body.data.items[0]!, 'email');
      },
      (body: ReturnType<typeof observedAccounts>) => {
        body.data.items[0]!.two_factor = 'DIFFERENT';
      },
      (body: ReturnType<typeof observedAccounts>) => {
        body.data.items[0]!.password = 'password\u202eabc';
      },
    ];
    for (const change of changes) {
      const body = observedAccounts();
      change(body);
      expect(normalizePurchase(input, 200, body).kind).toBe('AMBIGUOUS');
    }
    const body = observedAccounts();
    Object.assign(body.data.items[0]!, { key: 'CONTRADICTORY_KEY' });
    expect(normalizePurchase(input, 200, body).kind).toBe('AMBIGUOUS');
    body.data.items[0]!.index = 2;
    expect(normalizePurchase(input, 200, body).kind).toBe('AMBIGUOUS');
  });
  it('normalizes raw, key, optional empty metadata, structured accounts, JSON and multiline text independently', () => {
    const json = JSON.stringify({ token: 'ISOLATED_ONLY' }, null, 2);
    const multiline = 'ISOLATED_LINE_1\r\nISOLATED_LINE_2\n' + 'x'.repeat(1800);
    const variants = [
      { item: { raw: 'RAW_ONLY' }, expected: 'RAW_ONLY' },
      { item: { key: 'KEY_ONLY' }, expected: 'KEY_ONLY' },
      {
        item: {
          raw: 'KEY_WITH_EMPTY_METADATA',
          key: null,
          email: null,
          password: '',
          two_factor: null,
        },
        expected: 'KEY_WITH_EMPTY_METADATA',
      },
      {
        item: { email: 'fixture@example.invalid', password: 'ISOLATED_PASSWORD', two_factor: null },
        expected: 'fixture@example.invalid|ISOLATED_PASSWORD',
      },
      { item: { raw: json }, expected: json },
      { item: { key: json }, expected: json },
      { item: { raw: multiline }, expected: multiline },
    ];
    for (const variant of variants) {
      const body = {
        ...observed().data,
        items: [{ index: 1, ...variant.item }],
        plain_accounts: variant.expected,
      };
      expect(
        normalizePurchase(input, 200, { success: true, code: 'ORDER_COMPLETED', data: body }),
      ).toMatchObject({ kind: 'CONFIRMED', items: [variant.expected] });
      expect(
        normalizePurchase(input, 201, {
          success: true,
          code: 'ORDER_COMPLETED',
          data: { ...body, plain_accounts: null, items: [variant.item] },
        }),
      ).toMatchObject({ kind: 'CONFIRMED', items: [variant.expected] });
    }
    for (const item of [
      {},
      { key: null, raw: '', email: '', password: null },
      { raw: ' ' },
      { key: 'https://unverified.invalid/file' },
    ]) {
      expect(
        normalizePurchase(input, 200, {
          success: true,
          code: 'ORDER_COMPLETED',
          data: { ...observed().data, items: [{ index: 1, ...item }] },
        }).kind,
      ).toBe('AMBIGUOUS');
    }
    for (const value of [json, multiline]) {
      const body = syntheticPurchaseBody(input);
      body.order.accounts = [value];
      Reflect.deleteProperty(body.order, 'account_items');
      expect(normalizePurchase(input, 201, body)).toMatchObject({
        kind: 'CONFIRMED',
        items: [value],
      });
      expect(normalizePurchase(input, 200, body)).toMatchObject({
        kind: 'CONFIRMED',
        items: [value],
      });
    }
    for (const variant of variants) {
      const body = {
        ...syntheticPurchaseBody(input).order,
        accounts: [variant.expected],
        account_items: [variant.item],
      };
      expect(
        normalizePurchase(input, 201, { success: true, code: 'ORDER_COMPLETED', order: body }),
      ).toMatchObject({ kind: 'CONFIRMED', items: [variant.expected] });
      body.accounts[0] = 'CONTRADICTORY_LIST';
      expect(
        normalizePurchase(input, 201, { success: true, code: 'ORDER_COMPLETED', order: body }).kind,
      ).toBe('AMBIGUOUS');
    }
  });
  it('normalizes explicit URL, base64 and file supplier formats without fetching or path traversal', () => {
    const base64 = Buffer.from('PDF_OR_BINARY_FIXTURE', 'utf8').toString('base64');
    const cases = [
      { item: { url: 'https://accounts.example.test/redeem/abc' }, kind: 'url' },
      {
        item: { base64, filename: 'credential.pdf', mime_type: 'application/pdf' },
        kind: 'file',
      },
      {
        item: { file: { name: 'credential.txt', mimeType: 'text/plain', data: base64 } },
        kind: 'file',
      },
    ] as const;
    for (const value of cases) {
      const result = normalizePurchase(input, 200, {
        success: true,
        code: 'ORDER_COMPLETED',
        data: {
          ...observed().data,
          plain_accounts: null,
          items: [{ index: 1, ...value.item }],
        },
      });
      expect(result.kind).toBe('CONFIRMED');
      if (result.kind === 'CONFIRMED') expect(parseEntitlement(result.items[0]!).kind).toBe(value.kind);
    }
    for (const item of [
      { url: 'http://127.0.0.1/private' },
      { url: 'https://sumistore.me/private' },
      { base64, filename: '../escape.txt', mime_type: 'text/plain' },
      { base64: '%%%not-base64%%%', filename: 'credential.txt', mime_type: 'text/plain' },
    ]) {
      expect(
        normalizePurchase(input, 200, {
          success: true,
          code: 'ORDER_COMPLETED',
          data: { ...observed().data, plain_accounts: null, items: [{ index: 1, ...item }] },
        }).kind,
      ).toBe('AMBIGUOUS');
    }
  });
  it('accepts observed 200 data envelope and preserves long JSON bytes exactly', () => {
    const body = observed();
    expect(normalizePurchase(input, 200, body)).toEqual({
      kind: 'CONFIRMED',
      httpStatus: 200,
      supplierOrderCode: body.data.order_code,
      items: [body.data.items[0]!.raw],
    });
    expect(normalizePurchase(input, 200, { success: true })).toMatchObject({ kind: 'AMBIGUOUS' });
    expect(normalizePurchase(input, 202, body)).toMatchObject({ kind: 'AMBIGUOUS' });
  });
  it('rejects mismatched binding, price, quantity, duplicate representations and oversized JSON', () => {
    const mutations = [
      (b: ReturnType<typeof observed>) => {
        b.data.partner_ref = 'OTHER';
      },
      (b: ReturnType<typeof observed>) => {
        b.data.product_id = 'OTHER';
      },
      (b: ReturnType<typeof observed>) => {
        b.data.quantity = 2;
      },
      (b: ReturnType<typeof observed>) => {
        b.data.total_amount++;
      },
      (b: ReturnType<typeof observed>) => {
        b.data.currency = 'USD';
      },
      (b: ReturnType<typeof observed>) => {
        b.data.items[0]!.key = 'OTHER';
      },
      (b: ReturnType<typeof observed>) => {
        b.data.items[0]!.index = 2;
      },
      (b: ReturnType<typeof observed>) => {
        b.data.items = [];
      },
      (b: ReturnType<typeof observed>) => {
        b.data.plain_accounts = 'OTHER';
      },
    ];
    for (const mutate of mutations) {
      const body = observed();
      mutate(body);
      expect(normalizePurchase(input, 200, body).kind).toBe('AMBIGUOUS');
    }
    expect(
      normalizePurchase(input, 200, observed(JSON.stringify({ token: 'x'.repeat(70000) }))).kind,
    ).toBe('AMBIGUOUS');
  });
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
  it('preserves bounded shared-transport classifications without leaking provider data', async () => {
    for (const [status, code, reason] of [
      [503, 'circuit_open', 'SUPPLIER_CIRCUIT_OPEN'],
      [200, 'response_too_large', 'SUPPLIER_RESPONSE_TOO_LARGE'],
      [0, 'purchase_unknown', 'PURCHASE_TIMEOUT_UNKNOWN'],
      [0, 'PRIVATE_PROVIDER_VALUE', 'SUPPLIER_TRANSPORT_UNKNOWN'],
    ] as const) {
      const client = {
        purchaseOnce: vi.fn(async () => {
          throw new SupplierHttpError(status, code);
        }),
      } as unknown as SumistoreClient;
      await expect(
        new BlockedLivePartnerPurchaseProvider({ apiKey: 'TEST_KEY', client }).purchase(input),
      ).resolves.toEqual({ kind: 'AMBIGUOUS', httpStatus: status || null, reason });
    }
  });
  it('refuses lossy UTF-8 instead of confirming corrupted text or JSON credentials', () => {
    for (const value of ['key_\ud800', 'key_\udfff', '{"key":"\ud800"}']) {
      const body = observed(value);
      expect(normalizePurchase(input, 200, body).kind).toBe('AMBIGUOUS');
    }
    const exact = ' Tiếng Việt 🧾\r\nKEY|a:b\t&`_  ';
    expect(normalizePurchase(input, 200, observed(exact))).toMatchObject({
      kind: 'CONFIRMED',
      items: [exact],
    });
  });
  it('rejects invalid wire UTF-8 before replacement characters can become a confirmed entitlement', async () => {
    const body = Buffer.from(JSON.stringify(observed('WIRE_SENTINEL')));
    body[body.indexOf('WIRE_SENTINEL')] = 0xff;
    const fetchImpl = vi.fn(async () => new Response(body, { status: 200 }));
    const client = new SumistoreClient({
      liveReadOnly: true,
      apiKey: 'ISOLATED_KEY',
      fetchImpl,
      minIntervalMs: 0,
    });
    const provider = new BlockedLivePartnerPurchaseProvider({ apiKey: 'ISOLATED_KEY', client });
    expect(await provider.purchase(input)).toEqual({
      kind: 'AMBIGUOUS',
      httpStatus: 200,
      reason: 'SUPPLIER_INVALID_ENCODING',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    vi.stubGlobal('fetch', fetchImpl);
    try {
      expect(
        (await new BlockedLivePartnerPurchaseProvider({ apiKey: 'ISOLATED_KEY' }).purchase(input))
          .kind,
      ).toBe('AMBIGUOUS');
      expect(fetchImpl).toHaveBeenCalledTimes(2);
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
  it('performs read-only historical lookup only when the caller supplies the full purchase binding', async () => {
    const history = {
      data: [
        {
          order_code: 'HISTORICAL_ORDER',
          partner_ref: input.partnerRef,
          product_id: input.productId,
          quantity: input.quantity,
          currency: 'VND',
          total_amount: input.unitCostVnd,
          items: [{ raw: 'HISTORICAL_ENTITLEMENT' }],
        },
      ],
    };
    const orders = vi.fn(async () => history);
    const provider = new BlockedLivePartnerPurchaseProvider({
      apiKey: 'ISOLATED_KEY',
      client: { orders } as unknown as SumistoreClient,
    });
    expect(await provider.findHistoricalPurchase('TEST_REF')).toEqual({ kind: 'NOT_SUPPORTED' });
    await expect(provider.findHistoricalPurchase(input)).resolves.toMatchObject({
      kind: 'CONFIRMED',
      supplierOrderCode: 'HISTORICAL_ORDER',
      items: ['HISTORICAL_ENTITLEMENT'],
    });
    expect(orders).toHaveBeenCalledTimes(1);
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
