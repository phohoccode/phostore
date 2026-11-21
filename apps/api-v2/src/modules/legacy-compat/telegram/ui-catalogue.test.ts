import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { InlineKeyboard, GrammyError, type Context } from 'grammy';
import {
  botButton,
  botButtonRegistry,
  BOT_EMOJI_CONFIG,
  neutralBotMarkup,
  type BotButtonSemantic,
  type PaymentView,
} from '@sumistore/contracts';
import type {
  CustomerOrder,
  ShoppingDraft,
  CustomerProduct,
  CustomerPreview,
} from '@sumistore/customer';
import { defaultContent, isBotCallback } from './bot.js';
import * as ui from './presenters.js';
import {
  paymentCaption,
  paymentEntities,
  paymentKeyboard,
  cancelPaymentScreen,
  showPayment,
  confirmCancellation,
} from './payments.js';
import { telegramPresentation } from './reliability.js';
import type { PaymentEngine } from '@sumistore/payments';

// Synthetic presentation values only. This file cannot create a bot/DB/provider.
const product: CustomerProduct = {
  id: 'pAAAAAAAAAAAAAAAAAA',
  title: 'Gói <Việt> & 😀',
  description: 'Mô tả <b>nguyên văn</b> & [x](y)\nThời hạn theo sản phẩm.',
  categoryId: 'cAAAAAAAAAAAAAAAAAA',
  priceVnd: 25000,
  stockLabel: 'AVAILABLE',
  availableStock: 10,
  canPreview: true,
  quantityMax: 10,
  version: 1,
};
const draft: ShoppingDraft = {
  token: 't'.repeat(24),
  productToken: product.id,
  revision: 1,
  stage: 'QUANTITY',
  quantity: null,
  unitPriceVnd: null,
  stock: null,
  version: null,
};
const preview: CustomerPreview = {
  productId: product.id,
  title: product.title,
  quantity: 2,
  unitPriceVnd: 25000,
  totalVnd: 50000,
  paymentEnabled: false,
};
const payment: PaymentView = {
  token: 't'.repeat(24),
  publicCode: 'SSUIQA01',
  productId: '00000000-0000-4000-8000-000000000001',
  title: product.title,
  unitPriceVnd: 25000,
  quantity: 2,
  amountVnd: 50000,
  expiresAt: '2026-11-08T05:30:00Z',
  status: 'PENDING',
  mode: 'LIVE',
  policy: 'NONE',
  transferDescription: 'CS31LXTMV75 SSUIQA01',
};
const ownedOrders: CustomerOrder[] = (
  ['PENDING_PAYMENT', 'PAID', 'DELIVERED', 'EXPIRED', 'ATTENTION'] as const
).map((state, index) => ({
  publicCode: `SSUIQA0${index + 1}`,
  productTitle: product.title,
  quantity: 2,
  amountVnd: 50000,
  createdAt: '2026-11-08T05:00:00Z',
  state,
  paymentState: state === 'PAID' || state === 'DELIVERED' ? 'PAID' : 'PENDING_PAYMENT',
  purchaseState: state === 'DELIVERED' ? 'PURCHASED' : 'RECONCILING',
  fulfillmentState: state === 'DELIVERED' ? 'DELIVERED' : 'NOT_READY',
}));
const link = `https://shop.example.com/customer/orders/open#token=${'a'.repeat(43)}`;
const links = Object.fromEntries(ownedOrders.map((order) => [order.publicCode, link]));
const categoryItems = Array.from({ length: 48 }, (_, index) => ({
  id: `c${String(index).padStart(18, 'A')}`,
  name: `Nhóm ${index}`,
  productCount: 1,
}));
type Sample = { id: string; source: string; screen: ui.Screen };
function catalogue(): Sample[] {
  const samples: Sample[] = [];
  const add = (id: string, screen: ui.Screen, source = 'apps/bot/src/presenters.ts') =>
    samples.push({ id, source, screen });
  add('01_home', ui.home(defaultContent));
  add('02_catalog_empty', ui.empty());
  for (const page of [1, 2, 9999, 0])
    add(`03_categories_${page}`, ui.categories(categoryItems, page));
  add(
    '03_categories_long',
    ui.categories(
      categoryItems.slice(0, 4).map((c) => ({ ...c, name: 'Danh mục sản phẩm có tên dài' })),
      1,
    ),
  );
  for (const page of [1, 2])
    add(
      `04_products_${page}`,
      ui.products({
        items: [product],
        total: 3,
        page,
        pageSize: 1,
        hasNext: page < 3,
        categoryId: product.categoryId,
      }),
    );
  for (const page of [1, 2])
    add(
      `05_products_empty_${page}`,
      ui.products({
        items: [],
        total: 0,
        page,
        pageSize: 1,
        hasNext: false,
        categoryId: product.categoryId,
      }),
    );
  add('06_product_available', ui.detail(product));
  for (const stockLabel of ['OUT_OF_STOCK', 'UNKNOWN', 'AVAILABLE'] as const)
    add(
      `07_product_unavailable_${stockLabel}`,
      ui.detail({
        ...product,
        stockLabel,
        canPreview: false,
        availableStock: stockLabel === 'OUT_OF_STOCK' ? 0 : null,
      }),
    );
  add('07_product_null_price', ui.detail({ ...product, priceVnd: null, canPreview: false }));
  add('08_quantity', ui.quantity(product, draft));
  add('09_custom_quantity', ui.quantity(product, { ...draft, stage: 'CUSTOM' }));
  add('10_invalid_quantity', ui.quantity(product, draft, 'Chỉ nhập số nguyên từ 1 đến 10.'));
  add('11_confirmation', ui.confirmation(preview, { ...draft, stage: 'CONFIRM' }, true));
  add(
    '12_quote_changed',
    ui.confirmation(
      preview,
      draft,
      true,
      'Giá hoặc tồn kho vừa thay đổi. Vui lòng kiểm tra và xác nhận lại.',
    ),
  );
  add('13_payment_disabled', ui.confirmation(preview, draft, false));
  add(
    '13_checkout_error',
    ui.confirmation(
      preview,
      draft,
      false,
      'Chưa thể tạo thanh toán. Kiểm tra Đơn hàng hoặc liên hệ hỗ trợ trước khi thử lại.',
    ),
  );
  add('14_draft_expired', ui.expiredDraft());
  add('15_stale_button', ui.unavailable());
  add('16_help', ui.help());
  add('17_support', ui.support(defaultContent));
  add('18_payment_support', ui.support(defaultContent, true));
  add('19_terms', ui.terms(defaultContent));
  add('20_orders_empty', ui.orders([]));
  add('21_orders_page_empty', ui.orders([], {}, false, { page: 2, hasNext: false }));
  add('22_orders', ui.orders(ownedOrders, links, false, { page: 2, hasNext: true }));
  add('22_orders_no_links', ui.orders(ownedOrders, {}, false, { page: 1, hasNext: false }));
  add('23_order_copy_links', ui.orders(ownedOrders, links, true, { page: 1, hasNext: false }));
  add('24_order_open', ui.openOrder('SSUIQA01', link));
  add('24_order_open_copy', ui.openOrder('SSUIQA01', link, true));
  for (const refundStatus of [
    null,
    'REQUESTED',
    'REVIEW',
    'PENDING_CONFIRMATION',
    'REJECTED',
    'REFUNDED',
  ])
    add(
      `25_resolution_${refundStatus ?? 'NONE'}`,
      ui.orderResolution(
        {
          publicCode: 'SSUIQA01',
          paymentState: 'PAID',
          purchaseState: 'RECONCILING',
          fulfillmentState: 'NOT_READY',
          resolutionState: 'RECONCILING',
          refundStatus,
          canRequestRefund: !refundStatus,
          refundConsiderationAmountVnd: 50000,
        },
        true,
      ),
    );
  for (const fulfillmentState of [
    'DELIVERING',
    'DELIVERED',
    'DELIVERY_FAILED',
    'DELIVERY_UNCERTAIN',
  ])
    add(
      `25_resolution_${fulfillmentState}`,
      ui.orderResolution({
        publicCode: 'SSUIQA01',
        paymentState: 'PAID',
        purchaseState: 'PURCHASED',
        fulfillmentState,
        resolutionState: fulfillmentState,
        refundStatus: null,
        canRequestRefund: false,
      }),
    );
  add('27_load_error', ui.errorScreen('cats:1'));
  add('27_mutation_error', ui.errorScreen());
  add('28_private_only', ui.privateOnly());
  for (const status of [
    'CREATE_PENDING',
    'CREATE_UNKNOWN',
    'PENDING',
    'PAID',
    'EXPIRED',
    'CANCELED',
    'PAYMENT_REVIEW',
    'FAILED',
  ] as const)
    for (const mode of ['LIVE', 'TEST'] as const) {
      const p = { ...payment, mode, status };
      add(
        `payment_${mode}_${status}`,
        { text: paymentCaption(p), entities: paymentEntities(p), keyboard: paymentKeyboard(p) },
        'apps/bot/src/payments.ts',
      );
    }
  add('39_cancel_confirmation', cancelPaymentScreen(payment), 'apps/bot/src/payments.ts');
  add('legacy_wallet', ui.wallet());
  add('legacy_preview', ui.preview(preview));
  add('legacy_preview_test', ui.preview(preview, true));
  add('legacy_help_test', ui.help(true));
  return samples;
}

