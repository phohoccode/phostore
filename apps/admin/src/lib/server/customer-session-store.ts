import { randomBytes, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createRuntimePool } from '@sumistore/database/pool';
import { CustomerIdentityRepository } from '@sumistore/database/customer-auth';
import {
  genericAuthError,
  parseSupabaseSession,
  supabaseAuthFetch,
  type SupabaseSession,
} from './customer-auth-errors';
import {
  CSRF_COOKIE,
  customerRateLimitKey,
  decryptAuthSecret,
  digestAuthToken,
  encryptAuthSecret,
  readCookieHeader,
  readSessionCookie,
  sessionCookieName,
  writeAuthCookie,
} from './customer-session-crypto';

export type CustomerSession = {
  customerId: string;
  authSubject: string;
  email: string | null;
  csrfToken: string;
  linkedProviders: string[];
  hasPassword: boolean;
};

export type CustomerSessionWithBearer = {
  session: CustomerSession;
  bearerToken: string;
};

let pool: ReturnType<typeof createRuntimePool> | null = null;
const requestSessions = new WeakMap<Request, Promise<CustomerSessionWithBearer | null>>();

function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

export function getCustomerAuthRepo(): CustomerIdentityRepository {
  if (!pool) {
    pool = createRuntimePool(process.env, { max: 5, connectionTimeoutMillis: 2000 }, 'admin');
    pool.on('error', () => undefined);
  }
  return new CustomerIdentityRepository(pool);
}

export async function enforceCustomerRateLimit(
  request: Request,
  action: string,
  limit = 12,
): Promise<void> {
  await getCustomerAuthRepo().consumeRateLimit(customerRateLimitKey(request, action), limit);
}

function accessExpiry(auth: SupabaseSession): Date {
  const seconds = Number(auth.expires_in);
  if (!Number.isFinite(seconds) || seconds <= 0)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  return new Date(Date.now() + seconds * 1000);
}

async function refreshCustomer(refreshToken: string): Promise<SupabaseSession> {
  const response = await supabaseAuthFetch('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) throw new Error('SESSION_EXPIRED');
    throw new Error('AUTH_PROVIDER_UNAVAILABLE');
  }
  return parseSupabaseSession(await response.json());
}

/** Provisions/links customer identities and persists a server-backed session + browser cookies. */
export async function createCustomerSession(
  response: NextResponse,
  auth: SupabaseSession,
  linkedCustomerId?: string | null,
  requiredProvider?: 'google' | 'telegram',
  hasPassword?: boolean,
): Promise<CustomerSession> {
  const accessExpiresAt = accessExpiry(auth);
  const telegramClaim = auth.user.identities?.find(
    (item) => item.provider === 'telegram' || item.provider === 'custom:telegram',
  );
  const googleClaim = auth.user.identities?.find((item) => item.provider === 'google');
  const providerClaim =
    requiredProvider === 'google'
      ? googleClaim
      : requiredProvider === 'telegram'
        ? telegramClaim
        : undefined;
  const providerSubject = providerClaim?.identity_data?.sub || providerClaim?.identity_data?.id;
  if (requiredProvider === 'google' && !providerSubject)
    throw new Error('GOOGLE_IDENTITY_CLAIM_INVALID');
  if (requiredProvider === 'telegram' && !providerSubject)
    throw new Error('TELEGRAM_IDENTITY_CLAIM_INVALID');
  if (linkedCustomerId && !providerSubject) throw new Error('TELEGRAM_IDENTITY_CLAIM_INVALID');
  const repo = getCustomerAuthRepo();
  const identity = linkedCustomerId
    ? (
        await repo.linkVerifiedSupabaseAndProvider({
          customerId: linkedCustomerId,
          subject: auth.user.id,
          email: auth.user.email || null,
          provider: requiredProvider === 'google' ? 'GOOGLE' : 'TELEGRAM_OIDC',
          providerSubject: providerSubject!,
        })
      ).supabase
    : (
        await repo.provisionSupabaseIdentityWithProvider({
          subject: auth.user.id,
          email: auth.user.email || null,
          verified: Boolean(auth.user.email_confirmed_at),
          hasPassword,
          ...(providerSubject
            ? {
                provider:
                  requiredProvider === 'google' ? ('GOOGLE' as const) : ('TELEGRAM_OIDC' as const),
                providerSubject,
              }
            : {}),
        })
      ).supabase;
  if (hasPassword === true) {
    await repo.setPasswordCredential(identity.customerId, true);
  }
  const rawSession = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  const ttl = Number(process.env.CUSTOMER_SESSION_TTL_SECONDS || 3600);
  if (!Number.isFinite(ttl) || ttl < 60) throw new Error('CUSTOMER_SESSION_TTL_INVALID');
  await repo.createSession({
    sessionHash: digestAuthToken(rawSession),
    customerId: identity.customerId,
    authSubject: auth.user.id,
    accessTokenCiphertext: encryptAuthSecret(auth.access_token),
    refreshTokenCiphertext: encryptAuthSecret(auth.refresh_token),
    csrfTokenHash: digestAuthToken(csrfToken),
    expiresAt: new Date(Date.now() + ttl * 1000),
    accessExpiresAt,
  });
  writeAuthCookie(response, sessionCookieName(), rawSession, { httpOnly: true, maxAge: ttl });
  writeAuthCookie(response, CSRF_COOKIE, csrfToken, { httpOnly: false, maxAge: ttl });
  const authContext = await repo.getCustomerAuthContextByCustomerId(identity.customerId);
  if (!authContext) throw new Error('CUSTOMER_IDENTITY_NOT_FOUND');
  return {
    customerId: authContext.identity.customerId,
    authSubject: auth.user.id,
    email: authContext.identity.email,
    csrfToken,
    linkedProviders: authContext.linkedProviders,
    hasPassword: authContext.hasPassword,
  };
}

