import type { CustomerPool, TelegramCustomerProfile } from './customer-types.js';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

export class CustomerIdentity {
  private static readonly lockSlots = new WeakMap<object, { used: number }>();
  constructor(private readonly pool: CustomerPool) {}

  async claimNavigationUpdate(
    owner: string,
    chat: string,
    thread: number,
    update: number,
  ): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO telegram_navigation_updates(chat_id,owner_telegram_id,message_thread_id,update_id)
       VALUES($1,$2,$3,$4) ON CONFLICT(chat_id,owner_telegram_id,message_thread_id)
       DO UPDATE SET update_id=excluded.update_id,updated_at=now()
       WHERE telegram_navigation_updates.update_id < excluded.update_id
          OR telegram_navigation_updates.updated_at < now()-interval '6 days'
       RETURNING update_id`,
      [chat, owner, thread, update],
    );
    // Telegram can pick a random update ID after a week without updates.
    return Boolean(result.rowCount);
  }

  async ensureCustomer(telegramUserId: string, profile?: TelegramCustomerProfile): Promise<void> {
    if (!/^[0-9]{1,30}$/.test(telegramUserId)) throw new Error('invalid_telegram_user_id');
    if (profile) {
      const name = (value: string | null | undefined) =>
        typeof value === 'string'
          ? Array.from(value.replace(/\p{Cc}/gu, ' ').trim())
              .slice(0, 128)
              .join('') || null
          : null;
      const username = profile.username?.trim() || null;
      await this.pool.query(
        `INSERT INTO customers(telegram_user_id,telegram_username,telegram_first_name,telegram_last_name,telegram_profile_updated_at)
         VALUES($1,$2,$3,$4,clock_timestamp())
         ON CONFLICT(telegram_user_id) WHERE telegram_user_id IS NOT NULL DO UPDATE SET
           telegram_username=excluded.telegram_username,telegram_first_name=excluded.telegram_first_name,
           telegram_last_name=excluded.telegram_last_name,telegram_profile_updated_at=excluded.telegram_profile_updated_at
         WHERE customers.telegram_profile_updated_at IS NULL OR
           ROW(customers.telegram_username,customers.telegram_first_name,customers.telegram_last_name)
           IS DISTINCT FROM ROW(excluded.telegram_username,excluded.telegram_first_name,excluded.telegram_last_name)`,
        [
          telegramUserId,
          username && /^[A-Za-z0-9_]{1,32}$/.test(username) ? username : null,
          name(profile.first_name),
          name(profile.last_name),
        ],
      );
      return;
    }
    await this.pool.query(
      'INSERT INTO customers(telegram_user_id) VALUES($1) ON CONFLICT DO NOTHING',
      [telegramUserId],
    );
  }

  async navigationSession(telegramUserId: string, chatId: string, threadId = 0) {
    if (!/^[1-9][0-9]{0,15}$/.test(telegramUserId) || !/^[1-9][0-9]{0,15}$/.test(chatId))
      return null;
    const row = (
      await this.pool.query(
        `SELECT message_id,message_kind,version,screen_kind,active,keyboard_installed FROM telegram_navigation_sessions WHERE owner_telegram_id=$1 AND chat_id=$2 AND message_thread_id=$3`,
        [telegramUserId, chatId, threadId],
      )
    ).rows[0];
    if (!row) return null;
    const messageId = Number(row.message_id),
      version = Number(row.version);
    if (!Number.isSafeInteger(messageId) || messageId < 1 || !Number.isSafeInteger(version))
      return null;
    return {
      messageId,
      messageKind: String(row.message_kind) as 'TEXT' | 'REPLY_HOME',
      version,
      screenKind: String(row.screen_kind),
      active: Boolean(row.active),
      keyboardInstalled: Boolean(row.keyboard_installed),
    };
  }

  async saveNavigationSession(
    telegramUserId: string,
    chatId: string,
    messageId: number,
    messageKind: 'TEXT' | 'REPLY_HOME',
    metadata = { screenKind: 'LEGACY', threadId: 0, keyboardInstalled: false },
  ): Promise<void> {
    if (
      !/^[1-9][0-9]{0,15}$/.test(telegramUserId) ||
      !/^[1-9][0-9]{0,15}$/.test(chatId) ||
      !Number.isSafeInteger(messageId) ||
      messageId < 1
    )
      return;
    await this.pool.query(
      `WITH tracked AS (
         INSERT INTO telegram_navigation_messages(chat_id,owner_telegram_id,message_thread_id,message_id)
         VALUES($1,$2,$5,$3) ON CONFLICT DO NOTHING
       ) INSERT INTO telegram_navigation_sessions(chat_id,owner_telegram_id,message_id,message_kind,message_thread_id,screen_kind,active,keyboard_installed)
       VALUES($1,$2,$3,$4,$5,$6,true,$7) ON CONFLICT(chat_id,owner_telegram_id,message_thread_id) DO UPDATE SET
       message_id=excluded.message_id,message_kind=excluded.message_kind,screen_kind=excluded.screen_kind,active=true,
       keyboard_installed=telegram_navigation_sessions.keyboard_installed OR excluded.keyboard_installed,
       version=telegram_navigation_sessions.version+1,updated_at=now()`,
      [
        chatId,
        telegramUserId,
        messageId,
        messageKind,
        metadata.threadId,
        metadata.screenKind,
        metadata.keyboardInstalled,
      ],
    );
  }

  async isNavigationMessage(
    owner: string,
    chat: string,
    thread: number,
    message: number,
  ): Promise<boolean> {
    return Boolean(
      (
        await this.pool.query(
          `SELECT 1 FROM telegram_navigation_messages WHERE owner_telegram_id=$1 AND chat_id=$2 AND message_thread_id=$3 AND message_id=$4`,
          [owner, chat, thread, message],
        )
      ).rowCount,
    );
  }

  async retireNavigationMessage(
    owner: string,
    chat: string,
    thread: number,
    message: number,
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO telegram_navigation_messages(chat_id,owner_telegram_id,message_thread_id,message_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [chat, owner, thread, message],
    );
  }

  async clearNavigationSession(
    telegramUserId: string,
    chatId: string,
    messageId?: number,
    threadId = 0,
    promoted = false,
  ): Promise<void> {
    if (!/^[1-9][0-9]{0,15}$/.test(telegramUserId) || !/^[1-9][0-9]{0,15}$/.test(chatId)) return;
    await this.pool.query(
      `WITH protected AS (
         DELETE FROM telegram_navigation_messages WHERE owner_telegram_id=$1 AND chat_id=$2
           AND message_id=$3 AND message_thread_id=$4 AND $5::boolean
       ) UPDATE telegram_navigation_sessions SET active=false,updated_at=now()
         WHERE owner_telegram_id=$1 AND chat_id=$2 AND ($3::bigint IS NULL OR message_id=$3) AND message_thread_id=$4`,
      [telegramUserId, chatId, messageId ?? null, threadId, promoted],
    );
  }

  /** Dedicated connection: the advisory lock spans Telegram I/O without an open transaction. */
  async withNavigationLock<T>(
    owner: string,
    chat: string,
    thread: number,
    task: () => Promise<T>,
  ): Promise<T> {
    if (!('connect' in this.pool)) throw new Error('NAVIGATION_LOCK_CONNECTION_REQUIRED');
    // Reserve capacity for repository/business queries while locks hold clients.
    const max = this.pool.options.max ?? 10;
    if (max < 3) throw new Error('NAVIGATION_LOCK_POOL_TOO_SMALL');
    const slots = CustomerIdentity.lockSlots.get(this.pool) ?? { used: 0 };
    CustomerIdentity.lockSlots.set(this.pool, slots);
    for (let attempt = 0; slots.used >= Math.floor(max / 3); attempt++) {
      if (attempt >= 100) throw new Error('NAVIGATION_LOCK_BUSY');
      await delay(100);
    }
    slots.used++;
    let client;
    try {
      client = await this.pool.connect();
    } catch (error) {
      slots.used--;
      throw error;
    }
    const key = createHash('sha256')
      .update(`telegram-navigation:${owner}:${chat}:${thread}`)
      .digest()
      .readBigInt64BE()
      .toString();
    let acquired = false;
    let failed = false;
    const onError = () => {
      failed = true;
    };
    client.on('error', onError);
    try {
      for (let attempt = 0; attempt < 100; attempt++) {
        acquired = Boolean(
          (await client.query('SELECT pg_try_advisory_lock($1::bigint) AS acquired', [key])).rows[0]
            ?.acquired,
        );
        if (acquired) {
          const result = await task();
          if (failed) throw new Error('NAVIGATION_LOCK_CONNECTION_LOST');
          return result;
        }
        await delay(100);
      }
      throw new Error('NAVIGATION_LOCK_BUSY');
    } finally {
      if (acquired) {
        try {
          await client.query('SELECT pg_advisory_unlock($1::bigint)', [key]);
        } catch {
          failed = true;
        }
      }
      client.release(failed);
      client.off('error', onError);
      slots.used--;
    }
  }

  async claimUpdate(updateId: number, payloadHash: string): Promise<boolean> {
    if (!Number.isSafeInteger(updateId) || updateId < 0 || !/^[a-f0-9]{64}$/.test(payloadHash))
      throw new Error('invalid_update');
    const result = await this.pool.query(
      'INSERT INTO telegram_updates(update_id,payload_hash) VALUES($1,$2) ON CONFLICT(update_id) DO NOTHING RETURNING update_id',
      [updateId, payloadHash],
    );
    return result.rowCount === 1;
  }
}