test('complete renderer catalogue: every keyboard row/action, callback route, label and entity remains valid', async () => {
  const samples = catalogue();
  for (const { id, screen } of samples) {
    assert.ok(
      screen.text.length > 0 && screen.text.length <= (id.startsWith('payment_') ? 1024 : 4096),
      id,
    );
    const grid = id.startsWith('03_');
    for (const row of screen.keyboard.inline_keyboard) {
      assert.ok(row.length > 0 && row.length <= (grid ? 4 : 2), `${id}: invalid row`);
      for (const b of row) {
        assert.ok(b.text.trim().length > 0, `${id}: empty label`);
        assert.equal(b.icon_custom_emoji_id, undefined, 'no unverified production asset');
        assert.ok(!b.style || ['primary', 'success', 'danger'].includes(b.style));
        assert.equal(['callback_data', 'url', 'copy_text'].filter((key) => key in b).length, 1);
        if ('callback_data' in b)
          assert.ok(isBotCallback(b.callback_data), `${id}: orphan ${b.callback_data}`);
        if ('copy_text' in b)
          assert.ok(b.copy_text.text.length > 0 && b.copy_text.text.length <= 256);
      }
    }
    for (const e of screen.entities ?? []) {
      assert.ok(
        e.offset >= 0 && e.length > 0 && e.offset + e.length <= screen.text.length,
        `${id}: entity bounds`,
      );
      assert.ok(
        !/[\uD800-\uDBFF]$/.test(screen.text.slice(e.offset, e.offset + e.length)),
        `${id}: split surrogate`,
      );
    }
    const neutral = neutralBotMarkup(screen.keyboard);
    assert.deepEqual(
      neutral.inline_keyboard.map((r) => r.map((b) => b.text)),
      screen.keyboard.inline_keyboard.map((r) => r.map((b) => b.text)),
    );
    assert.doesNotMatch(screen.text, /requestId|stacktrace|100%|P0[1-9]|BLOCKED/);
  }
  assert.match(ui.detail({ ...product, priceVnd: 0 }).text, /0\s*₫/);
  assert.match(ui.detail({ ...product, priceVnd: null }).text, /Chưa có giá bán/);
  assert.match(ui.detail(product).text, /<b>nguyên văn<\/b>/);
  assert.match(ui.errorScreen().text, /Chưa tải được thông tin/);
  assert.doesNotMatch(ui.empty().text, /Chưa tải được/);

  if (process.env.BOT_UI_EVIDENCE === '1') {
    const root = new URL('../../../', import.meta.url);
    const dir = new URL('docs/bot-ui-audit/evidence/', root);
    await mkdir(dir, { recursive: true });
    const serial = samples.map(({ id, source, screen }) => ({
      id,
      source,
      text: screen.text,
      entities: screen.entities ?? [],
      keyboard: screen.keyboard.inline_keyboard,
    }));
    await writeFile(new URL('screens.json', dir), JSON.stringify(serial, null, 2));
    const copy =
      '# Production screen copy and buttons\n\nGenerated by the real presenters with synthetic safe values; no Telegram client rendering is claimed. For old → new mapping see [inventory](SCREEN_INVENTORY.md). Worker output is in [worker copy](evidence/worker-copy.md). Runtime P12 overrides remain authoritative. No fixture is imported by production.\n\n';
    await writeFile(
      new URL('docs/bot-ui-audit/SCREEN_COPY_AND_BUTTONS.md', root),
      copy +
        serial
          .map(
            (s) =>
              `## ${s.id}\n\nSource: \`${s.source}\`\n\n~~~text\n${s.text}\n~~~\n\n~~~json\n${JSON.stringify(s.keyboard, null, 2)}\n~~~\n`,
          )
          .join('\n'),
    );
    console.log(
      JSON.stringify({
        evidence: 'bot-ui-audit',
        screens: serial.length,
        keyboards: serial.filter((s) => s.keyboard.length).length,
        buttons: serial.reduce((n, s) => n + s.keyboard.flat().length, 0),
      }),
    );
  }
});

