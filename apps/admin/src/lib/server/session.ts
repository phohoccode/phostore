import {
  createAdminSessionManager,
  PostgresAdminSessionStore,
  type AdminSessionStore,
  type AdminSessionRecord,
  type AdminSessionRole,
  type AdminServerSession,
  AdminSessionSecurityError,
  createAdminServerClient,
} from '@sumistore/admin-server';
import { createRuntimePool } from '@sumistore/database/pool';
import { NextRequest } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import './workspace-env';

/* -------------------------------------------------------------------------- */
/*                               TEST HOOKS / IN-MEMORY                       */
/* -------------------------------------------------------------------------- */

export type TestAuthProvider = (credentials: { email: string; password?: string }) => Promise<{
  subject: string;
  role: AdminSessionRole;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}>;

let testAuthProvider: TestAuthProvider | null = null;
let testSessionStore: AdminSessionStore | null = null;

export function setTestAuthProvider(provider: TestAuthProvider | null) {
  if (process.env.NODE_ENV === 'production') throw new Error('TEST_HOOK_FORBIDDEN');
  testAuthProvider = provider;
}

export function setTestSessionStore(store: AdminSessionStore | null) {
  if (process.env.NODE_ENV === 'production') throw new Error('TEST_HOOK_FORBIDDEN');
  testSessionStore = store;
}

export class DevMemorySessionStore implements AdminSessionStore {
  private records = new Map<string, AdminSessionRecord>();

  async insert(record: AdminSessionRecord): Promise<void> {
    this.records.set(record.idHash, record);
  }

  async get(idHash: string): Promise<AdminSessionRecord | null> {
    const record = this.records.get(idHash);
    return record || null;
  }

  async revoke(idHash: string, revokedAt: number): Promise<void> {
    const record = this.records.get(idHash);
    if (record) {
      record.revokedAt = revokedAt;
    }
  }
}

/* -------------------------------------------------------------------------- */
/*                               SESSION CONFIG                               */
/* -------------------------------------------------------------------------- */

let cachedStore: AdminSessionStore | null = null;
let cachedPool: ReturnType<typeof createRuntimePool> | null = null;

function getEncryptionKey(): Buffer {
  const envKey = process.env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64;
  if (envKey) {
    try {
      const decoded = /^[0-9a-f]{64}$/i.test(envKey)
        ? Buffer.from(envKey, 'hex')
        : Buffer.from(envKey, 'base64');
      if (decoded.length === 32) {
        return decoded;
      }
    } catch {
      // Invalid key format
    }
  }
  // In development and testing, use a deterministic 32-byte key if not provisioned in .env
  if (process.env.NODE_ENV !== 'production') {
    return Buffer.from('sumistore_admin_session_key_32b!', 'utf8');
  }
  throw new Error(
    'ADMIN_SESSION_KEY_INVALID: A 32-byte base64 encryption key is required in production.',
  );
}

function getDatabasePool(): ReturnType<typeof createRuntimePool> | null {
  if (cachedPool) return cachedPool;

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;

  try {
    cachedPool = createRuntimePool(
      process.env,
      {
        max: 5,
        connectionTimeoutMillis: 2000,
      },
      'admin',
    );
    cachedPool.on('error', () =>
      console.error(JSON.stringify({ service: 'admin-session', code: 'DB_UNAVAILABLE' })),
    );
    return cachedPool;
  } catch {
    return null;
  }
}

function getSessionStore(): AdminSessionStore {
  if (testSessionStore) return testSessionStore;
  if (cachedStore) return cachedStore;

  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl) {
    const pool = getDatabasePool();
    if (pool) {
      cachedStore = new PostgresAdminSessionStore(pool);
      return cachedStore;
    }
    // Database was configured but driver/connection failed -> Fail closed!
    throw new Error('AUTH_DATABASE_UNAVAILABLE');
  }

  // If no DB configured at all, only permit memory store in test environment
  if (process.env.NODE_ENV === 'test') {
    cachedStore = new DevMemorySessionStore();
    return cachedStore;
  }

  throw new Error('AUTH_DATABASE_UNAVAILABLE: No database configured for AdminSessionStore.');
}

