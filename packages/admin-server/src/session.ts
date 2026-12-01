import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { Pool } from 'pg';

export type AdminSessionRole = 'OWNER' | 'ADMIN';
export type AdminSessionRecord = {
  idHash: string;
  subject: string;
  role: AdminSessionRole;
  accessTokenCiphertext: string;
  refreshTokenCiphertext: string;
  csrfTokenHash: string;
  expiresAt: number;
  createdAt: number;
  lastSeenAt: number;
  revokedAt: number | null;
};
export type AdminSessionStore = {
  insert(record: AdminSessionRecord): Promise<void>;
  get(idHash: string): Promise<AdminSessionRecord | null>;
  revoke(idHash: string, revokedAt: number): Promise<void>;
};
export type AdminServerSession = {
  sessionId: string;
  subject: string;
  role: AdminSessionRole;
  accessToken: string;
  expiresAt: number;
};
export type AdminServerCredentials = AdminServerSession & { refreshToken: string };
export type EstablishAdminSessionInput = {
  subject: string;
  role: AdminSessionRole;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};
export type AdminSessionManagerOptions = {
  store: AdminSessionStore;
  encryptionKey: Buffer | string;
  ttlSeconds?: number;
  cookieName?: string;
  secureCookie?: boolean;
  now?: () => number;
};

export class AdminSessionSecurityError extends Error {
  constructor(
    readonly code:
      | 'SESSION_REQUIRED'
      | 'SESSION_REVOKED'
      | 'SESSION_EXPIRED'
      | 'CSRF_INVALID'
      | 'ORIGIN_INVALID',
  ) {
    super(code);
  }
}

