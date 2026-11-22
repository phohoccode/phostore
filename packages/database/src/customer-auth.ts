import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { createHash } from 'node:crypto';

export type CustomerIdentityProvider = 'SUPABASE' | 'GOOGLE' | 'TELEGRAM_OIDC' | 'TELEGRAM_BOT';
export type CustomerAuthStateProvider = 'TELEGRAM_OIDC' | 'GOOGLE' | 'RECOVERY' | 'SIGNUP';

export type CustomerIdentity = {
  id: string;
  customerId: string;
  provider: CustomerIdentityProvider;
  providerSubject: string;
  verifiedAt: string | null;
  email: string | null;
  hasPassword?: boolean;
  passwordSetAt?: string | null;
};

export type CustomerAuthContext = {
  identity: CustomerIdentity;
  linkedProviders: CustomerIdentityProvider[];
  hasPassword: boolean;
};

export type CustomerAuthSessionRecord = {
  sessionHash: string;
  customerId: string;
  authSubject: string;
  accessTokenCiphertext: string;
  refreshTokenCiphertext: string;
  csrfTokenHash: string;
  expiresAt: Date;
  accessExpiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  lastSeenAt: Date;
};

export type CustomerAuthStateRecord = {
  stateHash: string;
  provider: CustomerAuthStateProvider;
  codeVerifierCiphertext: string | null;
  nonceHash: string | null;
  customerId: string | null;
  sessionHash: string | null;
  nextPath: string;
  expiresAt: Date;
  consumedAt: Date | null;
};

export type CustomerBotLinkChallenge = {
  tokenHash: string;
  customerId: string;
  telegramUserId: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
};

type Row = QueryResultRow;

const identity = (row: Row): CustomerIdentity => ({
  id: String(row.id),
  customerId: String(row.customer_id),
  provider: String(row.provider) as CustomerIdentityProvider,
  providerSubject: String(row.provider_subject),
  verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
  email: row.email == null ? null : String(row.email),
  hasPassword: Boolean(row.has_password),
  passwordSetAt: row.password_set_at ? new Date(row.password_set_at).toISOString() : null,
});

const session = (row: Row): CustomerAuthSessionRecord => ({
  sessionHash: String(row.session_hash),
  customerId: String(row.customer_id),
  authSubject: String(row.auth_subject),
  accessTokenCiphertext: String(row.access_token_ciphertext),
  refreshTokenCiphertext: String(row.refresh_token_ciphertext),
  csrfTokenHash: String(row.csrf_token_hash),
  expiresAt: new Date(row.expires_at),
  accessExpiresAt: new Date(row.access_expires_at ?? row.created_at),
  revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
  createdAt: new Date(row.created_at),
  lastSeenAt: new Date(row.last_seen_at),
});

const state = (row: Row): CustomerAuthStateRecord => ({
  stateHash: String(row.state_hash),
  provider: String(row.provider) as CustomerAuthStateProvider,
  codeVerifierCiphertext:
    row.code_verifier_ciphertext == null ? null : String(row.code_verifier_ciphertext),
  nonceHash: row.nonce_hash == null ? null : String(row.nonce_hash),
  customerId: row.customer_id == null ? null : String(row.customer_id),
  sessionHash: row.session_hash == null ? null : String(row.session_hash),
  nextPath: String(row.next_path),
  expiresAt: new Date(row.expires_at),
  consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
});

const botChallenge = (row: Row): CustomerBotLinkChallenge => ({
  tokenHash: String(row.token_hash),
  customerId: String(row.customer_id),
  telegramUserId: row.telegram_user_id == null ? null : String(row.telegram_user_id),
  expiresAt: new Date(row.expires_at),
  consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
});

export class CustomerIdentityRepository {
  constructor(private readonly pool: Pick<Pool, 'query' | 'connect'>) {}

