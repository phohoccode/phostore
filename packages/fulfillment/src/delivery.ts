import { z } from 'zod';
import { ZIP_MAX_BYTES } from './zip-delivery.js';
import {
  isJsonEntitlement,
  parseEntitlement,
  safeCredential,
  safeEntitlement,
} from '@sumistore/sumistore';
import {
  botButton,
  decorationRejected,
  neutralBotMarkup,
  type BotButton,
} from '@sumistore/contracts';

export type DeliveryResult =
  | { kind: 'SENT'; messageId: string }
  | {
      kind: 'NOT_SENT';
      reason: 'BOT_BLOCKED' | 'USER_UNAVAILABLE' | 'RATE_LIMITED' | 'BAD_FORMAT' | 'AUTH_ERROR';
      retryAfterSeconds?: number;
    }
  | { kind: 'UNCERTAIN'; reason: 'TRANSPORT_UNKNOWN' };
export type DeliveryMimeType =
  | 'application/json'
  | 'text/plain'
  | 'application/octet-stream'
  | 'application/pdf'
  | 'application/zip'
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp';
export type PrivateDelivery = {
  ownerId: string;
  text: string;
  dedupeMarker: string;
  disableLinkPreviews: true;
  /** Native Telegram formatting for product descriptions and copyable values. */
  entities?: DeliveryEntity[];
  replyMarkup?: { inline_keyboard: Array<Array<BotButton>> };
  document?:
    | {
        filename: string;
        content: string | Uint8Array;
        mimeType: DeliveryMimeType;
      };
};

/** Message entities emitted by the worker. Offsets use Telegram's UTF-16 convention. */
export type DeliveryEntity = { type: 'code' | 'blockquote'; offset: number; length: number };

