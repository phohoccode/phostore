import type { Pool, PoolClient, QueryResultRow } from 'pg';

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

export type CustomerAuthPool = Pick<Pool, 'query' | 'connect'>;
type Row = QueryResultRow;

export const IDENTITY_SELECT_FIELDS =
  'i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email';

export const mapIdentityRow = (row: Row): CustomerIdentity => ({
  id: String(row.id),
  customerId: String(row.customer_id),
  provider: String(row.provider) as CustomerIdentityProvider,
  providerSubject: String(row.provider_subject),
  verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
  email: row.email == null ? null : String(row.email),
  hasPassword: Boolean(row.has_password),
  passwordSetAt: row.password_set_at ? new Date(row.password_set_at).toISOString() : null,
});

export const mapSessionRow = (row: Row): CustomerAuthSessionRecord => ({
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

export const mapAuthStateRow = (row: Row): CustomerAuthStateRecord => ({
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

export const mapBotChallengeRow = (row: Row): CustomerBotLinkChallenge => ({
  tokenHash: String(row.token_hash),
  customerId: String(row.customer_id),
  telegramUserId: row.telegram_user_id == null ? null : String(row.telegram_user_id),
  expiresAt: new Date(row.expires_at),
  consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
});

/** Executes a database callback inside a BEGIN/COMMIT/ROLLBACK transaction boundary. */
export async function withCustomerAuthTx<T>(
  pool: CustomerAuthPool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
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

export function assertCustomerAuthUuid(value: string, code: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(value)) throw new Error(code);
}

export function normalizeCustomerEmail(email: string | null): string | null {
  const normalized = email?.trim().toLowerCase() || null;
  if (
    normalized &&
    (normalized.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized))
  )
    throw new Error('CUSTOMER_EMAIL_INVALID');
  return normalized;
}

export async function acquireAuthLock(client: PoolClient, key: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
}