  private async tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async provisionSupabaseIdentity(input: {
    subject: string;
    email: string | null;
    verified: boolean;
    hasPassword?: boolean;
  }): Promise<CustomerIdentity> {
    if (!/^[0-9a-f-]{36}$/i.test(input.subject)) throw new Error('CUSTOMER_AUTH_SUBJECT_INVALID');
    const normalizedEmail = input.email?.trim().toLowerCase() || null;
    if (
      normalizedEmail &&
      (normalizedEmail.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
    )
      throw new Error('CUSTOMER_EMAIL_INVALID');
    return this.tx(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-auth:SUPABASE:${input.subject}`,
      ]);
      const existing = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email
           FROM customer_identities i JOIN customers c ON c.id=i.customer_id
           WHERE i.provider='SUPABASE' AND i.provider_subject=$1 FOR UPDATE OF i,c`,
          [input.subject],
        )
      ).rows[0];
      if (existing) {
        await client.query(
          `UPDATE customer_identities
           SET verified_at=CASE WHEN $2::boolean THEN COALESCE(verified_at,now()) ELSE verified_at END,
               has_password=CASE WHEN $3::boolean THEN true ELSE has_password END,
               password_set_at=CASE WHEN $3::boolean THEN COALESCE(password_set_at, now()) ELSE password_set_at END
           WHERE id=$1`,
          [existing.id, input.verified, Boolean(input.hasPassword)],
        );
        if (normalizedEmail && existing.email !== normalizedEmail)
          await client.query('UPDATE customers SET email=$2 WHERE id=$1', [
            existing.customer_id,
            normalizedEmail,
          ]);
        const refreshed = (
          await client.query(
            `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email
             FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.id=$1`,
            [existing.id],
          )
        ).rows[0]!;
        return identity(refreshed);
      }
      const customer = (
        await client.query('INSERT INTO customers(email) VALUES($1) RETURNING id', [
          normalizedEmail,
        ])
      ).rows[0]!;
      const created = (
        await client.query(
          `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at,has_password,password_set_at)
           VALUES($1,'SUPABASE',$2,CASE WHEN $3::boolean THEN now() ELSE NULL END,$4,CASE WHEN $4 THEN now() ELSE NULL END)
           RETURNING id,customer_id,provider,provider_subject,verified_at,has_password,password_set_at`,
          [customer.id, input.subject, input.verified, Boolean(input.hasPassword)],
        )
      ).rows[0]!;
      return identity({ ...created, email: normalizedEmail });
    });
  }

  async getSupabaseIdentity(subject: string): Promise<CustomerIdentity | null> {
    const row = (
      await this.pool.query(
        `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email
         FROM customer_identities i JOIN customers c ON c.id=i.customer_id
         WHERE i.provider='SUPABASE' AND i.provider_subject=$1`,
        [subject],
      )
    ).rows[0];
    return row ? identity(row) : null;
  }

  private async getCustomerAuthContext(
    predicate: string,
    value: string,
  ): Promise<CustomerAuthContext | null> {
    const row = (
      await this.pool.query(
        `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email,
                COALESCE(array_agg(DISTINCT linked.provider ORDER BY linked.provider)
                  FILTER (WHERE linked.provider IS NOT NULL), '{}') AS linked_providers,
                EXISTS (
                  SELECT 1 FROM customer_identities password_identity
                  WHERE password_identity.customer_id=i.customer_id
                    AND password_identity.provider='SUPABASE'
                    AND password_identity.has_password=true
                ) AS customer_has_password
         FROM customer_identities i
         JOIN customers c ON c.id=i.customer_id
         LEFT JOIN customer_identities linked ON linked.customer_id=i.customer_id
         WHERE i.provider='SUPABASE' AND ${predicate}
         GROUP BY i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email`,
        [value],
      )
    ).rows[0];
    if (!row) return null;
    return {
      identity: identity(row),
      linkedProviders: (row.linked_providers as CustomerIdentityProvider[]).map(
        String,
      ) as CustomerIdentityProvider[],
      hasPassword: Boolean(row.customer_has_password),
    };
  }

  async getCustomerAuthContextByCustomerId(
    customerId: string,
  ): Promise<CustomerAuthContext | null> {
    return this.getCustomerAuthContext('i.customer_id=$1::uuid', customerId);
  }

  async getCustomerAuthContextBySubject(subject: string): Promise<CustomerAuthContext | null> {
    return this.getCustomerAuthContext('i.provider_subject=$1', subject);
  }

  async getProvidersForCustomer(customerId: string): Promise<CustomerIdentityProvider[]> {
    const rows = (
      await this.pool.query(
        `SELECT provider FROM customer_identities WHERE customer_id=$1 ORDER BY provider`,
        [customerId],
      )
    ).rows as { provider: CustomerIdentityProvider }[];
    return rows.map((row) => row.provider);
  }

  async hasPasswordCredential(customerId: string): Promise<boolean> {
    const row = (
      await this.pool.query(
        `SELECT EXISTS (
          SELECT 1 FROM customer_identities
          WHERE customer_id = $1 AND provider = 'SUPABASE' AND has_password = true
        ) AS has_password`,
        [customerId],
      )
    ).rows[0];
    return Boolean(row?.has_password);
  }

  async setPasswordCredential(customerId: string, hasPassword: boolean): Promise<void> {
    await this.pool.query(
      `UPDATE customer_identities
       SET has_password = $2,
           password_set_at = CASE WHEN $2 THEN COALESCE(password_set_at, now()) ELSE NULL END,
           updated_at = now()
       WHERE customer_id = $1 AND provider = 'SUPABASE'`,
      [customerId, hasPassword],
    );
  }

  async provisionSupabaseIdentityWithProvider(input: {
    subject: string;
    email: string | null;
    verified: boolean;
    provider?: Exclude<CustomerIdentityProvider, 'SUPABASE'>;
    providerSubject?: string;
    hasPassword?: boolean;
  }): Promise<{ supabase: CustomerIdentity; provider: CustomerIdentity | null }> {
    if (!/^[0-9a-f-]{36}$/i.test(input.subject)) throw new Error('CUSTOMER_AUTH_SUBJECT_INVALID');
    const normalizedEmail = input.email?.trim().toLowerCase() || null;
    if (
      normalizedEmail &&
      (normalizedEmail.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
    )
      throw new Error('CUSTOMER_EMAIL_INVALID');
    if (input.provider && (!input.providerSubject || input.providerSubject.length > 320))
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return this.tx(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-auth:SUPABASE:${input.subject}`,
      ]);
      if (input.provider && input.providerSubject)
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
          `customer-auth:${input.provider}:${input.providerSubject}`,
        ]);
      const supabaseRow = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.provider='SUPABASE' AND i.provider_subject=$1 FOR UPDATE OF i,c`,
          [input.subject],
        )
      ).rows[0];
      const providerRow =
        input.provider && input.providerSubject
          ? (
              await client.query(
                `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.provider=$1 AND i.provider_subject=$2 FOR UPDATE OF i,c`,
                [input.provider, input.providerSubject],
              )
            ).rows[0]
          : undefined;
      // OIDC subjects are opaque, even when they contain only decimal digits.
      const providerCustomerId = providerRow?.customer_id;
      if (
        supabaseRow &&
        providerCustomerId &&
        String(supabaseRow.customer_id) !== String(providerCustomerId)
      )
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (
        (input.provider === 'GOOGLE' || input.provider === 'TELEGRAM_OIDC') &&
        providerRow &&
        !supabaseRow
      )
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      const customerId = String(
        supabaseRow?.customer_id ??
          providerRow?.customer_id ??
          (
            await client.query('INSERT INTO customers(email) VALUES($1) RETURNING id', [
              normalizedEmail,
            ])
          ).rows[0].id,
      );
      if (normalizedEmail && (!supabaseRow || supabaseRow.email !== normalizedEmail))
        await client.query('UPDATE customers SET email=$2 WHERE id=$1', [
          customerId,
          normalizedEmail,
        ]);
      if (supabaseRow && input.hasPassword === true && !supabaseRow.has_password) {
        await client.query(
          `UPDATE customer_identities
           SET has_password = true,
               password_set_at = COALESCE(password_set_at, now()),
               updated_at = now()
           WHERE id = $1`,
          [supabaseRow.id],
        );
        supabaseRow.has_password = true;
      }
      const supabase = supabaseRow
        ? identity(supabaseRow)
        : identity(
            (
              await client.query(
                `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at,has_password,password_set_at) VALUES($1,'SUPABASE',$2,CASE WHEN $3::boolean THEN now() ELSE NULL END,$4,CASE WHEN $4 THEN now() ELSE NULL END) RETURNING id,customer_id,provider,provider_subject,verified_at,has_password,password_set_at`,
                [customerId, input.subject, input.verified, Boolean(input.hasPassword)],
              )
            ).rows[0],
          );
      const provider = providerRow
        ? identity(providerRow)
        : input.provider && input.providerSubject
          ? identity(
              (
                await client.query(
                  `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,$2,$3,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
                  [customerId, input.provider, input.providerSubject],
                )
              ).rows[0],
            )
          : null;
      return {
        supabase: { ...supabase, email: normalizedEmail ?? supabase.email },
        provider: provider ? { ...provider, email: normalizedEmail ?? provider.email } : null,
      };
    });
  }

  async linkIdentity(input: {
    customerId: string;
    provider: Exclude<CustomerIdentityProvider, 'SUPABASE'>;
    providerSubject: string;
    verifiedAt?: Date;
  }): Promise<CustomerIdentity> {
    if (!/^[0-9a-f-]{36}$/i.test(input.customerId)) throw new Error('CUSTOMER_ID_INVALID');
    if (!input.providerSubject || input.providerSubject.length > 320)
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return this.tx(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-auth:${input.provider}:${input.providerSubject}`,
      ]);
      const customer = (
        await client.query('SELECT id FROM customers WHERE id=$1 FOR SHARE', [input.customerId])
      ).rows[0];
      if (!customer) throw new Error('CUSTOMER_NOT_FOUND');
      const existing = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,c.email
           FROM customer_identities i JOIN customers c ON c.id=i.customer_id
           WHERE i.provider=$1 AND i.provider_subject=$2 FOR UPDATE OF i`,
          [input.provider, input.providerSubject],
        )
      ).rows[0];
      if (existing && String(existing.customer_id) !== input.customerId)
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (existing) return identity(existing);
      const created = (
        await client.query(
          `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at)
           VALUES($1,$2,$3,$4) RETURNING id,customer_id,provider,provider_subject,verified_at`,
          [input.customerId, input.provider, input.providerSubject, input.verifiedAt ?? new Date()],
        )
      ).rows[0]!;
      return identity({ ...created, email: null });
    });
  }

  async linkVerifiedSupabaseAndProvider(input: {
    customerId: string;
    subject: string;
    email: string | null;
    provider: Exclude<CustomerIdentityProvider, 'SUPABASE' | 'TELEGRAM_BOT'>;
    providerSubject: string;
  }): Promise<{ supabase: CustomerIdentity; provider: CustomerIdentity }> {
    if (!/^[0-9a-f-]{36}$/i.test(input.customerId) || !/^[0-9a-f-]{36}$/i.test(input.subject))
      throw new Error('CUSTOMER_AUTH_SUBJECT_INVALID');
    if (!input.providerSubject || input.providerSubject.length > 320)
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    const normalizedEmail = input.email?.trim().toLowerCase() || null;
    return this.tx(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-link:${input.customerId}`,
      ]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-auth:SUPABASE:${input.subject}`,
      ]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-auth:${input.provider}:${input.providerSubject}`,
      ]);
      const owner = (
        await client.query('SELECT id,email FROM customers WHERE id=$1 FOR UPDATE', [
          input.customerId,
        ])
      ).rows[0];
      if (!owner) throw new Error('CUSTOMER_NOT_FOUND');
      const existing = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,c.email FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE (i.provider='SUPABASE' AND i.provider_subject=$1) OR (i.provider=$2 AND i.provider_subject=$3) FOR UPDATE OF i,c`,
          [input.subject, input.provider, input.providerSubject],
        )
      ).rows;
      if (existing.some((row) => String(row.customer_id) !== input.customerId))
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (normalizedEmail && owner.email !== normalizedEmail)
        await client.query('UPDATE customers SET email=$2 WHERE id=$1', [
          input.customerId,
          normalizedEmail,
        ]);
      const supabaseRow =
        existing.find((row) => row.provider === 'SUPABASE') ??
        (
          await client.query(
            `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'SUPABASE',$2,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
            [input.customerId, input.subject],
          )
        ).rows[0];
      const providerRow =
        existing.find((row) => row.provider === input.provider) ??
        (
          await client.query(
            `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,$2,$3,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
            [input.customerId, input.provider, input.providerSubject],
          )
        ).rows[0];
      return {
        supabase: { ...identity(supabaseRow), email: normalizedEmail ?? owner.email },
        provider: { ...identity(providerRow), email: normalizedEmail ?? owner.email },
      };
    });
  }

  async linkBotIdentity(input: {
    customerId: string;
    telegramUserId: string;
  }): Promise<CustomerIdentity> {
    if (!/^[0-9a-f-]{36}$/i.test(input.customerId) || !/^\d{1,30}$/.test(input.telegramUserId))
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return this.tx(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-link:TELEGRAM_BOT:${input.telegramUserId}`,
      ]);
      const owner = (
        await client.query('SELECT id,email FROM customers WHERE id=$1 FOR UPDATE', [
          input.customerId,
        ])
      ).rows[0];
      if (!owner) throw new Error('CUSTOMER_NOT_FOUND');
      const botOwner = (
        await client.query('SELECT id FROM customers WHERE telegram_user_id=$1 FOR UPDATE', [
          input.telegramUserId,
        ])
      ).rows[0];
      if (botOwner && String(botOwner.id) !== input.customerId)
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (!botOwner)
        await client.query('UPDATE customers SET telegram_user_id=$2 WHERE id=$1', [
          input.customerId,
          input.telegramUserId,
        ]);
      const existing = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,c.email FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.provider='TELEGRAM_BOT' AND i.provider_subject=$1`,
          [input.telegramUserId],
        )
      ).rows[0];
      if (existing && String(existing.customer_id) !== input.customerId)
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (existing) return identity(existing);
      const created = (
        await client.query(
          `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'TELEGRAM_BOT',$2,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
          [input.customerId, input.telegramUserId],
        )
      ).rows[0]!;
      return identity({ ...created, email: owner.email });
    });
  }

  async createSession(record: {
    sessionHash: string;
    customerId: string;
    authSubject: string;
    accessTokenCiphertext: string;
    refreshTokenCiphertext: string;
    csrfTokenHash: string;
    expiresAt: Date;
    accessExpiresAt?: Date;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO customer_auth_sessions(session_hash,customer_id,auth_subject,access_token_ciphertext,refresh_token_ciphertext,csrf_token_hash,expires_at,access_expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        record.sessionHash,
        record.customerId,
        record.authSubject,
        record.accessTokenCiphertext,
        record.refreshTokenCiphertext,
        record.csrfTokenHash,
        record.expiresAt,
        record.accessExpiresAt ?? new Date(0),
      ],
    );
  }

  async getSession(sessionHash: string): Promise<CustomerAuthSessionRecord | null> {
    const row = (
      await this.pool.query('SELECT * FROM customer_auth_sessions WHERE session_hash=$1', [
        sessionHash,
      ])
    ).rows[0];
    return row ? session(row) : null;
  }

  /** Serialize token rotation across processes. Always reread after acquiring
   * the row lock, and never extend/revive a revoked or absolutely expired session. */
  async refreshSession(
    sessionHash: string,
    refresh: (current: CustomerAuthSessionRecord) => Promise<{
      accessTokenCiphertext: string;
      refreshTokenCiphertext: string;
      accessExpiresAt: Date;
    } | null>,
  ): Promise<CustomerAuthSessionRecord | null> {
    return this.tx(async (client) => {
      const row = (
        await client.query(
          'SELECT * FROM customer_auth_sessions WHERE session_hash=$1 FOR UPDATE',
          [sessionHash],
        )
      ).rows[0];
      if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) return null;
      const current = session(row);
      if (current.accessExpiresAt.getTime() > Date.now() + 60_000) return current;
      const next = await refresh(current);
      if (!next) {
        await client.query(
          'UPDATE customer_auth_sessions SET revoked_at=clock_timestamp() WHERE session_hash=$1',
          [sessionHash],
        );
        return null;
      }
      const updated = (
        await client.query(
          `UPDATE customer_auth_sessions SET access_token_ciphertext=$2,refresh_token_ciphertext=$3,
         access_expires_at=$4,last_seen_at=clock_timestamp()
         WHERE session_hash=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp() RETURNING *`,
          [
            sessionHash,
            next.accessTokenCiphertext,
            next.refreshTokenCiphertext,
            next.accessExpiresAt,
          ],
        )
      ).rows[0];
      return updated ? session(updated) : null;
    });
  }

  /** Bounded maintenance; retain expired auth material for seven days only. */
  async cleanupExpiredAuthData(): Promise<void> {
    for (const [table, cutoff] of [
      ['customer_auth_sessions', "expires_at < now()-interval '7 days'"],
      ['customer_auth_states', "expires_at < now()-interval '7 days'"],
      ['customer_identity_link_challenges', "expires_at < now()-interval '7 days'"],
      ['customer_access_rates', "window_start < now()-interval '1 day'"],
    ]) {
      await this.pool.query(`DELETE FROM ${table} WHERE ctid IN
        (SELECT ctid FROM ${table} WHERE ${cutoff} LIMIT 1000 FOR UPDATE SKIP LOCKED)`);
    }
  }

  /** Revoke other devices and replace the current cookie without extending absolute TTL.
   * Lock rows in a stable order so concurrent password changes cannot keep two sessions. */
  async rotateSessionAfterPasswordChange(
    customerId: string,
    currentHash: string,
    nextHash: string,
  ): Promise<Date> {
    return this.tx(async (client) => {
      const rows = (
        await client.query(
          'SELECT session_hash,expires_at,revoked_at FROM customer_auth_sessions WHERE customer_id=$1 ORDER BY session_hash FOR UPDATE',
          [customerId],
        )
      ).rows;
      const current = rows.find((row) => row.session_hash === currentHash);
      // Even if this request lost a concurrent logout/password change, retire all old sessions.
      await client.query(
        'UPDATE customer_auth_sessions SET revoked_at=clock_timestamp() WHERE customer_id=$1 AND session_hash<>$2 AND revoked_at IS NULL',
        [customerId, currentHash],
      );
      if (!current || current.revoked_at || new Date(current.expires_at).getTime() <= Date.now()) {
        return null;
      }
      await client.query(
        'UPDATE customer_auth_sessions SET session_hash=$2 WHERE session_hash=$1',
        [currentHash, nextHash],
      );
      return new Date(current.expires_at);
    }).then((expiresAt) => {
      if (!expiresAt) throw new Error('SESSION_EXPIRED');
      return expiresAt;
    });
  }

  async revokeSession(sessionHash: string): Promise<void> {
    await this.pool.query(
      'UPDATE customer_auth_sessions SET revoked_at=now() WHERE session_hash=$1',
      [sessionHash],
    );
  }

  async consumeRateLimit(bucket: string, max: number): Promise<void> {
    if (!bucket || !Number.isInteger(max) || max < 1) throw new Error('AUTH_RATE_LIMIT_INVALID');
    const row = (
      await this.pool.query(
        `INSERT INTO customer_access_rates(bucket,hits) VALUES($1,1)
       ON CONFLICT(bucket) DO UPDATE SET
         hits=CASE WHEN customer_access_rates.window_start < now()-interval '1 minute' THEN 1 ELSE customer_access_rates.hits+1 END,
         window_start=CASE WHEN customer_access_rates.window_start < now()-interval '1 minute' THEN now() ELSE customer_access_rates.window_start END
       RETURNING hits`,
        [createHash('sha256').update(bucket).digest('hex')],
      )
    ).rows[0];
    if (Number(row?.hits) > max) throw new Error('AUTH_RATE_LIMITED');
  }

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
    return this.tx(async (client) => {
      const row = (
        await client.query(
          `UPDATE customer_auth_states SET consumed_at=clock_timestamp() WHERE state_hash=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp()
           RETURNING *`,
          [stateHash],
        )
      ).rows[0];
      return row ? state(row) : null;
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
    return this.tx(async (client) => {
      const row = (
        await client.query(
          `UPDATE customer_identity_link_challenges SET telegram_user_id=$2,consumed_at=now() WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>now() AND (telegram_user_id IS NULL OR telegram_user_id=$2) RETURNING *`,
          [tokenHash, telegramUserId],
        )
      ).rows[0];
      return row ? botChallenge(row) : null;
    });
  }

  async confirmBotLink(tokenHash: string, telegramUserId: string): Promise<CustomerIdentity> {
    if (!/^[a-f0-9]{64}$/.test(tokenHash) || !/^\d{1,30}$/.test(telegramUserId))
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return this.tx(async (client) => {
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
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-link:${pending.customer_id}`,
      ]);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `customer-link:TELEGRAM_BOT:${telegramUserId}`,
      ]);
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
      if (!botOwner)
        await client.query('UPDATE customers SET telegram_user_id=$2 WHERE id=$1', [
          customerId,
          telegramUserId,
        ]);
      const existing = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,c.email FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.provider='TELEGRAM_BOT' AND i.provider_subject=$1`,
          [telegramUserId],
        )
      ).rows[0];
      if (existing && String(existing.customer_id) !== customerId)
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (existing) return identity(existing);
      const created = (
        await client.query(
          `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'TELEGRAM_BOT',$2,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
          [customerId, telegramUserId],
        )
      ).rows[0]!;
      return identity({ ...created, email: owner.email });
    });
  }
}
