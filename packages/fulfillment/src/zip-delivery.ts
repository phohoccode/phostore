import { zipSync } from 'fflate';
import { isJsonEntitlement, parseEntitlement, safeEntitlement, safeFilename } from '@sumistore/sumistore';
import type { DeliveryEntity, DeliveryPart } from './delivery.js';
import { formatBotTime, formatBotVnd } from '@sumistore/contracts';

export const ZIP_MAX_BYTES = 8 * 1024 * 1024;
export const CUSTOMER_DOWNLOAD_MAX_BYTES = 8 * 1024 * 1024;

export function attachmentDisposition(filename: string): string {
  safeFilename(filename);
  const fallback = filename.replace(/[^a-zA-Z0-9._ -]/g, '_');
  const encoded = encodeURIComponent(filename).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/** Only explicit file entitlements become direct downloads; accounts remain bundled. */
export function buildCustomerArtifact(order: DeliverySnapshot, payload: unknown, forceZip = false) {
  try {
    const document = buildArtifact(order, payload, forceZip);
    console.info(JSON.stringify({
      service: 'fulfillment', event: 'customer.artifact.built',
      bytes: document.content.byteLength,
      format: !forceZip && Array.isArray(payload) && payload.length === 1 && parseEntitlement(payload[0]).kind === 'file'
        ? 'DIRECT' : 'ZIP',
      forceZip, binaryFallback: document.mimeType === 'application/octet-stream',
    }));
    return document;
  } catch (error) {
    // Never include supplier payloads, filenames, URLs or raw error messages in logs.
    const reason = error instanceof Error && ['ZIP_TOO_LARGE', 'DOWNLOAD_TOO_LARGE'].includes(error.message)
      ? 'SIZE_LIMIT' : 'INVALID_ARTIFACT';
    console.warn(JSON.stringify({ service: 'fulfillment', event: 'customer.artifact.failed', reason, forceZip }));
    throw error;
  }
}

function buildArtifact(order: DeliverySnapshot, payload: unknown, forceZip: boolean) {
  planZipDelivery(order, payload, false);
  if (!forceZip && Array.isArray(payload) && payload.length === 1) {
    const parsed = parseEntitlement(payload[0]);
    if (parsed.kind === 'file') {
      if (parsed.bytes.byteLength > CUSTOMER_DOWNLOAD_MAX_BYTES) throw new Error('DOWNLOAD_TOO_LARGE');
      return { filename: parsed.filename, mimeType: parsed.mimeType, content: parsed.bytes };
    }
  }
  const document = planZipDelivery(order, payload).at(-1)!.document!;
  if (!(document.content instanceof Uint8Array) || document.content.byteLength > CUSTOMER_DOWNLOAD_MAX_BYTES)
    throw new Error('DOWNLOAD_TOO_LARGE');
  return { filename: document.filename, mimeType: document.mimeType, content: document.content };
}

/** Keep persisted part numbering/kinds stable while allowing a single supplier file. */
export function planArtifactDelivery(order: DeliverySnapshot, payload: unknown, buildZip = true): DeliveryPart[] {
  const parts = planZipDelivery(order, payload, false);
  if (Array.isArray(payload) && payload.length === 1) {
    const parsed = parseEntitlement(payload[0]);
    if (parsed.kind === 'file') {
      const last = parts.at(-1)!;
      last.document = { filename: parsed.filename, mimeType: parsed.mimeType, content: parsed.bytes };
      for (const part of parts) part.text = part.text.replace('tệp ZIP', 'tệp');
      return parts;
    }
  }
  return buildZip ? planZipDelivery(order, payload) : parts;
}
export type DeliverySnapshot = {
  public_code: string;
  product_title_snapshot: string;
  quantity: number;
  total_snapshot_vnd: string | number;
  created_at: string | Date;
  delivery_metadata_snapshot: { description?: string; instructions?: string; warranty?: string };
};

function validText(value: string): string {
  if (
    Buffer.from(value, 'utf8').toString('utf8') !== value ||
    [...value].some((c) => {
      const n = c.codePointAt(0)!;
      return (n < 32 && ![9, 10, 13].includes(n)) || (n >= 127 && n <= 159);
    })
  )
    throw new Error('INVALID_DELIVERY_TEXT');
  return value;
}

export function planZipDelivery(
  order: DeliverySnapshot,
  payload: unknown,
  buildZip = true,
): DeliveryPart[] {
  // Planning/info dispatch validates all payloads but does not allocate an archive.
  // The document transport rejects an empty placeholder; only its part builds bytes.
  const code = order.public_code;
  if (
    !/^(?:SS[A-Z0-9]{1,32}|V2-[0-9]{13})$/.test(code) ||
    !Number.isInteger(order.quantity) ||
    order.quantity < 1 ||
    order.quantity > 100
  )
    throw new Error('INVALID_DELIVERY_SNAPSHOT');
  if (
    !Array.isArray(payload) ||
    payload.length !== order.quantity ||
    payload.some((x) => typeof x !== 'string') ||
    new Set(payload).size !== payload.length
  )
    throw new Error('ZIP_QUANTITY_MISMATCH');
  const items = (payload as string[]).map((x) => validText(safeEntitlement(x)));
  const title = validText(order.product_title_snapshot);
  const amount = Number(order.total_snapshot_vnd);
  const date = new Date(order.created_at);
  if (
    !title ||
    title.length > 300 ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !Number.isFinite(date.getTime())
  )
    throw new Error('INVALID_DELIVERY_SNAPSHOT');
  const metadata = order.delivery_metadata_snapshot;
  let text = `📦 Thông tin đơn hàng\n\nSản phẩm: ${title}\nMã đơn: ${code}\nSố lượng: ${order.quantity}\nĐã thanh toán: ${formatBotVnd(amount)}\nTạo đơn: ${formatBotTime(date)} (giờ Việt Nam)`;
  const entityRanges: DeliveryEntity[] = [];
  for (const [key, label] of [
    ['description', 'Mô tả sản phẩm'],
    ['instructions', 'Hướng dẫn sử dụng'],
    ['warranty', 'Bảo hành / lưu ý'],
  ] as const) {
    const value = metadata[key];
    if (value != null && (typeof value !== 'string' || value.length > 10000))
      throw new Error('INVALID_DELIVERY_METADATA');
    if (value?.trim()) {
      const safeValue = validText(value);
      text += `\n\n${label}\n`;
      if (key === 'description')
        entityRanges.push({ type: 'blockquote', offset: text.length, length: safeValue.length });
      text += safeValue;
    }
  }
  text +=
    '\n\n📎 Tài khoản / key nằm trong tệp ZIP gửi tiếp theo. Giữ riêng tệp này; dùng /support kèm mã đơn nếu cần hỗ trợ.';
  // Fixed entry names and STORE mode avoid traversal and decompression amplification.
  const entries: Record<string, Uint8Array> = {
    'README.txt': Buffer.from(
      `Đơn: ${code}\nSản phẩm: ${title}\nSố lượng: ${items.length}\nMở account_NN.txt hoặc account_NN.json bằng trình đọc văn bản. Giữ riêng các tệp.`,
      'utf8',
    ),
  };
  items.forEach((item, i) => {
    const parsed = parseEntitlement(item);
    if (parsed.kind === 'file') {
      const extension = parsed.filename.includes('.')
        ? parsed.filename.slice(parsed.filename.lastIndexOf('.') + 1).toLowerCase()
        : 'bin';
      entries[`file_${String(i + 1).padStart(2, '0')}.${extension}`] = Buffer.from(parsed.bytes);
    } else {
      entries[
        `account_${String(i + 1).padStart(2, '0')}.${isJsonEntitlement(item) ? 'json' : 'txt'}`
      ] = Buffer.from(parsed.kind === 'url' ? parsed.value : item, 'utf8');
    }
  });
  // STORE ZIP: local header + central header + two copies of each UTF-8 filename.
  const archiveSize = 22 + Object.entries(entries).reduce(
    (n, [name, bytes]) => n + bytes.length + 76 + 2 * Buffer.byteLength(name, 'utf8'), 0,
  );
  if (archiveSize > ZIP_MAX_BYTES)
    throw new Error('ZIP_TOO_LARGE');
  const bytes = buildZip
    ? zipSync(entries, { level: 0, mtime: new Date(1980, 0, 1) })
    : new Uint8Array(0);
  if (bytes.length > ZIP_MAX_BYTES) throw new Error('ZIP_TOO_LARGE');
  const parts: DeliveryPart[] = [];
  let chunk = '';
  let chunkStart = 0;
  // Keep the existing UTF-16 chunk boundaries so already planned delivery parts stay stable.
  const pushChunk = (value: string, start: number) => {
    const entities = entityRanges
      .map((range) => {
        const rangeStart = Math.max(range.offset, start);
        const rangeEnd = Math.min(range.offset + range.length, start + value.length);
        return rangeEnd > rangeStart
          ? { type: range.type, offset: rangeStart - start, length: rangeEnd - rangeStart }
          : null;
      })
      .filter((entity): entity is DeliveryEntity => entity !== null);
    parts.push({
      text: value,
      kind: 'PRODUCT_INFO_MESSAGE',
      ...(entities.length ? { entities } : {}),
    });
  };
  for (const char of text) {
    if (chunk.length + char.length > 3500) {
      pushChunk(chunk, chunkStart);
      chunkStart += chunk.length;
      chunk = '';
    }
    chunk += char;
  }
  if (chunk) pushChunk(chunk, chunkStart);
  parts.push({
    kind: 'CREDENTIAL_ZIP_DOCUMENT',
    text: `📦 Tệp tài khoản / key của đơn ${code} · ${items.length} sản phẩm. Chỉ sử dụng cho tài khoản của bạn.`,
    document: { filename: `SumiStore_${code}.zip`, content: bytes, mimeType: 'application/zip' },
  });
  return parts;
}
