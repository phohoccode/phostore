import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentKeyboard } from './payments.js';
import { detail, quantity } from './presenters.js';

const product = {
  id: 'pAAAAAAAAAAAAAAAAAA',
  title: 'Sản phẩm đã duyệt',
  description: 'Mô tả <đã duyệt>\nDòng thứ hai',
  categoryId: null,
  priceVnd: 25000,
  stockLabel: 'AVAILABLE' as const,
  canPreview: true,
  quantityMax: 10,
};

test('product detail exposes Telegram blockquote entity and quantity entry point', () => {
  const screen = detail(product);
  assert.equal(screen.entities?.[0]?.type, 'blockquote');
  assert.match(JSON.stringify(screen.keyboard), /qty:pAAAAAAAAAAAAAAAAAA/);
});

test('quantity screen presents presets, custom input and safe navigation', () => {
  const draft = {
    token: 't'.repeat(24),
    productToken: product.id,
    revision: 1,
    stage: 'QUANTITY' as const,
    quantity: null,
    unitPriceVnd: null,
    stock: null,
    version: null,
  };
  const screen = quantity(product, draft);
  const markup = JSON.stringify(screen.keyboard);
  for (const value of [1, 2, 3, 4, 5])
    assert.ok(markup.includes(`q:${draft.token}:${draft.revision}:${value}`));
  assert.ok(markup.includes(`q:${draft.token}:${draft.revision}:custom`));
  assert.match(markup, /home/);
});

test('payment status callbacks remain compact and bounded', () => {
  const markup = paymentKeyboard({
    token: 't'.repeat(24),
    publicCode: 'SS123',
    productId: '00000000-0000-4000-8000-000000000001',
    title: product.title,
    unitPriceVnd: 25000,
    quantity: 10,
    amountVnd: 250000,
    expiresAt: new Date().toISOString(),
    status: 'PENDING',
    qrPayload: 'TEST_ONLY|NOT_A_BANK_PAYMENT|1|250000',
    checkoutUrl: 'https://example.invalid/test',
    mode: 'TEST',
    policy: 'PLATFORM_COMPLIANCE_BLOCKED',
  }).inline_keyboard.flat();
  for (const button of markup) {
    if ('callback_data' in button) assert.ok(Buffer.byteLength(button.callback_data, 'utf8') <= 64);
  }
});
