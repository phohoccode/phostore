import type { Context } from 'grammy';
import type { CustomerReadRepository } from '@sumistore/customer';
import { telegramCall } from './reliability.js';
import { AsyncLocalStorage } from 'node:async_hooks';

export type NavigationMessageKind = 'TEXT' | 'REPLY_HOME';
type PhaseLogger = (event: string, durationMs: number, outcome: string) => void;
type Session = {
  loaded: boolean;
  messageId: number;
  messageKind: NavigationMessageKind;
  version: number;
  active: boolean;
  screenKind: string;
  keyboardInstalled: boolean;
};

const threadId = (ctx: Context) => ctx.msg?.message_thread_id ?? 0;
const chatKey = (ctx: Context) =>
  ctx.chat?.id != null && ctx.from?.id != null
    ? `${ctx.from.id}:${ctx.chat.id}:${threadId(ctx)}`
    : undefined;

/**
 * Tracks one transient navigation anchor per private chat. Only message
 * metadata is persisted; fulfillment and payment messages never enter this
 * lifecycle.
 */
export class NavigationLifecycle {
  private readonly sessions = new Map<string, Session>();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly lockContext = new AsyncLocalStorage<Set<string>>();
  private readonly tracked = new Map<string, Set<number>>();

  constructor(private readonly repository?: CustomerReadRepository) {}

  async serialize<T>(ctx: Context, task: () => Promise<T>): Promise<T> {
    const key = chatKey(ctx);
    if (!key) return task();
    const held = this.lockContext.getStore();
    if (held?.has(key)) return task();
    const previous = this.queues.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.queues.set(key, next);
    await previous.catch(() => {});
    try {
      const nextHeld = new Set(held ?? []);
      nextHeld.add(key);
      const run = () =>
        this.lockContext.run(nextHeld, async () => {
          // Re-read durable metadata under the lock, including after another instance/restart.
          if (this.repository?.navigationSession) this.sessions.delete(key);
          return task();
        });
      return this.repository?.withNavigationLock
        ? await this.repository.withNavigationLock(
            String(ctx.from!.id),
            String(ctx.chat!.id),
            threadId(ctx),
            run,
          )
        : await run();
    } finally {
      release();
      if (this.queues.get(key) === next) this.queues.delete(key);
    }
  }

  /** Old catalogue callbacks must not be allowed to recreate a retired screen. */
  async isStaleCatalogueCallback(ctx: Context, data: string): Promise<boolean> {
    if (!ctx.callbackQuery?.message || data.startsWith('notice:')) return false;
    const callbackMessageId = Number(
      'message_id' in ctx.callbackQuery.message ? ctx.callbackQuery.message.message_id : 0,
    );
    const current = await this.active(ctx);
    if (callbackMessageId === current?.messageId) return false;
    const tracked = this.repository?.isNavigationMessage
      ? await this.repository.isNavigationMessage(
          String(ctx.from!.id),
          String(ctx.chat!.id),
          threadId(ctx),
          callbackMessageId,
        )
      : this.tracked.get(chatKey(ctx)!)?.has(callbackMessageId);
    // Persistent payment/order/notice buttons remain usable. A quantity callback
    // must always originate on the verified active navigation message.
    return Boolean(tracked || data.startsWith('q:'));
  }

  async keyboardInstalled(ctx: Context): Promise<boolean> {
    await this.active(ctx);
    return this.sessions.get(chatKey(ctx)!)?.keyboardInstalled ?? false;
  }

  async active(ctx: Context): Promise<Session | null> {
    const key = chatKey(ctx);
    if (!key) return null;
    const cached = this.sessions.get(key);
    if (cached?.loaded) return cached.messageId > 0 && cached.active ? cached : null;
    const owner = String(ctx.from!.id);
    const chat = String(ctx.chat!.id);
    let persisted: Awaited<ReturnType<NonNullable<CustomerReadRepository['navigationSession']>>> =
      null;
    try {
      persisted = (await this.repository?.navigationSession?.(owner, chat, threadId(ctx))) ?? null;
    } catch {
      throw new Error('NAVIGATION_STATE_UNAVAILABLE');
    }
    const session: Session = persisted
      ? {
          loaded: true,
          messageId: persisted.messageId,
          messageKind: persisted.messageKind,
          version: persisted.version,
          active: persisted.active ?? false,
          screenKind: persisted.screenKind ?? 'LEGACY',
          keyboardInstalled: persisted.keyboardInstalled ?? false,
        }
      : {
          loaded: true,
          messageId: 0,
          messageKind: 'TEXT',
          version: 0,
          active: false,
          screenKind: 'LEGACY',
          keyboardInstalled: false,
        };
    this.sessions.set(key, session);
    return session.messageId > 0 && session.active ? session : null;
  }