export function getAdminSessionManager() {
  const store = getSessionStore();
  const encryptionKey = getEncryptionKey();
  const ttlSeconds = process.env.ADMIN_SESSION_TTL_SECONDS
    ? Number(process.env.ADMIN_SESSION_TTL_SECONDS)
    : 3600;
  const cookieName = process.env.ADMIN_SESSION_COOKIE_NAME || 'sumistore_admin_sid';
  const secureCookie =
    process.env.NODE_ENV === 'production' && process.env.ADMIN_SESSION_SECURE_COOKIE !== 'false';

  return createAdminSessionManager({
    store,
    encryptionKey,
    ttlSeconds,
    cookieName,
    secureCookie,
  });
}

/* -------------------------------------------------------------------------- */
/*                               SESSION HELPERS                              */
/* -------------------------------------------------------------------------- */

const CSRF_COOKIE_NAME = 'sumistore_admin_csrf';

function digestSha256(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('base64url');
}

export function extractCookieHeader(request: NextRequest | Request): string {
  return request.headers.get('cookie') || '';
}

export function extractCookieValue(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=') || null;
  }
  return null;
}

export async function getSession(
  request: NextRequest | Request,
): Promise<AdminServerSession | null> {
  const cookieHeader = extractCookieHeader(request);
  const cookieName = process.env.ADMIN_SESSION_COOKIE_NAME || 'sumistore_admin_sid';
  const sid = extractCookieValue(cookieHeader, cookieName);
  if (!sid) return null;

  // A missing/expired or malformed cookie is anonymous. Infrastructure
  // failures must propagate so the session endpoint cannot misreport a DB
  // outage as a clean anonymous session and trigger a login redirect loop.
  const manager = getAdminSessionManager();
  return manager.getServerSession(cookieHeader);
}

export async function requireSession(request: NextRequest | Request): Promise<AdminServerSession> {
  const cookieHeader = extractCookieHeader(request);
  const cookieName = process.env.ADMIN_SESSION_COOKIE_NAME || 'sumistore_admin_sid';
  const sid = extractCookieValue(cookieHeader, cookieName);
  if (!sid) {
    throw new AdminSessionSecurityError('SESSION_REQUIRED');
  }

  const manager = getAdminSessionManager();
  return manager.requireAdminSession(cookieHeader);
}

/**
 * Retrieve session-bound CSRF token if cookie is present and hash matches persisted record.
 */
export async function getSessionCsrfToken(request: NextRequest | Request): Promise<string | null> {
  const cookieHeader = extractCookieHeader(request);
  const csrfCookie = extractCookieValue(cookieHeader, CSRF_COOKIE_NAME);
  if (!csrfCookie || !/^[A-Za-z0-9_-]{32,64}$/.test(csrfCookie)) return null;

  const cookieName = process.env.ADMIN_SESSION_COOKIE_NAME || 'sumistore_admin_sid';
  const sid = extractCookieValue(cookieHeader, cookieName);
  if (!sid) return null;

  const store = getSessionStore();
  const idHash = digestSha256(sid);
  const record = await store.get(idHash);
  if (!record || record.revokedAt !== null || record.expiresAt <= Date.now()) return null;

  const candidateHash = digestSha256(csrfCookie);
  const actual = Buffer.from(candidateHash, 'utf8');
  const expected = Buffer.from(record.csrfTokenHash, 'utf8');
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? csrfCookie : null;
}

/* -------------------------------------------------------------------------- */
/*                            AUTHORITATIVE ROLE CHECK                        */
/* -------------------------------------------------------------------------- */

