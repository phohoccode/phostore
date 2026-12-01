import { createHash } from 'node:crypto';
import {
  mapSessionRow,
  withCustomerAuthTx,
  type CustomerAuthPool,
  type CustomerAuthSessionRecord,
} from './customer-auth-types.js';

/** Manages customer auth session lifecycle, rotation locks, cleanup, and rate limiting. */
export class CustomerSessionRepo {
  constructor(private readonly pool: CustomerAuthPool) {}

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
    return row ? mapSessionRow(row) : null;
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
    return withCustomerAuthTx(this.pool, async (client) => {
      const row = (
        await client.query(
          'SELECT * FROM customer_auth_sessions WHERE session_hash=$1 FOR UPDATE',
          [sessionHash],
        )
      ).rows[0];
      if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) return null;
      const current = mapSessionRow(row);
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
      return updated ? mapSessionRow(updated) : null;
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
    return withCustomerAuthTx(this.pool, async (client) => {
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
}