async function readCustomerSession(
  request: NextRequest | Request,
): Promise<CustomerSessionWithBearer | null> {
  const cookieHeader = request.headers.get('cookie') || '';
  const raw = readSessionCookie(request);
  if (!raw) return null;
  const repo = getCustomerAuthRepo();
  let record = await repo.getSession(digestAuthToken(raw));
  if (!record || record.revokedAt || record.expiresAt.getTime() <= Date.now()) return null;
  const csrf = readCookieHeader(cookieHeader, CSRF_COOKIE);
  if (!csrf || !constantTimeEqual(digestAuthToken(csrf), record.csrfTokenHash)) return null;
  let access = '';
  try {
    access = decryptAuthSecret(record.accessTokenCiphertext);
  } catch {
    return null;
  }
  if (record.accessExpiresAt.getTime() <= Date.now() + 60_000) {
    record = await repo.refreshSession(digestAuthToken(raw), async (current) => {
      try {
        const next = await refreshCustomer(decryptAuthSecret(current.refreshTokenCiphertext));
        if (next.user.id !== current.authSubject) throw new Error('SESSION_EXPIRED');
        return {
          accessTokenCiphertext: encryptAuthSecret(next.access_token),
          refreshTokenCiphertext: encryptAuthSecret(next.refresh_token),
          accessExpiresAt: accessExpiry(next),
        };
      } catch (error) {
        if (error instanceof Error && error.message === 'SESSION_EXPIRED') return null;
        // A timeout, network error or provider 5xx must not destroy a valid session.
        throw new Error('AUTH_PROVIDER_UNAVAILABLE');
      }
    });
    if (!record) return null;
    access = decryptAuthSecret(record.accessTokenCiphertext);
  }
  const authContext = await repo.getCustomerAuthContextBySubject(record.authSubject);
  if (!authContext || authContext.identity.customerId !== record.customerId) return null;
  return {
    session: {
      customerId: record.customerId,
      authSubject: record.authSubject,
      email: authContext.identity.email,
      csrfToken: csrf,
      linkedProviders: authContext.linkedProviders,
      hasPassword: authContext.hasPassword,
    },
    bearerToken: access,
  };
}

export async function getCustomerSession(
  request: NextRequest | Request,
): Promise<CustomerSession | null> {
  return (await getCustomerSessionWithBearerToken(request))?.session ?? null;
}

/** Read the authenticated session and its decrypted bearer in one repository pass. */
export async function getCustomerSessionWithBearerToken(
  request: NextRequest | Request,
): Promise<CustomerSessionWithBearer | null> {
  let pending = requestSessions.get(request);
  if (!pending) {
    pending = readCustomerSession(request);
    requestSessions.set(request, pending);
  }
  return pending;
}

/** Validate the CSRF header for an authenticated customer BFF mutation. */
export function isCustomerSessionCsrfValid(
  session: Pick<CustomerSession, 'csrfToken'> | null,
  supplied: string | null | undefined,
): boolean {
  if (!session?.csrfToken || !supplied) return false;
  const expected = Buffer.from(session.csrfToken);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Server-only bridge for the Customer BFF. The bearer token is decrypted and
 * forwarded only to the internal Fastify API; it is never returned to a browser. */
export async function getCustomerBearerToken(
  request: NextRequest | Request,
): Promise<string | null> {
  return (await getCustomerSessionWithBearerToken(request))?.bearerToken ?? null;
}

export async function revokeCustomerSession(
  request: NextRequest | Request,
  response: NextResponse,
): Promise<void> {
  const raw = readSessionCookie(request);
  if (raw) await getCustomerAuthRepo().revokeSession(digestAuthToken(raw));
  writeAuthCookie(response, sessionCookieName(), '', { httpOnly: true, maxAge: 0 });
  writeAuthCookie(response, CSRF_COOKIE, '', { httpOnly: false, maxAge: 0 });
}

export function assertCustomerCsrf(request: NextRequest): void {
  const cookie = request.cookies.get(CSRF_COOKIE)?.value;
  const header = request.headers.get('x-csrf-token');
  if (!cookie || !header || !constantTimeEqual(cookie, header)) throw new Error('CSRF_INVALID');
}

export async function resetPasswordForSession(
  request: NextRequest,
  password: string,
  response: NextResponse,
): Promise<void> {
  const authenticated = await getCustomerSessionWithBearerToken(request);
  if (!authenticated) throw new Error('SESSION_EXPIRED');
  if (!authenticated.session.hasPassword) {
    throw new Error('PASSWORD_CREDENTIAL_REQUIRED');
  }
  const providerResponse = await supabaseAuthFetch('/auth/v1/user', {
    method: 'PUT',
    headers: { authorization: `Bearer ${authenticated.bearerToken}` },
    body: JSON.stringify({ password }),
  });
  if (!providerResponse.ok) throw genericAuthError(providerResponse.status);
  const raw = readSessionCookie(request);
  if (!raw) throw new Error('SESSION_EXPIRED');
  const rotated = randomBytes(32).toString('base64url');
  const expiresAt = await getCustomerAuthRepo().rotateSessionAfterPasswordChange(
    authenticated.session.customerId,
    digestAuthToken(raw),
    digestAuthToken(rotated),
  );
  writeAuthCookie(response, sessionCookieName(), rotated, {
    httpOnly: true,
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}
