import type { Context } from 'grammy';
import type { CustomerReadRepository } from '@sumistore/customer';

export type NavigationMessageKind = 'TEXT' | 'REPLY_HOME';
type PhaseLogger = (event: string, durationMs: number, outcome: string) => void;
type Session = {
  loaded: boolean;
  messageId: number;
  messageKind: NavigationMessageKind;
  version: number;
};

const chatKey = (ctx: Context) =>
  ctx.chat?.id != null && ctx.from?.id != null ? `${ctx.from.id}:${ctx.chat.id}` : undefined;

/**
 * Tracks one transient navigation anchor per private chat. Only message
 * metadata is persisted; fulfillment and payment messages never enter this
 * lifecycle.
 */
export class NavigationLifecycle {
  private readonly sessions = new Map<string, Session>();
  private readonly queues = new Map<string, Promise<void>>();

  constructor(private readonly repository?: CustomerReadRepository) {}

  async serialize<T>(ctx: Context, task: () => Promise<T>): Promise<T> {
    const key = chatKey(ctx);
    if (!key) return task();
    const previous = this.queues.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.queues.set(key, next);
    await previous.catch(() => {});
    try {
      return await task();
    } finally {
      release();
      if (this.queues.get(key) === next) this.queues.delete(key);
    }
  }

  async active(ctx: Context): Promise<Session | null> {
    const key = chatKey(ctx);
    if (!key) return null;
    const cached = this.sessions.get(key);
    if (cached?.loaded) return cached.messageId > 0 ? cached : null;
    const owner = String(ctx.from!.id);
    const chat = String(ctx.chat!.id);
    let persisted: Awaited<ReturnType<NonNullable<CustomerReadRepository['navigationSession']>>> =
      null;
    try {
      persisted = (await this.repository?.navigationSession?.(owner, chat)) ?? null;
    } catch {
      console.warn(
        JSON.stringify({ service: 'bot', event: 'navigation.persistence', outcome: 'failed' }),
      );
    }
    const session: Session = persisted
      ? {
          loaded: true,
          messageId: persisted.messageId,
          messageKind: persisted.messageKind,
          version: persisted.version,
        }
      : { loaded: true, messageId: 0, messageKind: 'TEXT', version: 0 };
    this.sessions.set(key, session);
    return session.messageId > 0 ? session : null;
  }

  async replace(
    ctx: Context,
    messageId: number,
    messageKind: NavigationMessageKind,
    phase?: PhaseLogger,
  ): Promise<void> {
    if (!Number.isSafeInteger(messageId) || messageId < 1) return;
    const key = chatKey(ctx);
    if (!key) return;
    const previous = await this.active(ctx);
    const owner = String(ctx.from!.id);
    const chat = String(ctx.chat!.id);
    const next: Session = {
      loaded: true,
      messageId,
      messageKind,
      version: (previous?.version ?? 0) + 1,
    };
    this.sessions.set(key, next);
    let persisted = true;
    try {
      await this.repository?.saveNavigationSession?.(owner, chat, messageId, messageKind);
    } catch {
      persisted = false;
      console.warn(
        JSON.stringify({ service: 'bot', event: 'navigation.persistence', outcome: 'failed' }),
      );
    }
    // Keep the previous Telegram message when the durable anchor could not be
    // written. The in-process cache can still serve this update, while a
    // restart can safely recover the old anchor instead of a deleted one.
    if (!persisted || !previous || previous.messageId === messageId) return;
    const startedAt = Date.now();
    try {
      await ctx.api.deleteMessage(Number(ctx.chat!.id), previous.messageId);
      phase?.('navigation.delete', Date.now() - startedAt, 'succeeded');
    } catch {
      phase?.('navigation.delete', Date.now() - startedAt, 'failed');
    }
  }

  async clear(ctx: Context, messageId?: number): Promise<void> {
    const key = chatKey(ctx);
    if (key) {
      const current = this.sessions.get(key);
      if (!messageId || !current || current.messageId === messageId)
        this.sessions.set(key, { loaded: true, messageId: 0, messageKind: 'TEXT', version: 0 });
    }
    try {
      await this.repository?.clearNavigationSession?.(
        String(ctx.from!.id),
        String(ctx.chat!.id),
        messageId,
      );
    } catch {
      console.warn(
        JSON.stringify({ service: 'bot', event: 'navigation.persistence', outcome: 'failed' }),
      );
    }
  }

  /** Detach a navigation message that has become a durable payment message,
   * or remove it after a successful text-to-photo replacement. */
  async retire(ctx: Context, messageId: number, phase?: PhaseLogger): Promise<void> {
    const current = await this.active(ctx);
    if (!current || current.messageId !== messageId) return;
    await this.clear(ctx, messageId);
    const startedAt = Date.now();
    try {
      await ctx.api.deleteMessage(Number(ctx.chat!.id), messageId);
      phase?.('navigation.delete', Date.now() - startedAt, 'succeeded');
    } catch {
      phase?.('navigation.delete', Date.now() - startedAt, 'failed');
    }
  }
}

export function messageIdOf(value: unknown): number | undefined {
  if (!value || typeof value !== 'object' || !('message_id' in value)) return undefined;
  const messageId = Number((value as { message_id?: unknown }).message_id);
  return Number.isSafeInteger(messageId) && messageId > 0 ? messageId : undefined;
}
