import test from 'node:test';
import assert from 'node:assert/strict';
import {
  botButton,
  BOT_SUPPORT_TEXT,
  decorationRejected,
  neutralBotMarkup,
} from '@sumistore/contracts';
import { categories, detail, homeKeyboard, support } from './presenters.js';
import { paymentKeyboard } from './payments.js';

test('semantic button registry applies only meaningful styles and keeps neutral fallback', () => {
  const pay = botButton('checkout', '✅ Xác nhận · Tạo QR', { callback_data: 'pay:1' });
  assert.equal(pay.style, 'success');
  assert.equal(pay.icon_custom_emoji_id, undefined);
  assert.equal(pay.text, '✅ Xác nhận · Tạo QR');
  const back = botButton('back', '⬅️ Quay lại', { callback_data: 'back' });
  assert.equal(back.style, undefined);
  assert.ok(Buffer.byteLength(back.callback_data, 'utf8') <= 64);
  assert.equal(decorationRejected(400, 'Bad Request: button style is not supported'), true);
  assert.equal(decorationRejected(500, 'button style is not supported'), false);
  const neutral = neutralBotMarkup({ inline_keyboard: [[pay]] });
  assert.equal('style' in neutral.inline_keyboard[0]![0]!, false);
});

test('home, support and payment keyboards expose semantic styles, real support and safe callbacks', () => {
  const home = homeKeyboard().inline_keyboard.flat();
  assert.equal(
    home.find((b) => 'callback_data' in b && b.callback_data === 'cats:1')?.style,
    'primary',
  );
  const screen = support({ name: 'SumiStore', support: BOT_SUPPORT_TEXT, terms: 'terms' });
  assert.match(screen.text, /@phohoccode/);
  assert.match(screen.text, /phodev\.test@gmail\.com/);
  assert.ok(
    screen.keyboard.inline_keyboard
      .flat()
      .some((b) => 'url' in b && b.url === 'https://t.me/phohoccode'),
  );
  const payment = paymentKeyboard({
    token: 't'.repeat(24),
    publicCode: 'SS123',
    productId: '00000000-0000-4000-8000-000000000001',
    title: 'Sản phẩm',
    unitPriceVnd: 1000,
    quantity: 1,
    amountVnd: 1000,
    expiresAt: new Date().toISOString(),
    status: 'PENDING',
    qrPayload: 'TEST_ONLY|QR',
    checkoutUrl: 'https://example.invalid',
    mode: 'TEST',
    policy: 'NONE',
  }).inline_keyboard.flat();
  assert.equal(
    payment.find((b) => 'callback_data' in b && b.callback_data.startsWith('paycheck:'))?.style,
    undefined,
  );
  assert.equal(
    payment.find((b) => 'callback_data' in b && b.callback_data.startsWith('paycancel:'))?.style,
    'danger',
  );
  for (const button of payment)
    if ('callback_data' in button) assert.ok(Buffer.byteLength(button.callback_data, 'utf8') <= 64);
});

test('category labels use a compact four-column grid and reduce columns for long labels', () => {
  const short = categories(
    Array.from({ length: 8 }, (_, i) => ({
      id: `c${String(i).padStart(18, 'A')}`,
      name: `Nhóm ${i}`,
      productCount: 1,
    })),
    1,
  );
  const rows = short.keyboard.inline_keyboard.filter((row) =>
    row.some((b) => 'callback_data' in b && b.callback_data.startsWith('list:c')),
  );
  assert.deepEqual(
    rows.map((row) => row.length),
    [4, 4],
  );
  const long = categories(
    Array.from({ length: 4 }, (_, i) => ({
      id: `c${String(i).padStart(18, 'A')}`,
      name: `Danh mục có tên rất dài ${i}`,
      productCount: 1,
    })),
    1,
  );
  const longRows = long.keyboard.inline_keyboard.filter((row) =>
    row.some((b) => 'callback_data' in b && b.callback_data.startsWith('list:c')),
  );
  assert.deepEqual(
    longRows.map((row) => row.length),
    [2, 2],
  );
  assert.ok(
    detail({
      id: 'pAAAAAAAAAAAAAAAAAA',
      title: 'T',
      description: null,
      categoryId: null,
      priceVnd: 1000,
      stockLabel: 'OUT_OF_STOCK',
      availableStock: 0,
      canPreview: false,
      version: 1,
      quantityMax: 1,
    }).text.includes('tạm hết hàng'),
  );
});
