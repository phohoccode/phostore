import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { buildCustomerArtifact, planArtifactDelivery, attachmentDisposition, type DeliverySnapshot } from './zip-delivery.js';
import { TelegramPrivateTransport, TELEGRAM_DOCUMENT_MAX_BYTES } from './delivery.js';
import { safeEntitlement, parseEntitlement, MAX_ENTITLEMENT_BYTES } from '@sumistore/sumistore';

const order: DeliverySnapshot = { public_code: 'SSFILETEST', product_title_snapshot: 'File', quantity: 1,
  total_snapshot_vnd: 1000, created_at: '2026-01-01', delivery_metadata_snapshot: {} };
const file = (name: string, mime: string, data = Buffer.from([0, 1, 255, 10])) => JSON.stringify({
  __delivery_entitlement_v1: 'file', filename: name, mimeType: mime, base64: data.toString('base64'),
});

test('single file preserves bytes/name, unfamiliar MIME falls back, ZIP can be explicitly requested', () => {
  for (const [name, mime] of [['document.pdf', 'application/pdf'], ['image.png', 'image/png'], ['image.jpg', 'image/jpeg'], ['report.csv', 'text/csv'], ['report.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['data.custom', 'application/x-custom']]) {
    const payload = [file(name!, mime!)];
    const artifact = buildCustomerArtifact(order, payload);
    assert.equal(artifact.filename, name);
    assert.deepEqual(Buffer.from(artifact.content), Buffer.from([0, 1, 255, 10]));
    assert.equal(artifact.mimeType, mime === 'application/x-custom' ? 'application/octet-stream' : mime);
    assert.deepEqual(planArtifactDelivery(order, payload).at(-1)?.document, artifact);
    const zip = buildCustomerArtifact(order, payload, true);
    assert.equal(zip.mimeType, 'application/zip');
    assert.equal(Object.keys(unzipSync(zip.content)).length, 2);
  }
  assert.equal(buildCustomerArtifact({ ...order, quantity: 2 }, [file('a.bin', 'application/octet-stream'), file('b.bin', 'application/octet-stream')]).mimeType, 'application/zip');
});

test('supplier file boundary and aggregate ZIP limit are enforced without truncation', () => {
  for (const size of [MAX_ENTITLEMENT_BYTES - 1, MAX_ENTITLEMENT_BYTES]) {
    const bytes = Buffer.alloc(size, 0xa5);
    const artifact = buildCustomerArtifact(order, [file('limit.bin', 'application/octet-stream', bytes)]);
    assert.deepEqual(Buffer.from(artifact.content), bytes);
  }
  assert.throws(() => buildCustomerArtifact(order, [file('over.bin', 'application/octet-stream', Buffer.alloc(MAX_ENTITLEMENT_BYTES + 1))]));
  const files = Array.from({ length: 16 }, (_, i) =>
    file(`part_${i}.bin`, 'application/octet-stream', Buffer.alloc(MAX_ENTITLEMENT_BYTES, i)));
  const zip = buildCustomerArtifact({ ...order, quantity: 15 }, files.slice(0, 15));
  assert.equal(zip.mimeType, 'application/zip');
  assert.throws(() => buildCustomerArtifact({ ...order, quantity: 16 }, files), /ZIP_TOO_LARGE/);
});

test('metadata validation blocks traversal/header injection and retains Unicode names', () => {
  for (const name of ['../escape', 'x\r\nHeader:y', 'x".txt', 'a\\b']) {
    assert.throws(() => safeEntitlement(file(name, 'text/plain')));
  }
  assert.throws(() => safeEntitlement(file('a.txt', 'text/plain\r\nX:y')));
  assert.match(attachmentDisposition('Báo cáo.xlsx'), /filename\*=UTF-8''B%C3%A1o%20c%C3%A1o.xlsx/);
  const parsed = parseEntitlement(file('a.svg', 'image/svg+xml'));
  assert.equal(parsed.kind === 'file' && parsed.mimeType, 'application/octet-stream');
});

test('Telegram uploads arbitrary bytes; oversize is NOT_SENT and timeout stays UNCERTAIN', async () => {
  const transport = new TelegramPrivateTransport('12345:ISOLATED_ONLY_TOKEN_1234567890');
  const original = globalThis.fetch;
  let calls = 0;
  const delivery = { ownerId: '101', text: 'File', dedupeMarker: 'test', disableLinkPreviews: true as const,
    document: { filename: 'report.custom', mimeType: 'application/x-custom', content: new Uint8Array([1, 2, 3]) } };
  try {
    globalThis.fetch = async (_url, init) => {
      calls++;
      const upload = (init?.body as FormData).get('document') as File;
      assert.equal(upload.name, 'report.custom');
      assert.equal(upload.type, 'application/octet-stream');
      assert.deepEqual(new Uint8Array(await upload.arrayBuffer()), delivery.document.content);
      return Response.json({ ok: true, result: { message_id: 5, chat: { id: 101, type: 'private' } } });
    };
    assert.equal((await transport.sendPrivate(delivery)).kind, 'SENT');
    assert.deepEqual(await transport.sendPrivate({ ...delivery, document: { ...delivery.document, content: new Uint8Array(TELEGRAM_DOCUMENT_MAX_BYTES + 1) } }), { kind: 'NOT_SENT', reason: 'BAD_FORMAT' });
    assert.equal(calls, 1);
    globalThis.fetch = async () => { throw new Error('timeout'); };
    assert.deepEqual(await transport.sendPrivate(delivery), { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' });
  } finally { globalThis.fetch = original; }
});