test('Website image metadata cannot alter a Bot product screen', () => {
  const withWebsiteImage = {
    ...product,
    websiteImageUrl:
      'https://synthetic.supabase.co/storage/v1/object/public/product-images/test.webp',
    imageUrl: 'https://synthetic.supabase.co/image.webp',
  };
  assert.deepEqual(ui.detail(withWebsiteImage), ui.detail(product));
  assert.doesNotMatch(
    JSON.stringify(ui.detail(withWebsiteImage)),
    /synthetic|sendPhoto|imageUrl|websiteImage/,
  );
});

test('custom emoji permission/asset fallback and client-ignored decoration preserve actions and text', () => {
  for (const key of Object.keys(botButtonRegistry) as BotButtonSemantic[]) {
    const label = `${botButtonRegistry[key].icon} Thao tác`.trim();
    // Only an isolated numerical syntax fixture, never a claimed real asset.
    const ids = { [key]: '1111111111111111111' };
    const denied = botButton(key, label, { callback_data: 'home' }, { enabled: false, ids });
    assert.equal(denied.icon_custom_emoji_id, undefined);
    assert.equal(denied.text, label);
    const custom = botButton(key, label, { callback_data: 'home' }, { enabled: true, ids });
    assert.equal(custom.icon_custom_emoji_id, ids[key]);
    assert.equal(custom.text, 'Thao tác');
    assert.equal(
      botButton(key, label, { callback_data: 'home' }, { enabled: true, ids: { [key]: 'invalid' } })
        .icon_custom_emoji_id,
      undefined,
    );
    const neutral = neutralBotMarkup({ inline_keyboard: [[custom]] }).inline_keyboard[0]![0]!;
    assert.equal(neutral.text, 'Thao tác');
    assert.equal(neutral.callback_data, 'home');
    assert.equal('icon_custom_emoji_id' in neutral, false);
  }
  assert.throws(
    () => botButton('back', 'Quay lại', { callback_data: 'ắ'.repeat(22) }),
    /BOT_CALLBACK_TOO_LONG/,
  );

  // Exercise production labels too: pagination used to leave a trailing
  // Unicode arrow beside the custom icon even though generic labels passed.
  const ordinary = catalogue();
  const saved = { enabled: BOT_EMOJI_CONFIG.enabled, ids: BOT_EMOJI_CONFIG.ids };
  try {
    BOT_EMOJI_CONFIG.ids = Object.fromEntries(
      Object.keys(botButtonRegistry).map((key) => [key, '1111111111111111111']),
    );
    BOT_EMOJI_CONFIG.enabled = true;
    const decorated = catalogue();
    let nextButtons = 0;
    decorated.forEach(({ screen }, index) => {
      const before = ordinary[index]!.screen.keyboard.inline_keyboard.flat();
      screen.keyboard.inline_keyboard.flat().forEach((button, buttonIndex) => {
        const { text: oldText, ...oldButton } = before[buttonIndex]!;
        const { text, icon_custom_emoji_id: icon, ...action } = button;
        assert.deepEqual(action, oldButton, 'decoration cannot change action or style');
        assert.equal(icon, '1111111111111111111');
        assert.ok(text.trim());
        if (oldText.includes('Trang sau')) {
          assert.equal(text, 'Trang sau');
          nextButtons++;
        }
      });
    });
    assert.ok(nextButtons >= 3, 'category, product and order pagination exercised');
  } finally {
    Object.assign(BOT_EMOJI_CONFIG, saved);
  }
});

