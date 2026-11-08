import { GrammyError } from 'grammy';
import type { InlineKeyboardMarkup } from 'grammy/types';
import { decorationRejected, neutralBotMarkup } from '@sumistore/contracts';
import { setTimeout as delay } from 'node:timers/promises';
export async function telegramCall<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++)
    try {
      return await call();
    } catch (error) {
      if (error instanceof GrammyError && error.error_code === 429 && attempt < 2) {
        const seconds = error.parameters.retry_after ?? 1;
        if (seconds > 5) throw new Error('telegram_rate_limited');
        await delay(Math.max(1, seconds) * 1000);
        continue;
      }
      throw error;
    }
}
/** A confirmed rejection cannot have sent a message. Unknown transport results
 * are propagated without resending; this wrapper never replays business work. */
export async function telegramPresentation<T>(
  markup: InlineKeyboardMarkup,
  call: (markup: InlineKeyboardMarkup) => Promise<T>,
): Promise<T> {
  try {
    return await telegramCall(() => call(markup));
  } catch (error) {
    if (
      error instanceof GrammyError &&
      decorationRejected(error.error_code, error.description) &&
      markup.inline_keyboard.some((row) => row.some((b) => b.style || b.icon_custom_emoji_id))
    )
      return telegramCall(() => call(neutralBotMarkup(markup)));
    throw error;
  }
}
export class UserRateLimit {
  private readonly buckets = new Map<string, { start: number; count: number }>();
  constructor(
    private readonly limit = 12,
    private readonly windowMs = 60000,
  ) {}
  allow(user: string, now = Date.now()): boolean {
    for (const [id, v] of this.buckets) if (now - v.start >= this.windowMs) this.buckets.delete(id);
    if (this.buckets.size >= 10000 && !this.buckets.has(user)) return false;
    const bucket = this.buckets.get(user) ?? { start: now, count: 0 };
    bucket.count++;
    this.buckets.set(user, bucket);
    return bucket.count <= this.limit;
  }
}
