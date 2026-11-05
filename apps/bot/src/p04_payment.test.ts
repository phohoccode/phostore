import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
const decodeQr = jsQR as unknown as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;
import { paymentCaption, qrPng, paymentKeyboard, checkoutButton } from './payments.js';

const view = {
  token: 'abcdefghijklmnopqrstuvwx',
  publicCode: 'SSTEST01',
  orderId: '00000000-0000-4000-8000-000000000001',
  title: 'Tên shop đã duyệt',
  quantity: 1,
  amountVnd: 25000,
  expiresAt: '2026-11-02T12:00:00.000Z',
  status: 'PENDING' as const,
  qrPayload: 'TEST_ONLY|NOT_A_BANK_PAYMENT|100|25000',
  checkoutUrl: 'https://example.invalid/test',
  mode: 'TEST' as const,
  policy: 'PLATFORM_COMPLIANCE_BLOCKED' as const,
};

describe('P04 Telegram QR presentation', () => {
  it('renders a real PNG buffer from test provider QR payload and safe caption', async () => {
    const png = await qrPng(view.qrPayload);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    const decoded = PNG.sync.read(png);
    assert.equal(
      decodeQr(new Uint8ClampedArray(decoded.data), decoded.width, decoded.height)?.data,
      view.qrPayload,
    );
    const other = await qrPng('TEST_ONLY|NOT_A_BANK_PAYMENT|101|25000');
    assert.notDeepEqual(other, png);
    const caption = paymentCaption(view);
    assert.match(caption, /TEST/);
    assert.match(caption, /25\.000/);
    assert.match(caption, /KHÔNG CHUYỂN KHOẢN/);
    assert.doesNotMatch(caption, /api_key|checksum|supplier|postgres|PRIVATE/);
  });
  it('does not render external payment bypass and callback data remains compact', () => {
    const markup = JSON.stringify(paymentKeyboard(view));
    assert.doesNotMatch(markup, /checkoutUrl|example.invalid/);
    for (const b of checkoutButton('p' + 'A'.repeat(18)).inline_keyboard.flat())
      if ('callback_data' in b) assert.ok(Buffer.byteLength(b.callback_data) <= 64);
  });
  it('rejects non-test/oversized QR payloads', async () => {
    await assert.rejects(qrPng('VND|real-bank-account'), /NON_PAYMENT_QR_REJECTED/);
    await assert.rejects(qrPng('TEST_ONLY|' + 'x'.repeat(2048)));
  });
});
