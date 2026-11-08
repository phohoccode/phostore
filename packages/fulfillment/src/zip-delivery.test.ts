import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { planZipDelivery, ZIP_MAX_BYTES, type DeliverySnapshot } from './zip-delivery.js';
import { TelegramPrivateTransport, orderCopyPresentation } from './delivery.js';

const order: DeliverySnapshot = {
  public_code: 'SSZIPTEST',
  product_title_snapshot: 'Sản phẩm đã duyệt',
  quantity: 1,
  total_snapshot_vnd: '25000',
  created_at: '2026-11-07T00:00:00Z',
  delivery_metadata_snapshot: {
    description: 'Mô tả của shop',
    instructions: 'Hướng dẫn của shop',
    warranty: 'Chính sách của shop',
  },
};
test('delivery presentation highlights and copies the order number', () => {
  const presentation = orderCopyPresentation('Đơn: SSABC\nSản phẩm\n1. credential', 'SSABC');
  assert.deepEqual(presentation.entities, [{ type: 'code', offset: 5, length: 5 }]);
  assert.equal(presentation.replyMarkup?.inline_keyboard[0]?.[0]?.copy_text.text, 'SSABC');
});
test('product description is sent as a Telegram blockquote and keeps order copy decoration', () => {
  const part = planZipDelivery(order, ['fixture'])[0]!;
  const description = order.delivery_metadata_snapshot.description!;
  const entity = part.entities?.find((value) => value.type === 'blockquote');
  assert.ok(entity);
  assert.equal(part.text.slice(entity.offset, entity.offset + entity.length), description);
  const presentation = orderCopyPresentation(part.text, order.public_code, part.entities);
  assert.deepEqual(
    presentation.entities?.filter((value) => value.type === 'blockquote'),
    [entity],
  );
  assert.ok(presentation.entities?.some((value) => value.type === 'code'));
  assert.equal(
    presentation.replyMarkup?.inline_keyboard[0]?.[0]?.copy_text.text,
    order.public_code,
  );
});
test('description-only continuation keeps its frame without inventing an order copy action', () => {
  const text = '😀 Mô tả nhiều dòng\n<b>nguyên văn</b> & [nội dung](sản phẩm)';
  const entities = [{ type: 'blockquote' as const, offset: 0, length: text.length }];
  const result = orderCopyPresentation(text, order.public_code, entities);
  assert.deepEqual(result, { entities });
  assert.deepEqual(orderCopyPresentation(text, order.public_code), {});
});
test('ZIP unicode text and JSON round trip, fixed names, deterministic bytes and separate safe info', () => {
  const payload = ['Tài khoản|mật khẩu', '{"token":"DUMMY_ONLY","nested":{"n":1}}'];
  const parts = planZipDelivery({ ...order, quantity: 2 }, payload);
  assert.equal(parts.length, 2);
  assert.ok(parts[0]!.text.includes('07/11/2026 07:00'));
  assert.ok(parts[0]!.text.includes('Hướng dẫn của shop'));
  assert.ok(!parts[0]!.text.includes(payload[0]!));
  const doc = parts[1]!.document!;
  assert.equal(doc.mimeType, 'application/zip');
  const bytes = doc.content as Uint8Array;
  const files = unzipSync(bytes);
  assert.deepEqual(Object.keys(files), ['README.txt', 'account_01.txt', 'account_02.json']);
  assert.equal(Buffer.from(files['account_01.txt']!).toString(), payload[0]);
  assert.equal(Buffer.from(files['account_02.json']!).toString(), payload[1]);
  assert.deepEqual(
    bytes,
    planZipDelivery({ ...order, quantity: 2 }, payload)[1]!.document!.content,
  );
  assert.ok(bytes.length < ZIP_MAX_BYTES);
});
test('ZIP rejects missing, duplicate, invalid binary/unicode, oversized and traversal inputs', () => {
  for (const payload of [[], ['a', 'b'], [123], ['\u0000binary'], ['\ud800'], ['x'.repeat(65537)]])
    assert.throws(() => planZipDelivery(order, payload));
  assert.throws(() => planZipDelivery({ ...order, quantity: 2 }, ['same', 'same']));
  assert.throws(() => planZipDelivery({ ...order, public_code: '../../bad' }, ['key']));
  assert.throws(() =>
    planZipDelivery(
      { ...order, quantity: 101 },
      Array.from({ length: 101 }, (_, i) => `key${i}`),
    ),
  );
});
test('long metadata splits safely; optional sections hidden; maximum valid payload stays bounded without compression', () => {
  const parts = planZipDelivery(
    {
      ...order,
      delivery_metadata_snapshot: {
        description: '😀'.repeat(5000),
        instructions: 'a'.repeat(10000),
        warranty: 'b'.repeat(10000),
      },
    },
    ['secret'],
  );
  assert.ok(parts.length > 2);
  for (const part of parts) {
    assert.ok(part.text.length <= 3500);
    assert.equal(Buffer.from(part.text).toString(), part.text);
  }
  const description = '😀'.repeat(5000);
  const descriptionParts = parts.filter((part) =>
    part.entities?.some((entity) => entity.type === 'blockquote'),
  );
  assert.ok(descriptionParts.length > 1);
  assert.equal(
    descriptionParts
      .flatMap((part) =>
        (part.entities ?? [])
          .filter((entity) => entity.type === 'blockquote')
          .map((entity) => part.text.slice(entity.offset, entity.offset + entity.length)),
      )
      .join(''),
    description,
  );
  const empty = planZipDelivery({ ...order, delivery_metadata_snapshot: {} }, ['secret'])[0]!.text;
  assert.doesNotMatch(empty, /MÔ TẢ|HƯỚNG DẪN|BẢO HÀNH/);
  const payload = Array.from(
    { length: 100 },
    (_, i) => String(i).padStart(3, '0') + 'x'.repeat(65533),
  );
  const doc = planZipDelivery({ ...order, quantity: 100 }, payload).at(-1)!.document!;
  assert.ok((doc.content as Uint8Array).length < ZIP_MAX_BYTES);
  assert.ok((doc.content as Uint8Array).length > 6553600);
  assert.equal(Object.keys(unzipSync(doc.content as Uint8Array)).length, 101);
});
test('transport rejects oversized ZIP before HTTP', async () => {
  const transport = new TelegramPrivateTransport('12345:ISOLATED_ONLY_TOKEN_1234567890');
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('NETWORK_MUST_NOT_RUN');
  };
  try {
    assert.deepEqual(
      await transport.sendPrivate({
        ownerId: '101',
        text: 'Caption',
        dedupeMarker: 'dummy',
        disableLinkPreviews: true,
        document: {
          filename: 'SumiStore_SSZIPTEST.zip',
          content: new Uint8Array(ZIP_MAX_BYTES + 1),
          mimeType: 'application/zip',
        },
      }),
      { kind: 'NOT_SENT', reason: 'BAD_FORMAT' },
    );
  } finally {
    globalThis.fetch = original;
  }
});