test('quantity caps and longest payment captions remain usable without truncating order or transfer data', () => {
  for (const quantityMax of [1, 2, 3, 5, 10]) {
    const screen = ui.quantity({ ...product, quantityMax }, draft);
    const actions = screen.keyboard.inline_keyboard
      .flat()
      .flatMap((button) => ('callback_data' in button ? [button.callback_data] : []));
    const quantities = actions
      .map((data) => data.match(/:([1-5])$/)?.[1])
      .filter((value) => value !== undefined)
      .map(Number);
    assert.ok(quantities.every((value) => value >= 1 && value <= quantityMax));
    assert.equal(quantities.length, Math.min(quantityMax, 5));
    assert.equal(
      actions.some((data) => data.endsWith(':custom')),
      quantityMax > 1,
    );
  }
  const longest = {
    ...payment,
    title: `${'x'.repeat(179)}😀`,
    publicCode: `SS${'A'.repeat(32)}`,
    transferDescription: 'X'.repeat(256),
  };
  const caption = paymentCaption(longest);
  assert.ok(caption.length <= 1024);
  assert.equal(Buffer.from(caption).toString('utf8'), caption, 'clipping cannot split an emoji');
  assert.match(caption, /08\/11\/2026 12:30/);
  const codeEntities = paymentEntities(longest)
    .filter((entity) => entity.type === 'code')
    .map((entity) => caption.slice(entity.offset, entity.offset + entity.length));
  assert.deepEqual(codeEntities, [longest.publicCode, longest.transferDescription]);
  assert.ok(cancelPaymentScreen(longest).text.length <= 1024);
});