async function getAuthoritativeRole(subject: string): Promise<AdminSessionRole | null> {
  const pool = getDatabasePool();
  if (pool) {
    try {
      const res = await pool.query(
        "SELECT role FROM admin_users WHERE auth_subject = $1 AND active = true AND role IN ('OWNER', 'ADMIN')",
        [subject],
      );
      if (res.rows && res.rows[0]) {
        const roleStr = String(res.rows[0].role).toUpperCase();
        return roleStr === 'OWNER' ? 'OWNER' : 'ADMIN';
      }
      return null;
    } catch {
      // DB query failed -> fail closed
      throw new Error('AUTH_DATABASE_UNAVAILABLE');
    }
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*                            LOGIN / AUTH HANDSHAKE                          */
/* -------------------------------------------------------------------------- */

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Select the key allowed for Supabase's email/password token endpoint.
 * Server-only secret/service-role keys are intentionally excluded: Supabase
 * rejects them on this endpoint.
 */
export function getSupabasePasswordGrantKey(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

function isOpaqueAuthToken(value: unknown, minimumLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length >= minimumLength &&
    value.length <= 8192 &&
    !/[\u0000-\u001f\u007f\s]/.test(value)
  );
}

export function parseSupabasePasswordGrant(value: unknown): {
  accessToken: string;
  refreshToken: string;
  subject: string;
  expiresInSec: number;
} {
  if (!value || typeof value !== 'object') {
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  }
  const tokenData = value as Record<string, unknown>;
  const user = tokenData.user;
  const subject =
    user && typeof user === 'object' && typeof (user as { id?: unknown }).id === 'string'
      ? (user as { id: string }).id
      : '';
  if (
    !isOpaqueAuthToken(tokenData.access_token, 20) ||
    !isOpaqueAuthToken(tokenData.refresh_token, 1) ||
    !uuidPattern.test(subject)
  ) {
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  }
  const expiresInSec =
    typeof tokenData.expires_in === 'number' &&
    Number.isFinite(tokenData.expires_in) &&
    tokenData.expires_in > 0
      ? Math.min(tokenData.expires_in, 86400)
      : 3600;
  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    subject,
    expiresInSec,
  };
}

export async function authenticateAndEstablishSession(credentials: {
  email: string;
  password?: string;
  rememberMe?: boolean;
}) {
  const { email, password } = credentials;
  if (!email || !email.includes('@') || email.length > 200) {
    throw new Error('INVALID_EMAIL');
  }
  if (!password || typeof password !== 'string' || password.length < 6 || password.length > 200) {
    throw new Error('INVALID_CREDENTIALS');
  }

  let accessToken: string;
  let refreshToken: string;
  let subject: string;
  let role: AdminSessionRole = 'ADMIN';
  let expiresAt: number;

  // 1. If explicit test auth provider injected (for isolated automated testing)
  if (testAuthProvider) {
    const verified = await testAuthProvider({ email, password });
    accessToken = verified.accessToken;
    refreshToken = verified.refreshToken;
    subject = verified.subject;
    role = verified.role;
    expiresAt = verified.expiresAt;
  } else {
    // 2. Real Supabase Authentication
    const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    // The password grant is a public Auth endpoint. Supabase deliberately
    // rejects the server-only `sb_secret_*` key here ("Forbidden use of
    // secret API key in browser"). Keep admin/service-role keys for the
    // backend verifier, but use the anon/publishable key for sign-in.
    const supabaseKey = getSupabasePasswordGrantKey();

    // Fail closed: reject placeholder or unconfigured Supabase
    if (
      !supabaseUrl ||
      !supabaseKey ||
      supabaseUrl === 'https://example.supabase.co' ||
      supabaseUrl.includes('placeholder') ||
      /^(replace_me|placeholder)/i.test(supabaseKey)
    ) {
      throw new Error('AUTH_PROVIDER_UNCONFIGURED');
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(supabaseUrl);
      if (
        parsedUrl.protocol !== 'https:' &&
        parsedUrl.hostname !== 'localhost' &&
        parsedUrl.hostname !== '127.0.0.1'
      ) {
        throw new Error('AUTH_PROVIDER_INVALID_URL');
      }
    } catch {
      throw new Error('AUTH_PROVIDER_INVALID_URL');
    }

    const tokenRes = await fetch(`${parsedUrl.origin}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: supabaseKey,
      },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    }).catch(() => {
      throw new Error('AUTH_PROVIDER_UNAVAILABLE');
    });

    if (!tokenRes.ok) {
      if (tokenRes.status === 429 || tokenRes.status >= 500)
        throw new Error('AUTH_PROVIDER_UNAVAILABLE');
      throw new Error('INVALID_CREDENTIALS');
    }

    const tokenGrant = parseSupabasePasswordGrant(await tokenRes.json().catch(() => null));
    accessToken = tokenGrant.accessToken;
    refreshToken = tokenGrant.refreshToken;
    subject = tokenGrant.subject;
    expiresAt = Date.now() + tokenGrant.expiresInSec * 1000;

    // 3. Authoritative Role Verification from DB admin_users
    const authoritativeRole = await getAuthoritativeRole(subject);
    if (!authoritativeRole) {
      // User is verified in Supabase Auth but NOT in active admin_users -> 403 Forbidden
      throw new Error('ADMIN_ACCESS_DENIED');
    }
    role = authoritativeRole;

    // 4. Verify membership token against backend API gateway (:3001)
    try {
      const testClient = createAdminServerClient({
        apiOrigin: API_ORIGIN,
        session: { getAccessToken: async () => accessToken },
        timeoutMs: 4000,
      });
      await testClient.getCatalogHealth({ accessToken, source: 'SERVER_SESSION' });
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'statusCode' in err) {
        const status = (err as { statusCode: number }).statusCode;
        if (status === 401 || status === 403) {
          throw new Error('ADMIN_ACCESS_DENIED');
        }
      }
      throw new Error('BACKEND_MEMBERSHIP_CHECK_FAILED');
    }
  }

  // 5. Establish server-owned session
  const manager = getAdminSessionManager();
  const sessionTtlMs =
    (process.env.ADMIN_SESSION_TTL_SECONDS ? Number(process.env.ADMIN_SESSION_TTL_SECONDS) : 3600) *
    1000;
  const sessionExpiresAt = Math.min(expiresAt, Date.now() + sessionTtlMs);

  const established = await manager.establish({
    subject,
    role,
    accessToken,
    refreshToken,
    expiresAt: sessionExpiresAt,
  });

  // Set companion CSRF cookie (HttpOnly; SameSite=Lax; Path=/) to persist CSRF across reloads
  const secureCookie =
    process.env.NODE_ENV === 'production' && process.env.ADMIN_SESSION_SECURE_COOKIE !== 'false';
  const maxAgeSec = Math.max(1, Math.floor((sessionExpiresAt - Date.now()) / 1000));
  const persistent = credentials.rememberMe !== false;
  const csrfCookieHeader = `${CSRF_COOKIE_NAME}=${established.csrfToken}; Path=/; HttpOnly; SameSite=Lax${persistent ? `; Max-Age=${maxAgeSec}` : ''}${secureCookie ? '; Secure' : ''}`;

  return {
    sessionCookie: persistent
      ? established.cookie
      : established.cookie.replace(/; Max-Age=\d+/, ''),
    csrfCookie: csrfCookieHeader,
    csrfToken: established.csrfToken,
    sessionId: established.sessionId,
    expiresAt: established.expiresAt,
    user: {
      subject,
      email,
      role,
      name: role === 'OWNER' ? 'Chủ cửa hàng' : 'Quản trị viên',
    },
  };
}

export async function revokeSession(request: NextRequest | Request): Promise<string[]> {
  const cookieHeader = extractCookieHeader(request);
  const sessionCookieName = process.env.ADMIN_SESSION_COOKIE_NAME || 'sumistore_admin_sid';
  if (extractCookieValue(cookieHeader, sessionCookieName)) {
    const manager = getAdminSessionManager();
    await manager.revoke(cookieHeader);
  }

  const cookieName = process.env.ADMIN_SESSION_COOKIE_NAME || 'sumistore_admin_sid';
  const secure =
    process.env.NODE_ENV === 'production' && process.env.ADMIN_SESSION_SECURE_COOKIE !== 'false';
  const expiredSessionCookie = `${cookieName}=deleted; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
  const expiredCsrfCookie = `${CSRF_COOKIE_NAME}=deleted; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;

  return [expiredSessionCookie, expiredCsrfCookie];
}
