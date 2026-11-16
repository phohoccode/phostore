import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { botButton } from '@sumistore/contracts';
import {
  formatDelivery,
  formatDeliveryParts,
  planDeliveryParts,
  orderCopyPresentation,
  TelegramPrivateTransport,
  type PrivateDelivery,
} from './delivery.js';
import { normalizePurchase } from '@sumistore/sumistore';
import { planZipDelivery } from './zip-delivery.js';
import {
  recoveryNotificationText,
  recoveryNotificationKeyboard,
} from './recovery-notifications.js';

test('worker text/file/ZIP/recovery presentations preserve data, independent statuses and native actions', async () => {
  const code = 'SSUIQA01';
  const title = 'Gói Việt 😀';
  const payload = ['user-a|test-value', 'user-b|test-value'];
  const samples: { id: string; text: string; keyboard: unknown; entities: unknown }[] = [];
  const add = (
    id: string,
    text: string,
    keyboard: PrivateDelivery['replyMarkup'] = orderCopyPresentation(text, code).replyMarkup,
    existingEntities?: PrivateDelivery['entities'],
  ) => {
    const presentation = orderCopyPresentation(text, code, existingEntities);
    for (const e of presentation.entities ?? [])
      if (e.type === 'code') assert.equal(text.slice(e.offset, e.offset + e.length), code);
    for (const row of keyboard?.inline_keyboard ?? []) {
      assert.ok(row.length > 0 && row.length <= 2);
      for (const button of row) {
        assert.ok(button.text.trim());
        if ('callback_data' in button) assert.ok(Buffer.byteLength(button.callback_data) <= 64);
      }
    }
    samples.push({
      id,
      text,
      keyboard: keyboard?.inline_keyboard ?? [],
      entities: presentation.entities ?? [],
    });
  };
  add('35_delivery_test', formatDelivery(code, title, payload));
  add('35_delivery_live', formatDelivery(code, title, payload, 'LIVE'));
  formatDeliveryParts(code, title, payload).forEach((text, i) =>
    add(`35_delivery_parts_${i}`, text),
  );
  for (const [kind, item] of [
    ['TXT', 'multi\nline'],
    ['JSON', '{"value":"SYNTHETIC_ONLY"}'],
  ] as const)
    planDeliveryParts(code, title, [item]).forEach((part, i) => {
      assert.equal(part.document?.content, item);
      add(`36_file_${kind}_${i}`, part.text);
    });
  const encoded = normalizePurchase(
    { productId: 'p_TEST', quantity: 2, partnerRef: 'REF', unitCostVnd: 1 },
    200,
    {
      success: true,
      code: 'ORDER_COMPLETED',
      data: {
        order_code: 'ORDER_REF',
        partner_ref: 'REF',
        product_id: 'p_TEST',
        quantity: 2,
        currency: 'VND',
        total_amount: 2,
        plain_accounts: null,
        items: [
          { url: 'https://accounts.example.test/redeem/abc' },
          {
            base64: Buffer.from('FILE_BYTES', 'utf8').toString('base64'),
            filename: 'credential.pdf',
            mime_type: 'application/pdf',
          },
        ],
      },
    },
  );
  assert.equal(encoded.kind, 'CONFIRMED');
  if (encoded.kind === 'CONFIRMED') {
    const urlPart = planDeliveryParts(code, title, [encoded.items[0]!])[0]!;
    assert.match(urlPart.text, /^Đơn: SSUIQA01[\s\S]*https:\/\/accounts\.example\.test/);
    const filePart = planDeliveryParts(code, title, [encoded.items[1]!])[0]!;
    assert.equal(filePart.document?.mimeType, 'application/pdf');
    assert.deepEqual(filePart.document?.content, new Uint8Array(Buffer.from('FILE_BYTES')));
  }
  planZipDelivery(
    {
      public_code: code,
      product_title_snapshot: title,
      quantity: 2,
      total_snapshot_vnd: 50000,
      created_at: '2026-11-08T05:00:00Z',
      delivery_metadata_snapshot: {
        description: 'Mô tả thật từ snapshot <nguyên văn>',
        instructions: 'Hướng dẫn theo sản phẩm',
        warranty: 'Điều kiện theo sản phẩm',
      },
    },
    payload,
  ).forEach((part, i) => {
    assert.ok(!part.text.includes(payload[0]!));
    add(`37_zip_${i}`, part.text, undefined, part.entities);
    if (part.kind === 'PRODUCT_INFO_MESSAGE') {
      const entity = part.entities?.find((value) => value.type === 'blockquote');
      assert.ok(entity);
      assert.equal(
        part.text.slice(entity.offset, entity.offset + entity.length),
        'Mô tả thật từ snapshot <nguyên văn>',
      );
    }
  });
  for (const reasonCode of [
    'OUT_OF_STOCK',
    'SUPPLIER_CONFIRMED_OUT_OF_STOCK',
    'INSUFFICIENT_QTY',
    'PURCHASE_UNKNOWN',
    'REFUND_REQUESTED',
    'REFUND_REVIEW',
    'REFUND_PENDING_CONFIRMATION',
    'REFUND_REJECTED',
  ]) {
    const text = recoveryNotificationText({ publicCode: code, title, reasonCode });
    const keyboard = recoveryNotificationKeyboard(code, reasonCode);
    assert.ok(text.includes('@phohoccode') && text.includes('phodev.test@gmail.com'));
    assert.doesNotMatch(text, /đã hoàn tiền thành công|giao thành công/i);
    if (reasonCode === 'PURCHASE_UNKNOWN') assert.doesNotMatch(text, /hết hàng/);
    if (reasonCode === 'REFUND_REQUESTED') assert.match(text, /chưa phải là xác nhận đã hoàn tiền/);
    add(`38_recovery_${reasonCode}`, text, keyboard);
  }
  if (process.env.BOT_UI_EVIDENCE === '1') {
    const dir = new URL('../../../docs/bot-ui-audit/evidence/', import.meta.url);
    await mkdir(dir, { recursive: true });
    await writeFile(new URL('worker-screens.json', dir), JSON.stringify(samples, null, 2));
    await writeFile(
      new URL('worker-copy.md', dir),
      '# Actual worker presenter output\n\nSynthetic fixtures; credentials and file contents excluded except explicit test-only plain text examples. Not a Telegram client screenshot.\n\n' +
        samples
          .map(
            (s) =>
              `## ${s.id}\n\n~~~text\n${s.text}\n~~~\n\n~~~json\n${JSON.stringify(s.keyboard, null, 2)}\n~~~\n`,
          )
          .join('\n'),
    );
    console.log(JSON.stringify({ evidence: 'worker-ui', screens: samples.length }));
  }
});