test('decoration rejection retries once; timeout, forbidden and other bad requests never resend', async () => {
  const markup = new InlineKeyboard().add(
    botButton('catalog', '🛍 Sản phẩm', { callback_data: 'cats:1' }),
  );
  const calls: unknown[] = [];
  await telegramPresentation(markup, async (m) => {
    calls.push(m);
    if (calls.length === 1)
      throw new GrammyError(
        'test',
        { ok: false, error_code: 400, description: 'Bad Request: BUTTON_STYLE_INVALID' },
        'sendMessage',
        {},
      );
    assert.ok(!m.inline_keyboard[0]![0]!.style);
    return true;
  });
  assert.equal(calls.length, 2);
  for (const e of [
    new Error('TIMEOUT'),
    new GrammyError(
      'test',
      { ok: false, error_code: 403, description: 'Forbidden' },
      'sendMessage',
      {},
    ),
    new GrammyError(
      'test',
      { ok: false, error_code: 400, description: 'Bad Request: URL invalid' },
      'sendMessage',
      {},
    ),
  ]) {
    let count = 0;
    await assert.rejects(
      telegramPresentation(markup, async () => {
        count++;
        throw e;
      }),
    );
    assert.equal(count, 1);
  }
});

test('QR status and cancellation update the caption without fetching QR, resending photo or creating payment', async () => {
  const calls: { method: string; text: string }[] = [];
  const ctx = {
    from: { id: 101 },
    callbackQuery: { data: `paycheck:${payment.token}`, message: { photo: [{}] } },
    editMessageCaption: async (o: { caption: string }) => {
      calls.push({ method: 'caption', text: o.caption });
    },
    replyWithPhoto: async () => {
      throw new Error('UNEXPECTED_PHOTO');
    },
    reply: async () => {
      throw new Error('UNEXPECTED_NEW_MESSAGE');
    },
  } as unknown as Context;
  const engine = {
    qr: async () => {
      throw new Error('UNEXPECTED_QR_READ');
    },
  } as unknown as PaymentEngine;
  await showPayment(ctx, engine, payment);
  await showPayment(ctx, engine, { ...payment, status: 'PAID' });
  await confirmCancellation(ctx, payment);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.method === 'caption'));
  assert.match(calls[0]!.text, /Chờ thanh toán/);
  assert.match(calls[1]!.text, /Đã ghi nhận thanh toán/);
  assert.match(calls[2]!.text, /Bạn muốn hủy đơn chưa thanh toán/);
});