function keyBytes(input: Buffer | string): Buffer {
  if (Buffer.isBuffer(input)) {
    if (input.length !== 32) throw new Error('ADMIN_SESSION_KEY_INVALID');
    return Buffer.from(input);
  }
  const decoded = /^[0-9a-f]{64}$/i.test(input)
    ? Buffer.from(input, 'hex')
    : Buffer.from(input, 'base64');
  if (decoded.length !== 32) throw new Error('ADMIN_SESSION_KEY_INVALID');
  return decoded;
}
function b64(input: Buffer): string {
  return input.toString('base64url');
}
function unb64(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}
function digest(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('base64url');
}
function seal(value: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `v1.${b64(iv)}.${b64(cipher.getAuthTag())}.${b64(ciphertext)}`;
}
function open(value: string, key: Buffer): string {
  const [version, ivText, tagText, ciphertextText] = value.split('.');
  if (version !== 'v1' || !ivText || !tagText || !ciphertextText)
    throw new Error('ADMIN_SESSION_CIPHERTEXT_INVALID');
  const iv = unb64(ivText);
  const tag = unb64(tagText);
  if (iv.length !== 12 || tag.length !== 16) throw new Error('ADMIN_SESSION_CIPHERTEXT_INVALID');
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(unb64(ciphertextText)), decipher.final()]).toString('utf8');
}
function cookieValue(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=') || null;
  }
  return null;
}
function cookieHeader(name: string, value: string, secure: boolean, maxAge: number): string {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
function equalDigest(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class AdminSessionManager {
  private readonly key: Buffer;
  private readonly ttlSeconds: number;
  private readonly cookieName: string;
  private readonly secureCookie: boolean;
  private readonly now: () => number;
  constructor(private readonly options: AdminSessionManagerOptions) {
    this.key = keyBytes(options.encryptionKey);
    this.ttlSeconds = options.ttlSeconds ?? 3600;
    if (!Number.isInteger(this.ttlSeconds) || this.ttlSeconds < 60 || this.ttlSeconds > 86400)
      throw new Error('ADMIN_SESSION_TTL_INVALID');
    this.cookieName = options.cookieName ?? 'sumistore_admin_sid';
    if (!/^[A-Za-z0-9_]{1,64}$/.test(this.cookieName))
      throw new Error('ADMIN_SESSION_COOKIE_INVALID');
    this.secureCookie = options.secureCookie ?? true;
    this.now = options.now ?? (() => Date.now());
  }

  async establish(
    input: EstablishAdminSessionInput,
  ): Promise<{ cookie: string; csrfToken: string; sessionId: string; expiresAt: number }> {
    if (!/^[0-9a-f-]{36}$/i.test(input.subject) || !['OWNER', 'ADMIN'].includes(input.role))
      throw new Error('ADMIN_SESSION_IDENTITY_INVALID');
    if (!input.accessToken || !input.refreshToken || !Number.isFinite(input.expiresAt))
      throw new Error('ADMIN_SESSION_CREDENTIALS_INVALID');
    const now = this.now();
    const sessionId = b64(randomBytes(32));
    const csrfToken = b64(randomBytes(32));
    const expiresAt = Math.min(input.expiresAt, now + this.ttlSeconds * 1000);
    const record: AdminSessionRecord = {
      idHash: digest(sessionId),
      subject: input.subject,
      role: input.role,
      accessTokenCiphertext: seal(input.accessToken, this.key),
      refreshTokenCiphertext: seal(input.refreshToken, this.key),
      csrfTokenHash: digest(csrfToken),
      expiresAt,
      createdAt: now,
      lastSeenAt: now,
      revokedAt: null,
    };
    await this.options.store.insert(record);
    return {
      cookie: cookieHeader(
        this.cookieName,
        sessionId,
        this.secureCookie,
        Math.max(1, Math.floor((expiresAt - now) / 1000)),
      ),
      csrfToken,
      sessionId,
      expiresAt,
    };
  }

  async login(
    input: EstablishAdminSessionInput,
  ): Promise<{ cookie: string; csrfToken: string; sessionId: string; expiresAt: number }> {
    return this.establish(input);
  }

  async callback(
    input: EstablishAdminSessionInput,
  ): Promise<{ cookie: string; csrfToken: string; sessionId: string; expiresAt: number }> {
    return this.establish(input);
  }

  async getServerSession(
    cookieHeaderValue: string | null | undefined,
  ): Promise<AdminServerSession | null> {
    const sessionId = cookieValue(cookieHeaderValue, this.cookieName);
    if (!sessionId || !/^[A-Za-z0-9_-]{40,64}$/.test(sessionId)) return null;
    const record = await this.options.store.get(digest(sessionId));
    const now = this.now();
    if (!record || record.revokedAt !== null || record.expiresAt <= now) return null;
    try {
      return {
        sessionId,
        subject: record.subject,
        role: record.role,
        accessToken: open(record.accessTokenCiphertext, this.key),
        expiresAt: record.expiresAt,
      };
    } catch {
      return null;
    }
  }

  async requireAdminSession(
    cookieHeaderValue: string | null | undefined,
  ): Promise<AdminServerSession> {
    const session = await this.getServerSession(cookieHeaderValue);
    if (!session) throw new AdminSessionSecurityError('SESSION_REQUIRED');
    return session;
  }

  async getServerSessionToken(
    cookieHeaderValue: string | null | undefined,
  ): Promise<string | null> {
    return (await this.getServerSession(cookieHeaderValue))?.accessToken ?? null;
  }

  async getServerSessionCredentials(
    cookieHeaderValue: string | null | undefined,
  ): Promise<AdminServerCredentials | null> {
    const session = await this.getServerSession(cookieHeaderValue);
    const sessionId = cookieValue(cookieHeaderValue, this.cookieName);
    if (!session || !sessionId) return null;
    const record = await this.options.store.get(digest(sessionId));
    if (!record) return null;
    try {
      return { ...session, refreshToken: open(record.refreshTokenCiphertext, this.key) };
    } catch {
      return null;
    }
  }

  async rotate(
    cookieHeaderValue: string | null | undefined,
    input: EstablishAdminSessionInput,
  ): Promise<{ cookie: string; csrfToken: string; sessionId: string; expiresAt: number }> {
    const current = await this.requireAdminSession(cookieHeaderValue);
    if (current.subject !== input.subject || current.role !== input.role)
      throw new AdminSessionSecurityError('SESSION_REQUIRED');
    await this.revoke(cookieHeaderValue);
    return this.establish(input);
  }

  async revoke(cookieHeaderValue: string | null | undefined): Promise<void> {
    const sessionId = cookieValue(cookieHeaderValue, this.cookieName);
    if (sessionId) await this.options.store.revoke(digest(sessionId), this.now());
  }

  async logout(cookieHeaderValue: string | null | undefined): Promise<void> {
    return this.revoke(cookieHeaderValue);
  }

  async protectMutation(input: {
    cookieHeader?: string | null;
    csrfToken?: string | null;
    origin?: string | null;
    expectedOrigin: string;
    method: string;
  }): Promise<AdminServerSession> {
    const session = await this.requireAdminSession(input.cookieHeader);
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(input.method.toUpperCase())) return session;
    let expected: URL;
    let actual: URL;
    try {
      expected = new URL(input.expectedOrigin);
      actual = new URL(input.origin ?? '');
    } catch {
      throw new AdminSessionSecurityError('ORIGIN_INVALID');
    }
    if (expected.origin !== actual.origin) throw new AdminSessionSecurityError('ORIGIN_INVALID');
    const sessionId = cookieValue(input.cookieHeader, this.cookieName);
    const record = sessionId ? await this.options.store.get(digest(sessionId)) : null;
    if (!record || !input.csrfToken || !equalDigest(record.csrfTokenHash, digest(input.csrfToken)))
      throw new AdminSessionSecurityError('CSRF_INVALID');
    return session;
  }
}

export function createAdminSessionManager(
  options: AdminSessionManagerOptions,
): AdminSessionManager {
  return new AdminSessionManager(options);
}

export class PostgresAdminSessionStore implements AdminSessionStore {
  constructor(private readonly pool: Pool) {}
  async insert(record: AdminSessionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO admin_sessions(id_hash,auth_subject,role,access_token_ciphertext,refresh_token_ciphertext,csrf_token_hash,expires_at,created_at,last_seen_at)
       VALUES($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),to_timestamp($8/1000.0),to_timestamp($9/1000.0))`,
      [
        record.idHash,
        record.subject,
        record.role,
        record.accessTokenCiphertext,
        record.refreshTokenCiphertext,
        record.csrfTokenHash,
        record.expiresAt,
        record.createdAt,
        record.lastSeenAt,
      ],
    );
  }
  async get(idHash: string): Promise<AdminSessionRecord | null> {
    const result = await this.pool.query(
      `SELECT id_hash,auth_subject,role,access_token_ciphertext,refresh_token_ciphertext,csrf_token_hash,
        extract(epoch from expires_at)*1000 AS expires_at,extract(epoch from created_at)*1000 AS created_at,
        extract(epoch from last_seen_at)*1000 AS last_seen_at,extract(epoch from revoked_at)*1000 AS revoked_at
       FROM admin_sessions WHERE id_hash=$1`,
      [idHash],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      idHash: String(row.id_hash),
      subject: String(row.auth_subject),
      role: row.role === 'OWNER' ? 'OWNER' : 'ADMIN',
      accessTokenCiphertext: String(row.access_token_ciphertext),
      refreshTokenCiphertext: String(row.refresh_token_ciphertext),
      csrfTokenHash: String(row.csrf_token_hash),
      expiresAt: Number(row.expires_at),
      createdAt: Number(row.created_at),
      lastSeenAt: Number(row.last_seen_at),
      revokedAt: row.revoked_at === null ? null : Number(row.revoked_at),
    };
  }
  async revoke(idHash: string, revokedAt: number): Promise<void> {
    await this.pool.query(
      'UPDATE admin_sessions SET revoked_at=to_timestamp($2/1000.0) WHERE id_hash=$1 AND revoked_at IS NULL',
      [idHash, revokedAt],
    );
  }
}
