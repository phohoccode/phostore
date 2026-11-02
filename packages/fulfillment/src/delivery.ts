import { z } from 'zod';
import { safeCredential } from '@sumistore/sumistore';

export type DeliveryResult =
  | { kind: 'SENT'; messageId: string }
  | {
      kind: 'NOT_SENT';
      reason: 'BOT_BLOCKED' | 'USER_UNAVAILABLE' | 'RATE_LIMITED';
      retryAfterSeconds?: number;
    }
  | { kind: 'UNCERTAIN'; reason: 'TRANSPORT_UNKNOWN' };
export type PrivateDelivery = {
  ownerId: string;
  text: string;
  dedupeMarker: string;
  disableLinkPreviews: true;
};
export interface PrivateDeliveryTransport {
  readonly mode: 'INTERCEPTED_TEST';
  sendPrivate(delivery: PrivateDelivery): Promise<DeliveryResult>;
}
/** No parse_mode: punctuation in credentials has its literal meaning. */
export function formatDelivery(publicCode: string, title: string, payload: unknown): string {
  const items = z.array(z.string()).min(1).max(100).parse(payload).map(safeCredential);
  const heading = safeCredential(title).slice(0, 180);
  if (
    !/^SS[A-Z0-9]{1,32}$/.test(publicCode) ||
    /https?:|www\.|sumistore|supplier_source|source_sentinel/i.test(heading)
  )
    throw new Error('UNSAFE_DELIVERY_TITLE');
  const text = `🧪 TEST — Nội dung tổng hợp, không phải tài khoản thật\nĐơn: ${publicCode}\n${heading}\n\n${items.map((v, i) => `${i + 1}. ${v}`).join('\n')}\n\nGiữ riêng thông tin này. Liên hệ /support nếu cần hỗ trợ.`;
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