test('raw Telegram worker transport retries decoration only after explicit 400; uncertain/403 never resend', async () => {
  const original = globalThis.fetch;
  const value: PrivateDelivery = {
    ownerId: '101',
    text: 'Mã đơn: SSUIQA01',
    dedupeMarker: 'isolated-ui',
    disableLinkPreviews: true,
    replyMarkup: {
      inline_keyboard: [[botButton('catalog', '🛍 Sản phẩm', { callback_data: 'cats:1' })]],
    },
  };
  const transport = new TelegramPrivateTransport(`12345:${'a'.repeat(30)}`);
  try {
    let calls = 0;
    globalThis.fetch = async (_url, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.text, value.text);
      if (calls === 1)
        return Response.json(
          { ok: false, error_code: 400, description: 'Bad Request: BUTTON_STYLE_INVALID' },
          { status: 400 },
        );
      assert.equal(body.reply_markup.inline_keyboard[0][0].style, undefined);
      return Response.json({
        ok: true,
        result: { message_id: 7, chat: { id: 101, type: 'private' } },
      });
    };
    assert.deepEqual(await transport.sendPrivate(value), { kind: 'SENT', messageId: '7' });
    assert.equal(calls, 2);
    for (const status of [400, 403, 500, 0]) {
      calls = 0;
      globalThis.fetch = async () => {
        calls++;
        if (!status) throw new Error('ISOLATED_TIMEOUT');
        return Response.json(
          { ok: false, error_code: status, description: 'Unrelated error' },
          { status },
        );
      };
      const result = await transport.sendPrivate(value);
      assert.equal(result.kind, status === 400 || status === 403 ? 'NOT_SENT' : 'UNCERTAIN');
      assert.equal(calls, 1);
    }
  } finally {
    globalThis.fetch = original;
  }
});