  async replace(
    ctx: Context,
    messageId: number,
    messageKind: NavigationMessageKind,
    phase?: PhaseLogger,
    screenKind = 'NOTICE',
    keyboardInstalled = false,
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
      active: true,
      screenKind,
      keyboardInstalled: keyboardInstalled || (this.sessions.get(key)?.keyboardInstalled ?? false),
    };
    this.sessions.set(key, next);
    if (!this.repository?.isNavigationMessage) {
      const ids = this.tracked.get(key) ?? new Set<number>();
      ids.add(messageId);
      this.tracked.set(key, ids);
    }
    let persisted = true;
    try {
      await this.repository?.saveNavigationSession?.(owner, chat, messageId, messageKind, {
        screenKind,
        threadId: threadId(ctx),
        keyboardInstalled: next.keyboardInstalled,
      });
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
      await telegramCall(() => ctx.api.deleteMessage(Number(ctx.chat!.id), previous.messageId));
      phase?.('navigation.delete', Date.now() - startedAt, 'succeeded');
    } catch {
      phase?.('navigation.delete', Date.now() - startedAt, 'failed');
      console.warn(
        JSON.stringify({
          service: 'bot',
          event: 'navigation.delete',
          outcome: 'ignored',
        }),
      );
    }
  }

  async clear(ctx: Context, messageId?: number, promoted = false): Promise<void> {
    const key = chatKey(ctx);
    await this.repository?.clearNavigationSession?.(
      String(ctx.from!.id),
      String(ctx.chat!.id),
      messageId,
      threadId(ctx),
      promoted,
    );
    if (promoted && messageId) this.tracked.get(key!)?.delete(messageId);
    if (key) {
      const current = this.sessions.get(key);
      if (!messageId || !current || current.messageId === messageId)
        this.sessions.set(key, {
          loaded: true,
          messageId: current?.messageId ?? 0,
          messageKind: current?.messageKind ?? 'TEXT',
          version: current?.version ?? 0,
          active: false,
          screenKind: current?.screenKind ?? 'LEGACY',
          keyboardInstalled: current?.keyboardInstalled ?? false,
        });
    }
  }

  /** Detach a navigation message that has become a durable payment message,
   * or remove it after a successful text-to-photo replacement. */
  async retire(ctx: Context, messageId: number, phase?: PhaseLogger): Promise<void> {
    const current = await this.active(ctx);
    if (!current || current.messageId !== messageId) return;
    await this.clear(ctx, messageId);
    await this.cleanupDetached(ctx, messageId, phase);
  }

  /** Caller holds the conversation lock and verified this ID before detaching it. */
  async cleanupDetached(ctx: Context, messageId: number, phase?: PhaseLogger): Promise<void> {
    // A photo was sent separately: the detached source is still navigation.
    // Keep its provenance so failed deletions cannot reactivate old keyboards.
    await this.repository?.retireNavigationMessage?.(
      String(ctx.from!.id),
      String(ctx.chat!.id),
      threadId(ctx),
      messageId,
    );
    if (!this.repository?.isNavigationMessage) {
      const key = chatKey(ctx)!;
      const ids = this.tracked.get(key) ?? new Set<number>();
      ids.add(messageId);
      this.tracked.set(key, ids);
    }
    const startedAt = Date.now();
    try {
      await telegramCall(() => ctx.api.deleteMessage(Number(ctx.chat!.id), messageId));
      phase?.('navigation.delete', Date.now() - startedAt, 'succeeded');
    } catch {
      phase?.('navigation.delete', Date.now() - startedAt, 'failed');
      console.warn(
        JSON.stringify({
          service: 'bot',
          event: 'navigation.delete',
          outcome: 'ignored',
        }),
      );
    }
  }
}

export function messageIdOf(value: unknown): number | undefined {
  if (!value || typeof value !== 'object' || !('message_id' in value)) return undefined;
  const messageId = Number((value as { message_id?: unknown }).message_id);
  return Number.isSafeInteger(messageId) && messageId > 0 ? messageId : undefined;
}
