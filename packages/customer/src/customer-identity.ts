import type { CustomerPool, TelegramCustomerProfile } from './customer-types.js';

export class CustomerIdentity {
  constructor(private readonly pool: CustomerPool) {}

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

  async navigationSession(telegramUserId: string, chatId: string) {
    if (!/^[1-9][0-9]{0,15}$/.test(telegramUserId) || !/^[1-9][0-9]{0,15}$/.test(chatId))
      return null;
    const row = (
      await this.pool.query(
        `SELECT message_id,message_kind,version FROM telegram_navigation_sessions WHERE owner_telegram_id=$1 AND chat_id=$2`,
        [telegramUserId, chatId],
      )
    ).rows[0];
    if (!row) return null;
    const messageId = Number(row.message_id),
      version = Number(row.version);
    if (!Number.isSafeInteger(messageId) || messageId < 1 || !Number.isSafeInteger(version))
      return null;
    return { messageId, messageKind: String(row.message_kind) as 'TEXT' | 'REPLY_HOME', version };
  }

  async saveNavigationSession(
    telegramUserId: string,
    chatId: string,
    messageId: number,
    messageKind: 'TEXT' | 'REPLY_HOME',
  ): Promise<void> {
    if (
      !/^[1-9][0-9]{0,15}$/.test(telegramUserId) ||
      !/^[1-9][0-9]{0,15}$/.test(chatId) ||
      !Number.isSafeInteger(messageId) ||
      messageId < 1
    )
      return;
    await this.pool.query(
      `INSERT INTO telegram_navigation_sessions(chat_id,owner_telegram_id,message_id,message_kind)
       VALUES($1,$2,$3,$4) ON CONFLICT(chat_id) DO UPDATE SET owner_telegram_id=excluded.owner_telegram_id,
       message_id=excluded.message_id,message_kind=excluded.message_kind,version=telegram_navigation_sessions.version+1,updated_at=now()`,
      [chatId, telegramUserId, messageId, messageKind],
    );
  }

  async clearNavigationSession(
    telegramUserId: string,
    chatId: string,
    messageId?: number,
  ): Promise<void> {
    if (!/^[1-9][0-9]{0,15}$/.test(telegramUserId) || !/^[1-9][0-9]{0,15}$/.test(chatId)) return;
    await this.pool.query(
      `DELETE FROM telegram_navigation_sessions WHERE owner_telegram_id=$1 AND chat_id=$2 AND ($3::bigint IS NULL OR message_id=$3)`,
      [telegramUserId, chatId, messageId ?? null],
    );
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
