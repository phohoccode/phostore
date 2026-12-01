import {
  acquireAuthLock,
  mapAuthStateRow,
  mapBotChallengeRow,
  withCustomerAuthTx,
  type CustomerAuthPool,
  type CustomerAuthStateProvider,
  type CustomerAuthStateRecord,
  type CustomerBotLinkChallenge,
  type CustomerIdentity,
} from './customer-auth-types.js';
import { ensureTelegramBotIdentityInTx } from './customer-identity-repo.js';

/** Manages one-time OAuth/PKCE auth states and Telegram Bot identity link challenges. */
export class CustomerChallengeRepo {
  constructor(private readonly pool: CustomerAuthPool) {}

  async createAuthState(record: {
    stateHash: string;
    provider: CustomerAuthStateProvider;
    codeVerifierCiphertext: string | null;
    nonceHash: string | null;
    customerId?: string | null;
    sessionHash?: string | null;
    nextPath: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO customer_auth_states(state_hash,provider,code_verifier_ciphertext,nonce_hash,customer_id,next_path,expires_at,session_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        record.stateHash,
        record.provider,
        record.codeVerifierCiphertext,
        record.nonceHash,
        record.customerId ?? null,
        record.nextPath,
        record.expiresAt,
        record.sessionHash ?? null,
      ],
    );
  }

  async consumeAuthState(stateHash: string): Promise<CustomerAuthStateRecord | null> {
    return withCustomerAuthTx(this.pool, async (client) => {
      const row = (
        await client.query(
          `UPDATE customer_auth_states SET consumed_at=clock_timestamp() WHERE state_hash=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp()
           RETURNING *`,
          [stateHash],
        )
      ).rows[0];
      return row ? mapAuthStateRow(row) : null;
    });
  }

  async createBotLinkChallenge(record: {
    tokenHash: string;
    customerId: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO customer_identity_link_challenges(token_hash,customer_id,expires_at) VALUES($1,$2,$3)`,
      [record.tokenHash, record.customerId, record.expiresAt],
    );
  }

  async consumeBotLinkChallenge(
    tokenHash: string,
    telegramUserId: string,
  ): Promise<CustomerBotLinkChallenge | null> {
    return withCustomerAuthTx(this.pool, async (client) => {
      const row = (
        await client.query(
          `UPDATE customer_identity_link_challenges SET telegram_user_id=$2,consumed_at=now() WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>now() AND (telegram_user_id IS NULL OR telegram_user_id=$2) RETURNING *`,
          [tokenHash, telegramUserId],
        )
      ).rows[0];
      return row ? mapBotChallengeRow(row) : null;
    });
  }

  async confirmBotLink(tokenHash: string, telegramUserId: string): Promise<CustomerIdentity> {
    if (!/^[a-f0-9]{64}$/.test(tokenHash) || !/^\d{1,30}$/.test(telegramUserId))
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return withCustomerAuthTx(this.pool, async (client) => {
      const pending = (
        await client.query(
          `SELECT customer_id FROM customer_identity_link_challenges
           WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp()`,
          [tokenHash],
        )
      ).rows[0];
      if (!pending) throw new Error('LINK_CHALLENGE_INVALID');
      // Serialize different challenges for the same web account before claiming
      // a token. Also shares the lock used by authenticated provider linking.
      await acquireAuthLock(client, `customer-link:${pending.customer_id}`);
      await acquireAuthLock(client, `customer-link:TELEGRAM_BOT:${telegramUserId}`);
      const challenge = (
        await client.query(
          `UPDATE customer_identity_link_challenges SET telegram_user_id=$2,consumed_at=now() WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp() AND (telegram_user_id IS NULL OR telegram_user_id=$2) RETURNING customer_id`,
          [tokenHash, telegramUserId],
        )
      ).rows[0];
      if (!challenge) throw new Error('LINK_CHALLENGE_INVALID');
      let customerId = String(challenge.customer_id);
      const owners = (
        await client.query(
          'SELECT id,email,telegram_user_id FROM customers WHERE id=$1 OR telegram_user_id=$2 ORDER BY id FOR UPDATE',
          [customerId, telegramUserId],
        )
      ).rows;
      let owner = owners.find((row) => String(row.id) === customerId);
      if (!owner) throw new Error('CUSTOMER_NOT_FOUND');
      const botOwner = owners.find((row) => row.telegram_user_id === telegramUserId);
      if (owner.telegram_user_id && owner.telegram_user_id !== telegramUserId)
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (botOwner && String(botOwner.id) !== customerId) {
        // The challenge proves control of both the signed-in web account and
        // ctx.from.id. Keep the historical Bot customer and its orders intact.
        // Only an empty web profile may join a Bot-only customer; two business
        // histories or an already claimed web account require manual review.
        const guard = (
          await client.query(
            `SELECT
               EXISTS(SELECT 1 FROM orders WHERE customer_id=$1) OR
               EXISTS(SELECT 1 FROM customer_links WHERE customer_id=$1) OR
               EXISTS(SELECT 1 FROM customer_order_links WHERE customer_id=$1) OR
               EXISTS(SELECT 1 FROM customer_web_sessions WHERE customer_id=$1) AS has_history,
               (SELECT count(*) FROM customer_identities WHERE customer_id=$1 AND provider='SUPABASE')::int AS web_accounts,
               EXISTS(SELECT 1 FROM customer_identities WHERE customer_id=$1 AND provider='TELEGRAM_BOT') AS web_has_bot,
               EXISTS(SELECT 1 FROM customer_identities WHERE customer_id=$2 AND provider<>'TELEGRAM_BOT') AS bot_has_web`,
            [customerId, botOwner.id],
          )
        ).rows[0]!;
        if (
          guard.has_history ||
          guard.web_accounts !== 1 ||
          guard.web_has_bot ||
          guard.bot_has_web ||
          botOwner.email
        )
          throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
        const sourceId = customerId;
        customerId = String(botOwner.id);
        await client.query('UPDATE customer_identities SET customer_id=$2 WHERE customer_id=$1', [
          sourceId,
          customerId,
        ]);
        await client.query(
          'UPDATE customer_auth_sessions SET customer_id=$2 WHERE customer_id=$1',
          [sourceId, customerId],
        );
        // Outstanding OAuth/link transactions still name the old empty profile.
        // Invalidate them instead of allowing a delayed callback to split it again.
        await client.query(
          'UPDATE customer_auth_states SET consumed_at=now() WHERE customer_id=$1 AND consumed_at IS NULL',
          [sourceId],
        );
        await client.query(
          'UPDATE customer_identity_link_challenges SET expires_at=LEAST(expires_at,now()) WHERE customer_id=$1 AND consumed_at IS NULL',
          [sourceId],
        );
        await client.query('UPDATE customers SET email=$2 WHERE id=$1', [customerId, owner.email]);
        owner = { ...botOwner, email: owner.email };
      }
      return ensureTelegramBotIdentityInTx(
        client,
        customerId,
        telegramUserId,
        owner.email,
        Boolean(botOwner),
      );
    });
  }
}