export function orderCopyPresentation(
  text: string,
  publicCode: string,
  existingEntities: DeliveryEntity[] = [],
) {
  const label = ['Đơn: ', 'Mã đơn: ', '📦 Tệp tài khoản / key của đơn '].find((value) =>
    text.includes(`${value}${publicCode}`),
  );
  const offset = label ? text.indexOf(`${label}${publicCode}`) + label.length : -1;
  const entities = [...existingEntities];
  if (offset >= 0 && !entities.some((entity) => entity.type === 'code' && entity.offset === offset))
    entities.push({ type: 'code', offset, length: publicCode.length });
  entities.sort((a, b) => a.offset - b.offset);
  return {
    ...(entities.length ? { entities } : {}),
    ...(offset >= 0
      ? {
          replyMarkup: {
            inline_keyboard: [
              [botButton('copy', '📋 Sao chép mã đơn', { copy_text: { text: publicCode } })],
            ],
          },
        }
      : {}),
  };
}
export interface PrivateDeliveryTransport {
  readonly mode: 'INTERCEPTED_TEST' | 'LIVE';
  sendPrivate(delivery: PrivateDelivery): Promise<DeliveryResult>;
}
/** No parse_mode: punctuation in credentials has its literal meaning. */
export function formatDelivery(
  publicCode: string,
  title: string,
  payload: unknown,
  mode: 'TEST' | 'LIVE' = 'TEST',
): string {
  const items = z.array(z.string()).min(1).max(100).parse(payload).map(safeCredential);
  const heading = safeCredential(title).slice(0, 180);
  if (
    (mode === 'TEST' && !/^SS[A-Z0-9]{1,32}$/.test(publicCode)) ||
    /https?:|www\.|sumistore|supplier_source|source_sentinel/i.test(heading)
  )
    throw new Error('UNSAFE_DELIVERY_TITLE');
  const prefix = mode === 'TEST' ? '🧪 TEST — Nội dung tổng hợp, không phải tài khoản thật\n' : '';
  const text = `${prefix}Đơn: ${publicCode}\n${heading}\n\n${items.map((v, i) => `${i + 1}. ${v}`).join('\n')}\n\nGiữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.`;
  if (text.length > 3500) throw new Error('DELIVERY_TOO_LARGE');
  return text;
}
export class InterceptedTelegramTransport implements PrivateDeliveryTransport {
  readonly mode = 'INTERCEPTED_TEST' as const;
  readonly sent: PrivateDelivery[] = [];
  calls = 0;
  constructor(
    private readonly scenario:
      'success' | '403' | 'missing' | '429' | 'timeout' | 'crash' = 'success',
  ) {}
  async sendPrivate(value: PrivateDelivery): Promise<DeliveryResult> {
    this.calls++;
    if (!/^[0-9]{1,16}$/.test(value.ownerId))
      return { kind: 'NOT_SENT', reason: 'USER_UNAVAILABLE' };
    if (this.scenario === '403') return { kind: 'NOT_SENT', reason: 'BOT_BLOCKED' };
    if (this.scenario === 'missing') return { kind: 'NOT_SENT', reason: 'USER_UNAVAILABLE' };
    if (this.scenario === '429' && this.calls === 1)
      return { kind: 'NOT_SENT', reason: 'RATE_LIMITED', retryAfterSeconds: 2 };
    if (this.scenario === 'timeout') return { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
    this.sent.push({ ...value });
    if (this.scenario === 'crash') throw new Error('SIMULATED_CRASH_AFTER_SEND');
    return { kind: 'SENT', messageId: `TEST_MESSAGE_${this.calls}` };
  }
}

/** Deterministic chunks; each credential remains intact and is numbered i/N. */
export function formatDeliveryParts(publicCode: string, title: string, payload: unknown): string[] {
  if (!/^SS[A-Z0-9]{1,32}$/.test(publicCode)) throw new Error('INVALID_ORDER_CODE');
  const items = z.array(z.string()).min(1).max(100).parse(payload).map(safeCredential);
  if (!title || /https?:|www\.|sumistore|supplier_source|source_sentinel/i.test(title))
    throw new Error('UNSAFE_DELIVERY_TITLE');
  const heading = [...title]
    .map((char) => (char.codePointAt(0)! < 32 || char.codePointAt(0) === 127 ? ' ' : char))
    .join('')
    .slice(0, 180);
  const prefix = `Đơn: ${publicCode}\n${heading}\nSố lượng: ${items.length}\n\n`;
  const suffix = '\nGiữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.';
  const parts: string[] = [];
  let current = prefix;
  items.forEach((item, index) => {
    const line = `${index + 1}/${items.length}. ${item}\n`;
    if (current.length + line.length + suffix.length > 3500) {
      parts.push(current + suffix);
      current = prefix;
    }
    current += line;
  });
  parts.push(current + suffix);
  return parts;
}

export type DeliveryPart = Pick<PrivateDelivery, 'text' | 'document' | 'entities'> & {
  kind?: 'PRODUCT_INFO_MESSAGE' | 'CREDENTIAL_ZIP_DOCUMENT';
};

/** Preserve each product intact; long/multiline text and JSON become memory-only files. */
export function planDeliveryParts(
  publicCode: string,
  title: string,
  payload: unknown,
): DeliveryPart[] {
  const items = z.array(z.string()).min(1).max(100).parse(payload).map(safeEntitlement);
  const parsedItems = items.map((item) => ({ item, parsed: parseEntitlement(item) }));
  const needsFile = ({ item, parsed }: (typeof parsedItems)[number]) =>
    parsed.kind === 'file' ||
    parsed.kind === 'url' ||
    isJsonEntitlement(item) ||
    item.length > 1500 ||
    /[\r\n\t]/.test(item);
  if (!parsedItems.some(needsFile))
    return formatDeliveryParts(publicCode, title, items).map((text) => ({ text }));
  if (!/^SS[A-Z0-9]{1,32}$/.test(publicCode)) throw new Error('INVALID_ORDER_CODE');
  const heading = safeCredential(title).slice(0, 180);
  return parsedItems.map(({ item, parsed }, index) => {
    const text = `Đơn: ${publicCode}\n${heading}\nSản phẩm: ${index + 1}/${items.length}\n`;
    if (parsed.kind === 'url')
      return {
        text: `${text}${parsed.value}\nGiữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.`,
      };
    if (parsed.kind === 'file') {
      const extension = parsed.filename.includes('.')
        ? parsed.filename.slice(parsed.filename.lastIndexOf('.') + 1).toLowerCase()
        : 'bin';
      return {
        text: `${text}Sản phẩm nằm trong file đính kèm. Giữ riêng file này.`,
        document: {
          filename: `${publicCode}-${index + 1}.${extension}`,
          content: parsed.bytes,
          mimeType: parsed.mimeType as DeliveryMimeType,
        },
      };
    }
    const json = isJsonEntitlement(item);
    return needsFile({ item, parsed })
      ? {
          text: `${text}Sản phẩm nằm trong file ${json ? 'JSON' : 'TXT'} đính kèm. Giữ riêng file này.`,
          document: {
            filename: `${publicCode}-${index + 1}.${json ? 'json' : 'txt'}`,
            content: item,
            mimeType: json ? ('application/json' as const) : ('text/plain' as const),
          },
        }
      : { text: `${text}${item}\nGiữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.` };
  });
}

/** Telegram has no idempotent send API. Any uncertain response must stop resend. */
export class TelegramPrivateTransport implements PrivateDeliveryTransport {
  readonly mode = 'LIVE' as const;
  constructor(private readonly token: string) {
    if (!/^[0-9]+:[A-Za-z0-9_-]{20,}$/.test(token)) throw new Error('TELEGRAM_CONFIG_INVALID');
  }
  async sendPrivate(value: PrivateDelivery): Promise<DeliveryResult> {
    if (
      !/^[1-9][0-9]{0,15}$/.test(value.ownerId) ||
      BigInt(value.ownerId) > BigInt(Number.MAX_SAFE_INTEGER)
    )
      return { kind: 'NOT_SENT', reason: 'USER_UNAVAILABLE' };
    if (!value.text || value.text.length > (value.document ? 1000 : 3500))
      return { kind: 'NOT_SENT', reason: 'BAD_FORMAT' };
    try {
      let body: string | FormData;
      if (value.document) {
        if (value.document.mimeType === 'application/zip') {
          if (
            !/^SumiStore_SS[A-Z0-9]{1,32}\.zip$/.test(value.document.filename) ||
            value.document.content.length < 22 ||
            value.document.content.length > ZIP_MAX_BYTES
          )
            return { kind: 'NOT_SENT', reason: 'BAD_FORMAT' };
        } else {
          const json = value.document.mimeType === 'application/json';
          if (
            !/^SS[A-Z0-9]{1,32}-[1-9][0-9]{0,2}\.[a-z0-9]{1,12}$/.test(value.document.filename) ||
            !['application/json', 'text/plain', 'application/octet-stream', 'application/pdf', 'application/zip', 'image/jpeg', 'image/png', 'image/webp'].includes(value.document.mimeType) ||
            !(typeof value.document.content === 'string' || value.document.content instanceof Uint8Array)
          )
            return { kind: 'NOT_SENT', reason: 'BAD_FORMAT' };
          if (typeof value.document.content === 'string') {
            if (value.document.mimeType !== 'application/json' && value.document.mimeType !== 'text/plain')
              return { kind: 'NOT_SENT', reason: 'BAD_FORMAT' };
            try {
              safeEntitlement(value.document.content);
            } catch {
              return { kind: 'NOT_SENT', reason: 'BAD_FORMAT' };
            }
          } else if (value.document.content.byteLength > 512 * 1024)
            return { kind: 'NOT_SENT', reason: 'BAD_FORMAT' };
        }
        body = new FormData();
        body.set('chat_id', value.ownerId);
        body.set('caption', value.text);
        if (value.entities) body.set('caption_entities', JSON.stringify(value.entities));
        if (value.replyMarkup) body.set('reply_markup', JSON.stringify(value.replyMarkup));
        body.set('protect_content', 'true');
        body.set(
          'document',
          new Blob(
            [
              typeof value.document.content === 'string'
                ? value.document.content
                : new Uint8Array(value.document.content),
            ],
            { type: value.document.mimeType },
          ),
          value.document.filename,
        );
      } else {
        body = JSON.stringify({
          chat_id: value.ownerId,
          text: value.text,
          protect_content: true,
          link_preview_options: { is_disabled: true },
          ...(value.entities ? { entities: value.entities } : {}),
          ...(value.replyMarkup ? { reply_markup: value.replyMarkup } : {}),
        });
      }
      const response = await fetch(
        `https://api.telegram.org/bot${this.token}/${value.document ? 'sendDocument' : 'sendMessage'}`,
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
          ...(value.document ? {} : { headers: { 'content-type': 'application/json' } }),
          body,
        },
      );
      // Do not retain or log raw responses: Telegram echoes the message text.
      if (!response.body) return { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > 65536) {
            await reader.cancel();
            return { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
          }
          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      const result = JSON.parse(raw) as {
        ok?: boolean;
        error_code?: number;
        parameters?: { retry_after?: number };
        description?: string;
        result?: { message_id?: number; chat?: { id?: number; type?: string } };
      };
      if (
        response.ok &&
        result.ok === true &&
        Number.isSafeInteger(result.result?.message_id) &&
        result.result!.message_id! > 0 &&
        result.result!.chat?.type === 'private' &&
        String(result.result!.chat?.id) === value.ownerId
      )
        return { kind: 'SENT', messageId: String(result.result!.message_id) };
      if (result.ok === false && result.error_code === 429)
        return {
          kind: 'NOT_SENT',
          reason: 'RATE_LIMITED',
          retryAfterSeconds: result.parameters?.retry_after ?? 30,
        };
      if (result.ok === false && result.error_code === 403)
        return { kind: 'NOT_SENT', reason: 'BOT_BLOCKED' };
      if (result.ok === false && result.error_code === 401)
        return { kind: 'NOT_SENT', reason: 'AUTH_ERROR' };
      if (result.ok === false && result.error_code === 400) {
        if (
          value.replyMarkup &&
          decorationRejected(400, result.description ?? '') &&
          value.replyMarkup.inline_keyboard.some((row) =>
            row.some((button) => button.style || button.icon_custom_emoji_id),
          )
        ) {
          // Telegram explicitly rejected this request before sending. Retry the
          // same content once, without decorative fields; never recreate a job.
          return this.sendPrivate({ ...value, replyMarkup: neutralBotMarkup(value.replyMarkup) });
        }
        return { kind: 'NOT_SENT', reason: 'BAD_FORMAT' };
      }
      return { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
    } catch {
      return { kind: 'UNCERTAIN', reason: 'TRANSPORT_UNKNOWN' };
    }
  }
}
