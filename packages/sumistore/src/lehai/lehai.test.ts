import test from 'node:test';
import assert from 'node:assert/strict';
import { LehaiClient, LehaiError } from './lehai.client.js';
import { LehaiSupplierAdapter, createLehaiSupplierAdapter } from './lehai.adapter.js';
import { stripTgEmojiMarkup } from './lehai.schema.js';
import { classifyLehaiCategory } from './lehai.category.js';
import { LehaiPurchaseProvider, lehaiPurchaseInputFingerprint } from './lehai.purchase.js';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

test('stripTgEmojiMarkup strips Telegram custom emoji tags cleanly', () => {
  assert.equal(
    stripTgEmojiMarkup('<tg-emoji emoji-id="5368324170671202286">⭐</tg-emoji> ChatGPT Plus'),
    '⭐ ChatGPT Plus',
  );
  assert.equal(stripTgEmojiMarkup('<tg-emoji emoji-id="123"></tg-emoji> CDK Plus'), 'CDK Plus');
});

test('LehaiSupplierAdapter maps instant, slot, chatgpt_business, and flags unsupported slotMonths', async () => {
  const seenHeaders: Array<HeadersInit | undefined> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    seenHeaders.push(init?.headers);
    const url = String(input);
    if (url.endsWith('/api/telegram-buyer/products')) {
      return jsonResponse({
        success: true,
        lang: 'vi',
        walletCurrency: 'VND',
        products: [
          {
            _id: 'cdk_plus_1m',
            product_name: '<tg-emoji emoji-id="1"></tg-emoji> CDK ChatGPT Plus 1 Tháng',
            product_name_raw: 'CDK ChatGPT Plus 1 Tháng',
            pricing: 50000,
            description: 'Tài khoản active sẵn',
            description_raw: 'Tài khoản active sẵn',
            walletCurrency: 'VND',
            walletPricing: 50000,
            walletPricingText: '50.000 VND',
            usdPricing: 2,
            purchaseType: 'instant',
            requiresCustomerEmail: false,
            requiresSlotMonths: false,
            stats: { available: 12 },
          },
          {
            _id: 'team_invite_single',
            product_name: 'Slot Invite 1 Email',
            pricing: 35000,
            description: 'Gửi lời mời vào email',
            walletCurrency: 'VND',
            walletPricing: 35000,
            purchaseType: 'instant',
            requiresCustomerEmail: true,
            quantityFixed: 1,
            stats: { available: 5 },
          },
          {
            _id: 'chatgpt_business',
            product_name: 'ChatGPT Business Slot',
            pricing: 60000,
            description: 'Mời theo danh sách email',
            walletCurrency: 'VND',
            walletPricing: 60000,
            purchaseType: 'chatgpt_business',
            purchaseEndpoint: '/api/telegram-buyer/chatgpt-business/orders',
            requiresCustomerEmails: true,
            asynchronousDelivery: true,
            stats: { available: 8 },
          },
          {
            _id: 'slot_multi_month',
            product_name: 'Gói nhiều tháng',
            pricing: 90000,
            description: 'Chọn số tháng',
            walletCurrency: 'VND',
            walletPricing: 90000,
            requiresSlotMonths: true,
            slotDurations: [1, 3],
            stats: { available: 4 },
          },
        ],
      });
    }
    if (url.endsWith('/api/telegram-buyer/balance')) {
      return jsonResponse({
        success: true,
        lang: 'vi',
        walletCurrency: 'VND',
        balance: 250000,
        balanceText: '250.000 VND',
        walletStatus: 'active',
        updatedAt: '2026-12-04T12:00:00Z',
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const adapter = createLehaiSupplierAdapter({ apiKey: 'tgb_test_secret_key_1234', fetchImpl });
  assert.equal(adapter.status, 'enabled');

  const offers = await adapter.getOffers();
  assert.equal(offers.length, 4);

  assert.equal(offers[0]!.title, 'CDK ChatGPT Plus 1 Tháng');
  assert.equal(offers[0]!.productType, 'account');
  assert.equal(offers[0]!.price.amount, '50000');
  assert.equal(offers[0]!.stockCount, 12);
  assert.equal(offers[0]!.metadata.categoryId, 'chatgpt');
  assert.equal(offers[0]!.metadata.categoryName, 'ChatGPT');

  assert.equal(offers[1]!.productType, 'slot');
  assert.deepEqual(offers[1]!.metadata.purchaseRequirements, {
    customerEmail: true,
    quantityFixed: 1,
  });

  assert.equal(offers[2]!.productType, 'upgrade_account');
  assert.deepEqual(offers[2]!.metadata.purchaseRequirements, {
    customerAccounts: true,
    customerAccountEmailFormat: true,
  });
  assert.equal(offers[2]!.metadata.lehaiPurchaseType, 'chatgpt_business');
  assert.equal(offers[2]!.metadata.categoryId, 'chatgpt');
  assert.equal(offers[2]!.metadata.categoryName, 'ChatGPT');

  assert.equal(offers[3]!.metadata.unsupportedReason, 'SLOT_MONTHS_UNVERIFIED');

  const wallet = await adapter.getWallet();
  assert.equal(wallet.money.currency, 'VND');
  assert.equal(wallet.money.amount, '250000');
  assert.equal(await adapter.getBalance(), 250000);

  const firstHeaders = seenHeaders[0] as Record<string, string>;
  assert.equal(firstHeaders['X-API-Key'], 'tgb_test_secret_key_1234');
});

test('LehaiPurchaseProvider handles instant link/credential delivery and error semantics', async () => {
  const secret = 'tgb_live_secret_999999';
  let mode: 'link' | 'cred' | 'channel_required' | 'in_progress' | 'out_of_stock' = 'link';

  const fetchImpl: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    assert.equal(typeof body.idempotency_key, 'string');
    if (mode === 'channel_required') {
      return jsonResponse(
        { detail: 'join @lehaipreshopnoti', errorCode: 'CHANNEL_MEMBERSHIP_REQUIRED' },
        403,
        { 'X-Error-Code': 'CHANNEL_MEMBERSHIP_REQUIRED' },
      );
    }
    if (mode === 'in_progress') {
      return jsonResponse(
        { detail: 'purchase already in progress', errorCode: 'PURCHASE_IN_PROGRESS' },
        409,
        { 'X-Error-Code': 'PURCHASE_IN_PROGRESS' },
      );
    }
    if (mode === 'out_of_stock') {
      return jsonResponse(
        { detail: 'inventory not enough', errorCode: 'INVENTORY_NOT_ENOUGH' },
        409,
        { 'X-Error-Code': 'INVENTORY_NOT_ENOUGH' },
      );
    }
    return jsonResponse({
      success: true,
      lang: 'vi',
      walletCurrency: 'VND',
      orderCode: 'ord_lh_20261204_001',
      productType: 'cdk_plus_1m',
      quantity: 1,
      bonusQuantity: 0,
      finalQuantity: 1,
      originalAmount: 50000,
      discountPercent: 0,
      discountAmount: 0,
      amount: 50000,
      amountText: '50.000 VND',
      balance: 200000,
      balanceText: '200.000 VND',
      deliveredAccounts:
        mode === 'link'
          ? [{ user: 'https://redeem.example.com/abc', password: null, verifyEmail: null, deliveredAt: '2026-12-04T12:00:00Z' }]
          : [{ user: 'acc@example.com', password: 'pw-123', verifyEmail: 'rec@example.com', deliveredAt: '2026-12-04T12:00:00Z' }],
    });
  };

  const client = new LehaiClient({ apiKey: secret, fetchImpl, maxRetries: 0 });
  const provider = new LehaiPurchaseProvider(client, { enabled: true, secret });
  const baseInput = {
    productId: 'cdk_plus_1m',
    quantity: 1,
    unitCostVnd: 50000,
    partnerRef: 'ref-1',
    idempotencyKey: 'lh_order_20261204_001',
    productType: 'account',
  };

  const linkRes = await provider.purchase(baseInput);
  assert.equal(linkRes.kind, 'CONFIRMED');
  if (linkRes.kind === 'CONFIRMED') {
    assert.equal(linkRes.supplierOrderCode, 'ord_lh_20261204_001');
    assert.equal(linkRes.items.length, 1);
  }

  mode = 'cred';
  const credRes = await provider.purchase(baseInput);
  assert.equal(credRes.kind, 'CONFIRMED');
  if (credRes.kind === 'CONFIRMED') {
    const parsed = JSON.parse(credRes.items[0]!) as Record<string, string>;
    assert.equal(parsed.user, 'acc@example.com');
    assert.equal(parsed.password, 'pw-123');
    assert.equal(parsed.verifyEmail, 'rec@example.com');
  }

  mode = 'channel_required';
  const chanRes = await provider.purchase(baseInput);
  assert.equal(chanRes.kind, 'DEFINITIVE_FAILURE');
  assert.equal(chanRes.reason, 'LEHAI_CHANNEL_MEMBERSHIP_REQUIRED');

  mode = 'out_of_stock';
  const oosRes = await provider.purchase(baseInput);
  assert.equal(oosRes.kind, 'DEFINITIVE_FAILURE');
  assert.equal(oosRes.reason, 'LEHAI_INVENTORY_NOT_ENOUGH');

  mode = 'in_progress';
  const inProgRes = await provider.purchase(baseInput);
  assert.equal(inProgRes.kind, 'AMBIGUOUS');
  assert.equal(inProgRes.reason, 'LEHAI_PURCHASE_IN_PROGRESS');
});

test('LehaiPurchaseProvider handles ChatGPT Business 202 async lifecycle and polling lookupOrder', async () => {
  let pollState: 'processing' | 'completed' | 'manual_review' | 'refunded' = 'processing';
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (init?.method === 'POST' && url.endsWith('/api/telegram-buyer/chatgpt-business/orders')) {
      const body = JSON.parse(String(init.body)) as { product_id: string; emails: string[] };
      assert.deepEqual(body.emails, ['a@example.com', 'b@example.com']);
      return jsonResponse(
        {
          success: true,
          orderCode: 'ord_biz_001',
          productType: 'chatgpt_business',
          quantity: 2,
          emails: body.emails,
          status: 'processing',
          terminal: false,
          message: 'Đang xử lý',
          walletCurrency: 'VND',
          amount: 120000,
          amountText: '120.000 VND',
          balance: 80000,
          balanceText: '80.000 VND',
          statusUrl: '/api/telegram-buyer/chatgpt-business/orders/ord_biz_001',
          createdAt: '2026-12-04T12:00:00Z',
          updatedAt: '2026-12-04T12:00:00Z',
          invitations: [
            { email: 'a@example.com', status: 'pending' },
            { email: 'b@example.com', status: 'pending' },
          ],
        },
        202,
      );
    }
    if (init?.method === 'GET' && url.endsWith('/api/telegram-buyer/chatgpt-business/orders/ord_biz_001')) {
      return jsonResponse({
        success: true,
        orderCode: 'ord_biz_001',
        productType: 'chatgpt_business',
        quantity: 2,
        emails: ['a@example.com', 'b@example.com'],
        status: pollState,
        terminal: pollState !== 'processing',
        message: 'Status update',
        walletCurrency: 'VND',
        amount: 120000,
        amountText: '120.000 VND',
        balance: 80000,
        balanceText: '80.000 VND',
        statusUrl: '/api/telegram-buyer/chatgpt-business/orders/ord_biz_001',
        createdAt: '2026-12-04T12:00:00Z',
        updatedAt: '2026-12-04T12:00:10Z',
        invitations:
          pollState === 'completed'
            ? [
                { email: 'a@example.com', status: 'invited' },
                { email: 'b@example.com', status: 'invited' },
              ]
            : [
                { email: 'a@example.com', status: 'pending' },
                { email: 'b@example.com', status: 'pending' },
              ],
      });
    }
    throw new Error(`Unexpected request: ${init?.method} ${url}`);
  };

  const client = new LehaiClient({ apiKey: 'tgb_test_biz_key', fetchImpl, maxRetries: 0 });
  const provider = new LehaiPurchaseProvider(client, { enabled: true });
  const input = {
    productId: 'chatgpt_business',
    quantity: 2,
    unitCostVnd: 60000,
    partnerRef: 'ref-biz-1',
    idempotencyKey: 'lh_biz_20261204_001',
    productType: 'upgrade_account',
    customerAccounts: ['A@example.com', 'b@example.com'],
    purchaseRequirements: { customerAccounts: true, customerAccountEmailFormat: true },
  };

  const created = await provider.purchase(input);
  assert.equal(created.kind, 'PENDING');
  if (created.kind === 'PENDING') {
    assert.equal(created.supplierOrderCode, 'ord_biz_001');
  }

  pollState = 'completed';
  const completed = await provider.lookupOrder(input, 'ord_biz_001');
  assert.equal(completed.kind, 'CONFIRMED');
  if (completed.kind === 'CONFIRMED') {
    assert.equal(completed.items.length, 2);
    const first = JSON.parse(completed.items[0]!) as Record<string, string>;
    assert.equal(first.orderCode, 'ord_biz_001');
    assert.equal(first.email, 'a@example.com');
    assert.equal(first.status, 'invited');
  }

  pollState = 'manual_review';
  const review = await provider.lookupOrder(input, 'ord_biz_001');
  assert.equal(review.kind, 'AMBIGUOUS');
  assert.equal(review.reason, 'LEHAI_MANUAL_REVIEW');

  pollState = 'refunded';
  const refunded = await provider.lookupOrder(input, 'ord_biz_001');
  assert.equal(refunded.kind, 'DEFINITIVE_FAILURE');
  assert.equal(refunded.reason, 'LEHAI_ORDER_REFUNDED');

  assert.match(lehaiPurchaseInputFingerprint(input), /^[a-f0-9]{64}$/);
});

test('LehaiClient propagates 429 Retry-After metadata', async () => {
  const fetchImpl: typeof fetch = async () =>
    jsonResponse({ detail: 'rate limit exceeded', errorCode: 'RATE_LIMIT_EXCEEDED' }, 429, {
      'Retry-After': '15',
      'X-Error-Code': 'RATE_LIMIT_EXCEEDED',
    });
  const client = new LehaiClient({ apiKey: 'tgb_test_429', fetchImpl, maxRetries: 0 });
  await assert.rejects(
    () => client.getBalance(),
    (error: unknown) =>
      error instanceof LehaiError &&
      error.code === 'RATE_LIMIT_EXCEEDED' &&
      error.httpStatus === 429 &&
      error.retryAfterMs === 15000,
  );
});

test('classifyLehaiCategory maps brand keywords, tools, emoji-id fallback, and default fallback', () => {
  const cases: Array<
    [
      { _id: string; product_name: string; icon?: string; purchaseType: 'instant' | 'chatgpt_business' },
      { id: string; name: string },
    ]
  > = [
    [{ _id: 'gptapbh1d', product_name: 'GPT PLUS GGPAY BH1D', purchaseType: 'instant' }, { id: 'chatgpt', name: 'ChatGPT' }],
    [{ _id: 'sms_chatgpt_us', product_name: 'Thuê số xác minh Codex', purchaseType: 'instant' }, { id: 'chatgpt', name: 'ChatGPT' }],
    [{ _id: 'biz_custom', product_name: 'Team Invite', purchaseType: 'chatgpt_business' }, { id: 'chatgpt', name: 'ChatGPT' }],
    [{ _id: 'tool_regchatgpt', product_name: 'TOOL REG CHATGPT BỀN', purchaseType: 'instant' }, { id: 'automation_tools', name: 'Công cụ tự động hóa' }],
    [{ _id: 'tool_gemini18m', product_name: ' JIO GEMINI LINK EXTRACTOR', purchaseType: 'instant' }, { id: 'automation_tools', name: 'Công cụ tự động hóa' }],
    [{ _id: 'cdk_xiaomi', product_name: 'CDK GG Pro Xiaomi 3M NW', purchaseType: 'instant' }, { id: 'gemini', name: 'Gemini' }],
    [{ _id: 'sale_link6mplus', product_name: 'Link GG Plus 6M', purchaseType: 'instant' }, { id: 'gemini', name: 'Gemini' }],
    [{ _id: 'capcutpro1m', product_name: 'Capcut Pro Team 1M BHF', purchaseType: 'instant' }, { id: 'capcut', name: 'CapCut' }],
    [{ _id: 'canvaprobhf', product_name: 'Slot Canva Pro 1Y BHF', purchaseType: 'instant' }, { id: 'canva', name: 'Canva' }],
    [{ _id: 'notionbusi3m', product_name: 'Code Notion Business 3M NW', purchaseType: 'instant' }, { id: 'notion', name: 'Notion' }],
    [{ _id: 'grokcursor', product_name: 'Grok + Cursor Premium 1M(W3D)', purchaseType: 'instant' }, { id: 'grok', name: 'Grok' }],
    [{ _id: 'slotm365_1ybhf', product_name: 'Slot M365 1Y BHF', purchaseType: 'instant' }, { id: 'microsoft_365', name: 'Microsoft 365' }],
    [{ _id: 'ytb_6m_bhff', product_name: 'Slot YTB 6M Premium BHF ', purchaseType: 'instant' }, { id: 'youtube', name: 'YouTube' }],
    [{ _id: 'link_super_duolingo_12m', product_name: 'Link Super 12M NW', purchaseType: 'instant' }, { id: 'duolingo', name: 'Duolingo' }],
    [{ _id: 'locketgold', product_name: 'Nâng Locket Gold 1 Năm', purchaseType: 'instant' }, { id: 'locket', name: 'Locket' }],
    [{ _id: 'linkedin_car3m', product_name: 'Promo Linkedin Career 3M NW', purchaseType: 'instant' }, { id: 'linkedin', name: 'LinkedIn' }],
    [{ _id: 'museai1b', product_name: 'MUSE AI 1B TOKEN NW', purchaseType: 'instant' }, { id: 'muse_ai', name: 'Muse AI' }],
    [{ _id: 'cookienetflix', product_name: 'NETFLIX PREMIUM 4K 1 THÁNG FW', purchaseType: 'instant' }, { id: 'netflix', name: 'Netflix' }],
    [{ _id: 'promo_go_mexico', product_name: 'Hotmail trắng live 6-12m', purchaseType: 'instant' }, { id: 'hotmail', name: 'Hotmail' }],
    [
      {
        _id: 'mystery_sku',
        product_name: 'Gói bí ẩn',
        icon: '<tg-emoji emoji-id="5364339557712020484"></tg-emoji>',
        purchaseType: 'instant',
      },
      { id: 'capcut', name: 'CapCut' },
    ],
    [{ _id: 'testapi', product_name: 'test api', icon: '📦', purchaseType: 'instant' }, { id: 'other', name: 'Sản phẩm khác' }],
  ];
  for (const [input, expected] of cases) {
    assert.deepEqual(classifyLehaiCategory(input), expected, `Mismatch for ${input._id}`);
  }
});

void LehaiClient;
void LehaiSupplierAdapter;
