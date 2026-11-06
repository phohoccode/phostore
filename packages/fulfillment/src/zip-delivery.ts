import { zipSync } from 'fflate';
import { isJsonEntitlement, safeEntitlement } from '@sumistore/sumistore';
import type { DeliveryPart } from './delivery.js';

export const ZIP_MAX_BYTES = 8 * 1024 * 1024;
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
    !/^SS[A-Z0-9]{1,32}$/.test(code) ||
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
  let text = `📌 THÔNG TIN SẢN PHẨM\n📦 Sản phẩm: ${title}\n🧾 Mã đơn: ${code}\n🔢 Số lượng: ${order.quantity}\n💰 Đã thanh toán: ${new Intl.NumberFormat('vi-VN').format(amount)} VNĐ\n🕒 Tạo đơn: ${new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'medium' }).format(date)} (giờ Việt Nam)`;
  for (const [key, label] of [
    ['description', '📋 MÔ TẢ SẢN PHẨM'],
    ['instructions', '⚙️ HƯỚNG DẪN SỬ DỤNG'],
    ['warranty', '🛡️ BẢO HÀNH / LƯU Ý'],
  ] as const) {
    const value = metadata[key];
    if (value != null && (typeof value !== 'string' || value.length > 10000))
      throw new Error('INVALID_DELIVERY_METADATA');
    if (value?.trim()) text += `\n\n${label}\n${validText(value)}`;
  }
  text += '\n\n📎 Tài khoản / key được đóng gói trong tệp ZIP gửi tiếp theo. Giữ riêng tệp này.';
  // Fixed entry names and STORE mode avoid traversal and decompression amplification.
  const entries: Record<string, Uint8Array> = {
    'README.txt': Buffer.from(
      `Đơn: ${code}\nSản phẩm: ${title}\nSố lượng: ${items.length}\nMở account_NN.txt hoặc account_NN.json bằng trình đọc văn bản. Giữ riêng các tệp.`,
      'utf8',
    ),
  };
  items.forEach((item, i) => {
    entries[
      `account_${String(i + 1).padStart(2, '0')}.${isJsonEntitlement(item) ? 'json' : 'txt'}`
    ] = Buffer.from(item, 'utf8');
  });
  if (Object.values(entries).reduce((n, b) => n + b.length, 0) > ZIP_MAX_BYTES)
    throw new Error('ZIP_TOO_LARGE');
  const bytes = buildZip
    ? zipSync(entries, { level: 0, mtime: new Date(1980, 0, 1) })
    : new Uint8Array(0);
  if (bytes.length > ZIP_MAX_BYTES) throw new Error('ZIP_TOO_LARGE');
  const parts: DeliveryPart[] = [];
  let chunk = '';
  for (const char of text) {
    if (chunk.length + char.length > 3500) {
      parts.push({ text: chunk, kind: 'PRODUCT_INFO_MESSAGE' });
      chunk = '';
    }
    chunk += char;
  }
  if (chunk) parts.push({ text: chunk, kind: 'PRODUCT_INFO_MESSAGE' });
  parts.push({
    kind: 'CREDENTIAL_ZIP_DOCUMENT',
    text: `📦 Tệp tài khoản / key của đơn ${code} · ${items.length} sản phẩm. Chỉ sử dụng cho tài khoản của bạn.`,
    document: { filename: `SumiStore_${code}.zip`, content: bytes, mimeType: 'application/zip' },
  });
  return parts;
}
