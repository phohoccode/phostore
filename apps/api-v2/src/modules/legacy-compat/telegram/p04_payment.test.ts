import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import type { Context } from 'grammy';
import type { PaymentEngine } from '@sumistore/payments';
const decodeQr = jsQR as unknown as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;
import {
  paymentCaption,
  paymentEntities,
  qrPng,
  paymentKeyboard,
  showPayment,
} from './payments.js';

const view = {
  token: 'abcdefghijklmnopqrstuvwx',
  publicCode: 'SSTEST01',
  productId: '00000000-0000-4000-8000-000000000001',
  orderId: '00000000-0000-4000-8000-000000000001',
  title: 'Tên shop đã duyệt',
  unitPriceVnd: 25000,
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
  it('encodes the LIVE provider payload unchanged and reports sendPhoto failure without creating an order', async () => {
    const payload = '00020101021238570010A000000727012700069704150113ENCODING_TEST6304ABCD';
    const png = PNG.sync.read(await qrPng(payload, 'LIVE'));
    assert.equal(decodeQr(new Uint8ClampedArray(png.data), png.width, png.height)?.data, payload);
    const live = {
      ...view,
      mode: 'LIVE' as const,
      transferDescription: `CS31LXTMV75 ${view.publicCode}`,
    };
    assert.doesNotMatch(paymentCaption(live), /KHÔNG CHUYỂN KHOẢN/);
    assert.match(paymentCaption(live), /Đơn giá: 25\.000/);
    assert.match(paymentCaption(live), /Số lượng: 1/);
    assert.match(paymentCaption(live), /Tổng tiền: 25\.000/);
    assert.ok(paymentCaption(live).includes(`Nội dung chuyển khoản: ${live.transferDescription}`));
    assert.doesNotMatch(paymentCaption({ ...view, mode: 'LIVE' }), /Nội dung chuyển khoản:/);
    await assert.rejects(qrPng(view.qrPayload, 'LIVE'));
    let photoCalls = 0;
    let fallback = '';
    const ctx = {
      from: { id: 101 },
      replyWithPhoto: async (_photo: unknown, options: Record<string, unknown>) => {
        assert.deepEqual(options.caption_entities, paymentEntities(live));
        assert.deepEqual(options.reply_markup, paymentKeyboard(live));
        photoCalls++;
        throw new Error('transport timeout');
      },
      reply: async (text: string, options: Record<string, unknown>) => {
        assert.deepEqual(options.entities, paymentEntities(live));
        assert.deepEqual(options.reply_markup, paymentKeyboard(live));
        fallback = text;
      },
    } as unknown as Context;
    const engine = {
      qr: async (token: string, owner: string) => {
        assert.equal(token, view.token);
        assert.equal(owner, '101');
        return payload;
      },
    } as unknown as PaymentEngine;
    await showPayment(ctx, engine, live);
    assert.equal(photoCalls, 1);
    assert.match(fallback, /Chưa xác nhận được việc gửi ảnh QR/);
    assert.match(fallback, new RegExp(view.publicCode));
  });
  it('returns the durable QR message ID so navigation can retire its old text anchor safely', async () => {
    const ctx = {
      from: { id: 101 },
      replyWithPhoto: async () => ({ message_id: 42 }),
    } as unknown as Context;
    const engine = {
      qr: async () => view.qrPayload,
    } as unknown as PaymentEngine;
    assert.equal(await showPayment(ctx, engine, view), 42);
  });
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
    for (const b of paymentKeyboard(view).inline_keyboard.flat())
      if ('callback_data' in b) assert.ok(Buffer.byteLength(b.callback_data) <= 64);
  });
  it('highlights and copies order code and live transfer description', () => {
    const live = {
      ...view,
      mode: 'LIVE' as const,
      transferDescription: `CS31LXTMV75 ${view.publicCode}`,
    };
    const buttons = paymentKeyboard(live).inline_keyboard.flat();
    assert.ok(buttons.some((b) => 'copy_text' in b && b.copy_text.text === live.publicCode));
    assert.ok(
      buttons.some((b) => 'copy_text' in b && b.copy_text.text === live.transferDescription),
    );
    const entities = paymentEntities(live);
    assert.ok(
      entities.some(
        (e) =>
          e.type === 'code' &&
          paymentCaption(live).slice(e.offset, e.offset + e.length) === live.publicCode,
      ),
    );
  });
  it('rejects non-test/oversized QR payloads', async () => {
    await assert.rejects(qrPng('VND|real-bank-account'), /NON_PAYMENT_QR_REJECTED/);
    await assert.rejects(qrPng('TEST_ONLY|' + 'x'.repeat(2048)));
  });
  it('preserves the exact transfer description and UTF-16 entity offsets', () => {
    const live = {
      ...view,
      title: '🛍️ <b>Sản phẩm</b>',
      mode: 'LIVE' as const,
      transferDescription: 'A'.repeat(256),
    };
    const caption = paymentCaption(live);
    const highlighted = paymentEntities(live).map((e) => ({
      type: e.type,
      text: caption.slice(e.offset, e.offset + e.length),
    }));
    assert.deepEqual(highlighted, [
      { type: 'code', text: live.publicCode },
      { type: 'code', text: live.transferDescription },
      { type: 'bold', text: '25.000\u00a0₫' },
    ]);
    assert.ok(
      paymentKeyboard(live)
        .inline_keyboard.flat()
        .some((b) => 'copy_text' in b && b.copy_text.text === live.transferDescription),
    );
    for (const status of ['PAID', 'EXPIRED', 'CANCELED'] as const) {
      const buttons = paymentKeyboard({ ...live, status }).inline_keyboard.flat();
      assert.ok(buttons.some((b) => 'copy_text' in b && b.copy_text.text === live.publicCode));
      assert.ok(
        !buttons.some((b) => 'copy_text' in b && b.copy_text.text === live.transferDescription),
      );
    }
  });
  it('hides QR, transfer instructions, and cancel controls while reconciliation is required', () => {
    const pending = {
      ...view,
      mode: 'LIVE' as const,
      checkoutOutcome: 'RECONCILE_REQUIRED' as const,
      transferDescription: `CS31LXTMV75 ${view.publicCode}`,
    };
    assert.match(paymentCaption(pending), /Chưa xác nhận được kết quả thanh toán/);
    assert.doesNotMatch(paymentCaption(pending), /Nội dung chuyển khoản/);
    const buttons = paymentKeyboard(pending).inline_keyboard.flat();
    assert.ok(
      !buttons.some((b) => 'callback_data' in b && /payqr|paycancel/.test(b.callback_data)),
    );
    assert.ok(buttons.some((b) => 'callback_data' in b && b.callback_data.startsWith('paycheck:')));
  });
});
