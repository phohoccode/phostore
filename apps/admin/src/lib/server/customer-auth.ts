import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isIP } from 'node:net';
import { createRuntimePool } from '@sumistore/database/pool';
import { CustomerIdentityRepository } from '@sumistore/database/customer-auth';
import './workspace-env';

type SupabaseIdentityClaim = {
  provider?: string;
  identity_data?: { sub?: string; id?: string; nonce?: string };
};
type SupabaseSession = {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  user: {
    id: string;
    email?: string | null;
    email_confirmed_at?: string | null;
    identities?: SupabaseIdentityClaim[];
  };
};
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
const PROD_COOKIE = '__Host-customer_auth';
const LOCAL_COOKIE = 'customer_auth_session';
const CSRF_COOKIE = 'customer_auth_csrf';
const TELEGRAM_PKCE_COOKIE = 'customer_telegram_pkce';
const GOOGLE_PKCE_COOKIE = 'customer_google_pkce';
let pool: ReturnType<typeof createRuntimePool> | null = null;

function env(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}
function supabaseUrl(): string {
  const value = env('SUPABASE_URL') || env('NEXT_PUBLIC_SUPABASE_URL');
  if (!value) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  return value.replace(/\/$/, '');
}
function anonKey(): string {
  const value = env('SUPABASE_ANON_KEY') || env('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!value) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  return value;
}
function encryptionKey(): Buffer {
  const value = env('CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64');
  if (value) {
    const key = Buffer.from(value, /^[0-9a-f]{64}$/i.test(value) ? 'hex' : 'base64');
    if (key.length === 32) return key;
    throw new Error('CUSTOMER_SESSION_KEY_INVALID');
  }
  if (process.env.NODE_ENV !== 'production')
    return Buffer.from('sumistore_customer_session_key!!', 'utf8');
  throw new Error('CUSTOMER_SESSION_KEY_INVALID');
}
function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
function encrypt(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
}
function decrypt(value: string): string {
  const [ivRaw, tagRaw, bodyRaw] = value.split('.');
  if (!ivRaw || !tagRaw || !bodyRaw) throw new Error('SESSION_INVALID');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(ivRaw, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(bodyRaw, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
function getRepo(): CustomerIdentityRepository {
  if (!pool) {
    pool = createRuntimePool(process.env, { max: 5, connectionTimeoutMillis: 2000 }, 'admin');
    pool.on('error', () => undefined);
  }
  return new CustomerIdentityRepository(pool);
}
function isSecureCookie(): boolean {
  return process.env.NODE_ENV === 'production' && process.env.APP_ENV !== 'development';
}
function cookieName(): string {
  return isSecureCookie() ? PROD_COOKIE : LOCAL_COOKIE;
}
export function safeCustomerRedirect(value: string | null | undefined): string {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u0020\u007f]/.test(value)
  )
    return '/account';
  try {
    const url = new URL(value, 'https://customer.invalid');
    if (url.origin !== 'https://customer.invalid' || /^\/admin(?:\/|$)/i.test(url.pathname))
      return '/account';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/account';
  }
}

type RateBucket = { startedAt: number; count: number };
const rateBuckets = new Map<string, RateBucket>();
const AUTH_RATE_WINDOW_MS = 60_000;
const AUTH_RATE_LIMIT = 12;
export function customerRateLimitKey(request: Request, action: string): string {
  // Request has no authenticated socket address. Only trust an explicitly
  // configured suffix of the proxy chain; by default all callers share a
  // conservative bucket instead of trusting client-supplied IP headers.
  const hops = Number(env('CUSTOMER_AUTH_TRUSTED_PROXY_HOPS') ?? 0);
  const forwarded = request.headers
    .get('x-forwarded-for')
    ?.split(',')
    .map((ip) => ip.trim());
  const candidate =
    Number.isInteger(hops) && hops > 0 && hops <= 10 && forwarded
      ? forwarded[forwarded.length - hops]
      : undefined;
  const address = candidate && isIP(candidate) ? candidate.toLowerCase() : 'unknown';
  if (isSecureCookie() && address === 'unknown')
    throw new Error('AUTH_PROXY_CONFIG_INVALID');
  return `${action}:${address.slice(0, 128)}`;
}
export function assertCustomerRateLimit(
  key: string,
  limit = AUTH_RATE_LIMIT,
  now = Date.now(),
): void {
  rateBuckets.forEach((bucket, bucketKey) => {
    if (now - bucket.startedAt >= AUTH_RATE_WINDOW_MS) rateBuckets.delete(bucketKey);
  });
  const current = rateBuckets.get(key);
  if (!current || now - current.startedAt >= AUTH_RATE_WINDOW_MS) {
    rateBuckets.set(key, { startedAt: now, count: 1 });
    return;
  }
  current.count += 1;
  if (current.count > limit) throw new Error('AUTH_RATE_LIMITED');
}
export async function enforceCustomerRateLimit(
  request: Request,
  action: string,
  limit = AUTH_RATE_LIMIT,
): Promise<void> {
  await getRepo().consumeRateLimit(customerRateLimitKey(request, action), limit);
}
async function supabase(path: string, init: RequestInit = {}): Promise<Response> {
  const target = `${supabaseUrl()}${path}`;
  const publicKey = anonKey();
  try {
    return await fetch(target, {
      ...init,
      headers: { apikey: publicKey, 'content-type': 'application/json', ...(init.headers || {}) },
      cache: 'no-store',
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
    });
  } catch {
    throw new Error('AUTH_PROVIDER_UNAVAILABLE');
  }
}
function genericAuthError(status: number): Error {
  if (status === 429) return new Error('AUTH_RATE_LIMITED');
  if (status === 400 || status === 401) return new Error('AUTH_INVALID_CREDENTIALS');
  return new Error('AUTH_PROVIDER_UNAVAILABLE');
}
export async function registerCustomer(
  email: string,
  password: string,
  redirectTo: string,
): Promise<{ session: SupabaseSession | null; pendingVerification: boolean }> {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const callback = new URL(redirectTo);
  callback.searchParams.set('state', state);
  callback.searchParams.set('provider', 'signup');
  await getRepo().createAuthState({
    stateHash: digest(state),
    provider: 'SIGNUP',
    codeVerifierCiphertext: encrypt(verifier),
    nonceHash: null,
    nextPath: '/account',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const response = await supabase(
    `/auth/v1/signup?redirect_to=${encodeURIComponent(callback.toString())}`,
    {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      }),
    },
  );
  if (!response.ok) throw genericAuthError(response.status);
  const body = (await response.json()) as SupabaseSession;
  return { session: body.access_token ? body : null, pendingVerification: !body.access_token };
}
export async function loginCustomer(email: string, password: string): Promise<SupabaseSession> {
  const response = await supabase('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw genericAuthError(response.status);
  const body = (await response.json()) as SupabaseSession;
  if (!body.access_token || !body.refresh_token || !body.user?.id)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  return body;
}
async function refreshCustomer(refreshToken: string): Promise<SupabaseSession> {
  const response = await supabase('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) throw new Error('SESSION_EXPIRED');
    throw new Error('AUTH_PROVIDER_UNAVAILABLE');
  }
  const auth = (await response.json()) as SupabaseSession;
  if (!auth.access_token || !auth.refresh_token || !auth.user?.id)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  return auth;
}

function accessExpiry(auth: SupabaseSession): Date {
  const seconds = Number(auth.expires_in);
  if (!Number.isFinite(seconds) || seconds <= 0)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  return new Date(Date.now() + seconds * 1000);
}
export async function requestPasswordReset(email: string, redirectTo: string): Promise<void> {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  await getRepo().createAuthState({
    stateHash: digest(state),
    provider: 'RECOVERY',
    codeVerifierCiphertext: encrypt(verifier),
    nonceHash: null,
    nextPath: '/reset-password',
    expiresAt: new Date(Date.now() + 15 * 60 * 1000),
  });
  const callback = new URL(redirectTo);
  callback.searchParams.set('state', state);
  callback.searchParams.set('provider', 'recovery');
  // Supabase's recovery link is exchanged with the PKCE verifier in the
  // callback. The challenge must be sent with the recovery request so the
  // verifier we retain server-side is actually bound to the issued code.
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const response = await supabase(
    `/auth/v1/recover?redirect_to=${encodeURIComponent(callback.toString())}`,
    {
      method: 'POST',
      body: JSON.stringify({ email, code_challenge: challenge, code_challenge_method: 'S256' }),
    },
  );
  if (!response.ok && response.status !== 429) throw genericAuthError(response.status);
}
export async function resendConfirmation(email: string, redirectTo: string): Promise<void> {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const callback = new URL(redirectTo);
  callback.searchParams.set('state', state);
  callback.searchParams.set('provider', 'signup');
  await getRepo().createAuthState({
    stateHash: digest(state),
    provider: 'SIGNUP',
    codeVerifierCiphertext: encrypt(verifier),
    nonceHash: null,
    nextPath: '/account',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const response = await supabase(
    `/auth/v1/resend?redirect_to=${encodeURIComponent(callback.toString())}`,
    {
      method: 'POST',
      body: JSON.stringify({
        type: 'signup',
        email,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      }),
    },
  );
  if (!response.ok && response.status !== 429) throw genericAuthError(response.status);
}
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
  const identity = linkedCustomerId
    ? (
        await getRepo().linkVerifiedSupabaseAndProvider({
          customerId: linkedCustomerId,
          subject: auth.user.id,
          email: auth.user.email || null,
          provider: requiredProvider === 'google' ? 'GOOGLE' : 'TELEGRAM_OIDC',
          providerSubject: providerSubject!,
        })
      ).supabase
    : (
        await getRepo().provisionSupabaseIdentityWithProvider({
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
    await getRepo().setPasswordCredential(identity.customerId, true);
  }
  const rawSession = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  const ttl = Number(process.env.CUSTOMER_SESSION_TTL_SECONDS || 3600);
  if (!Number.isFinite(ttl) || ttl < 60) throw new Error('CUSTOMER_SESSION_TTL_INVALID');
  await getRepo().createSession({
    sessionHash: digest(rawSession),
    customerId: identity.customerId,
    authSubject: auth.user.id,
    accessTokenCiphertext: encrypt(auth.access_token),
    refreshTokenCiphertext: encrypt(auth.refresh_token),
    csrfTokenHash: digest(csrfToken),
    expiresAt: new Date(Date.now() + ttl * 1000),
    accessExpiresAt,
  });
  response.cookies.set(cookieName(), rawSession, {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: ttl,
  });
  response.cookies.set(CSRF_COOKIE, csrfToken, {
    httpOnly: false,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: ttl,
  });
  const authContext = await getRepo().getCustomerAuthContextByCustomerId(identity.customerId);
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
  const raw =
    request instanceof NextRequest
      ? request.cookies.get(cookieName())?.value
      : readCookie(cookieHeader, cookieName());
  if (!raw) return null;
  let record = await getRepo().getSession(digest(raw));
  if (!record || record.revokedAt || record.expiresAt.getTime() <= Date.now()) return null;
  const csrf = readCookie(cookieHeader, CSRF_COOKIE);
  if (!csrf || digest(csrf) !== record.csrfTokenHash) return null;
  let access = '';
  try {
    access = decrypt(record.accessTokenCiphertext);
  } catch {
    return null;
  }
  if (record.accessExpiresAt.getTime() <= Date.now() + 60_000) {
    record = await getRepo().refreshSession(digest(raw), async (current) => {
      try {
        const next = await refreshCustomer(decrypt(current.refreshTokenCiphertext));
        if (next.user.id !== current.authSubject) throw new Error('SESSION_EXPIRED');
        return {
          accessTokenCiphertext: encrypt(next.access_token),
          refreshTokenCiphertext: encrypt(next.refresh_token),
          accessExpiresAt: accessExpiry(next),
        };
      } catch (error) {
        if (error instanceof Error && error.message === 'SESSION_EXPIRED') return null;
        // A timeout, network error or provider 5xx must not destroy a valid session.
        throw new Error('AUTH_PROVIDER_UNAVAILABLE');
      }
    });
    if (!record) return null;
    access = decrypt(record.accessTokenCiphertext);
  }
  const authContext = await getRepo().getCustomerAuthContextBySubject(record.authSubject);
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

const requestSessions = new WeakMap<Request, Promise<CustomerSessionWithBearer | null>>();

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
function readCookie(header: string, name: string): string | null {
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=') || null;
  }
  return null;
}
export async function revokeCustomerSession(
  request: NextRequest | Request,
  response: NextResponse,
): Promise<void> {
  const raw =
    request instanceof NextRequest
      ? request.cookies.get(cookieName())?.value
      : readCookie(request.headers.get('cookie') || '', cookieName());
  if (raw) await getRepo().revokeSession(digest(raw));
  response.cookies.set(cookieName(), '', {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set(CSRF_COOKIE, '', {
    httpOnly: false,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}
export function assertCustomerCsrf(request: NextRequest): void {
  const cookie = request.cookies.get(CSRF_COOKIE)?.value;
  const header = request.headers.get('x-csrf-token');
  if (!cookie || !header || cookie !== header) throw new Error('CSRF_INVALID');
}
export function validateCredentials(
  email: unknown,
  password: unknown,
): { email: string; password: string } {
  if (
    typeof email !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    email.trim().length > 320
  )
    throw new Error('AUTH_INPUT_INVALID');
  if (typeof password !== 'string' || password.length < 8 || password.length > 128)
    throw new Error('AUTH_INPUT_INVALID');
  return { email: email.trim().toLowerCase(), password };
}
export function authErrorResponse(error: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const code = error instanceof Error ? error.message : 'AUTH_PROVIDER_UNAVAILABLE';
  const map: Record<string, [number, string]> = {
    AUTH_INPUT_INVALID: [400, 'Thông tin đăng nhập không hợp lệ.'],
    ORIGIN_INVALID: [403, 'Yêu cầu không hợp lệ.'],
    INVALID_CONTENT_TYPE: [415, 'Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại.'],
    BODY_TOO_LARGE: [413, 'Nội dung yêu cầu quá lớn.'],
    AUTH_STATE_INVALID: [400, 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.'],
    LINK_CHALLENGE_INVALID: [400, 'Liên kết Telegram không hợp lệ hoặc đã hết hạn.'],
    LINK_PROOF_INVALID: [403, 'Yêu cầu liên kết Telegram không hợp lệ.'],
    LINK_PROOF_UNAVAILABLE: [503, 'Liên kết Telegram tạm thời chưa sẵn sàng. Vui lòng thử lại sau.'],
    AUTH_INVALID_CREDENTIALS: [401, 'Email hoặc mật khẩu không đúng.'],
    AUTH_RATE_LIMITED: [429, 'Vui lòng thử lại sau.'],
    AUTH_PROXY_CONFIG_INVALID: [503, 'Đăng nhập tạm thời chưa khả dụng.'],
    AUTH_PROVIDER_NOT_CONFIGURED: [503, 'Tính năng đăng nhập tạm thời chưa sẵn sàng. Vui lòng thử lại sau.'],
    TELEGRAM_LOGIN_UNAVAILABLE: [503, 'Đăng nhập Telegram hiện chưa khả dụng.'],
    TELEGRAM_BOT_NOT_CONFIGURED: [503, 'Liên kết Telegram tạm thời chưa sẵn sàng.'],
    GOOGLE_LOGIN_UNAVAILABLE: [503, 'Đăng nhập Google hiện chưa khả dụng.'],
    TELEGRAM_IDENTITY_CLAIM_INVALID: [400, 'Không thể đăng nhập bằng Telegram lúc này. Vui lòng thử lại.'],
    GOOGLE_IDENTITY_CLAIM_INVALID: [400, 'Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại.'],
    ACCOUNT_MERGE_REVIEW_REQUIRED: [409, 'Tài khoản Google/Telegram này đã được liên kết với một tài khoản khác. Vui lòng liên hệ hỗ trợ để được kiểm tra.'],
    PASSWORD_CREDENTIAL_REQUIRED: [
      403,
      'Tài khoản đăng nhập qua mạng xã hội không hỗ trợ đổi mật khẩu PhoStore.',
    ],
    CSRF_INVALID: [403, 'Phiên làm việc đã hết hạn. Vui lòng tải lại trang rồi thử lại.'],
    SESSION_EXPIRED: [401, 'Phiên đăng nhập đã hết hạn.'],
    AUTH_PROVIDER_MALFORMED_RESPONSE: [502, 'Không thể kết nối với cổng đăng nhập lúc này. Vui lòng thử lại sau.'],
  };
  const [status, message] = map[code] || [503, 'Không thể hoàn tất yêu cầu xác thực.'];
  return { status, code, message };
}

export async function beginTelegramLogin(
  nextPath: string,
  customerId?: string | null,
): Promise<{ url: string; verifier: string }> {
  if (process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED !== 'true')
    throw new Error('TELEGRAM_LOGIN_UNAVAILABLE');
  const base = env('SUPABASE_URL') || env('NEXT_PUBLIC_SUPABASE_URL');
  const appBase = env('CUSTOMER_WEB_BASE_URL');
  if (!base || !appBase) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  const redirectTo = new URL('/auth/callback', appBase);
  redirectTo.searchParams.set('next', safeCustomerRedirect(nextPath));
  // Keep the provider explicit through the Supabase broker callback so a
  // stale Google PKCE cookie cannot misclassify a Telegram return.
  redirectTo.searchParams.set('provider', 'custom:telegram');
  if (customerId) redirectTo.searchParams.set('mode', 'link');
  const verifier = randomBytes(48).toString('base64url');
  const url = new URL(`${base.replace(/\/$/, '')}/auth/v1/authorize`);
  url.searchParams.set('provider', 'custom:telegram');
  url.searchParams.set('redirect_to', redirectTo.toString());
  url.searchParams.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
  url.searchParams.set('code_challenge_method', 'S256');
  return { url: url.toString(), verifier };
}

export async function beginGoogleLogin(
  nextPath: string,
): Promise<{ url: string; verifier: string }> {
  if (process.env.CUSTOMER_GOOGLE_OIDC_ENABLED !== 'true')
    throw new Error('GOOGLE_LOGIN_UNAVAILABLE');
  const base = env('SUPABASE_URL') || env('NEXT_PUBLIC_SUPABASE_URL');
  const appBase = env('CUSTOMER_WEB_BASE_URL');
  if (!base || !appBase) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  const redirectTo = new URL('/auth/callback', appBase);
  redirectTo.searchParams.set('next', safeCustomerRedirect(nextPath));
  // Supabase preserves this query when it redirects back to the app.
  redirectTo.searchParams.set('provider', 'google');
  const verifier = randomBytes(48).toString('base64url');
  const url = new URL(`${base.replace(/\/$/, '')}/auth/v1/authorize`);
  url.searchParams.set('provider', 'google');
  url.searchParams.set('redirect_to', redirectTo.toString());
  url.searchParams.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
  url.searchParams.set('code_challenge_method', 'S256');
  return { url: url.toString(), verifier };
}

function rawSessionCookie(request: Request): string | null {
  return readCookie(request.headers.get('cookie') || '', cookieName());
}

/** One-time app transaction in addition to the broker's upstream state/PKCE.
 * Bind the browser verifier, provider, next path and the exact linking session. */
export async function bindCustomerOAuthStart(
  request: Request,
  start: { url: string; verifier: string },
  provider: 'GOOGLE' | 'TELEGRAM_OIDC',
  nextPath: string,
  customerId?: string,
): Promise<{ url: string; cookieName: string }> {
  const appState = randomBytes(32).toString('base64url');
  const raw = rawSessionCookie(request);
  if (customerId && !raw) throw new Error('SESSION_EXPIRED');
  await getRepo().createAuthState({
    stateHash: digest(appState),
    provider,
    codeVerifierCiphertext: encrypt(start.verifier),
    nonceHash: null,
    customerId,
    sessionHash: raw ? digest(raw) : null,
    nextPath: safeCustomerRedirect(nextPath),
    expiresAt: new Date(Date.now() + 600_000),
  });
  const url = new URL(start.url);
  const callback = new URL(url.searchParams.get('redirect_to')!);
  callback.searchParams.set('app_state', appState);
  url.searchParams.set('redirect_to', callback.toString());
  return { url: url.toString(), cookieName: customerOAuthCookieName(provider, appState) };
}

export function customerOAuthCookieName(
  provider: 'GOOGLE' | 'TELEGRAM_OIDC',
  appState: string,
): string {
  if (!/^[A-Za-z0-9_-]{43}$/.test(appState)) throw new Error('AUTH_STATE_INVALID');
  return `${provider === 'GOOGLE' ? GOOGLE_PKCE_COOKIE : TELEGRAM_PKCE_COOKIE}_${appState}`;
}

export async function consumeCustomerOAuthCallback(
  request: Request,
  appState: string,
  provider: 'GOOGLE' | 'TELEGRAM_OIDC',
  verifier: string | null,
): Promise<{ nextPath: string; customerId: string | null }> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(appState) || !verifier) throw new Error('AUTH_STATE_INVALID');
  const transaction = await getRepo().consumeAuthState(digest(appState));
  if (!transaction || transaction.provider !== provider || !transaction.codeVerifierCiphertext)
    throw new Error('AUTH_STATE_INVALID');
  const expected = Buffer.from(decrypt(transaction.codeVerifierCiphertext));
  const supplied = Buffer.from(verifier);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied))
    throw new Error('AUTH_STATE_INVALID');
  const raw = rawSessionCookie(request);
  if (transaction.sessionHash && (!raw || digest(raw) !== transaction.sessionHash))
    throw new Error('AUTH_STATE_INVALID');
  if (transaction.customerId) {
    const current = await getCustomerSession(request);
    if (!current || current.customerId !== transaction.customerId)
      throw new Error('AUTH_STATE_INVALID');
  }
  return { nextPath: transaction.nextPath, customerId: transaction.customerId };
}

export async function createTelegramBotLink(
  request: NextRequest,
): Promise<{ token: string; expiresAt: string; botUsername: string }> {
  const session = await getCustomerSession(request);
  if (!session) throw new Error('SESSION_EXPIRED');
  const botUsername = env('NEXT_PUBLIC_TELEGRAM_BOT_USERNAME')?.replace(/^@/, '').trim();
  if (!botUsername || !/^[A-Za-z0-9_]{5,32}$/.test(botUsername))
    throw new Error('TELEGRAM_BOT_NOT_CONFIGURED');
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await getRepo().createBotLinkChallenge({
    tokenHash: digest(token),
    customerId: session.customerId,
    expiresAt,
  });
  return { token, expiresAt: expiresAt.toISOString(), botUsername };
}

export async function confirmTelegramBotLink(token: string, telegramUserId: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token) || !/^\d{1,30}$/.test(telegramUserId))
    throw new Error('LINK_CHALLENGE_INVALID');
  await getRepo().confirmBotLink(digest(token), telegramUserId);
}

export function assertBotLinkProof(
  request: Request,
  token: unknown,
  telegramUserId: unknown,
): asserts token is string {
  if (
    typeof token !== 'string' ||
    typeof telegramUserId !== 'string' ||
    !/^[A-Za-z0-9_-]{32,128}$/.test(token) ||
    !/^\d{1,30}$/.test(telegramUserId)
  ) {
    throw new Error('LINK_CHALLENGE_INVALID');
  }
  const secret = env('CUSTOMER_BOT_LINK_CONFIRM_SECRET');
  if (!secret || secret.length < 32) throw new Error('LINK_PROOF_UNAVAILABLE');
  const supplied = request.headers.get('x-customer-bot-link-proof') || '';
  const expected = createHmac('sha256', secret).update(`${token}.${telegramUserId}`).digest('hex');
  const suppliedBytes = Buffer.from(supplied, 'hex');
  const expectedBytes = Buffer.from(expected, 'hex');
  if (
    suppliedBytes.length !== expectedBytes.length ||
    !timingSafeEqual(suppliedBytes, expectedBytes)
  )
    throw new Error('LINK_PROOF_INVALID');
}

export async function completeTelegramLogin(
  code: string,
  verifier: string | null,
  response: NextResponse,
  nextPath = '/account',
  linkedCustomerId?: string | null,
): Promise<string> {
  if (!code) throw new Error('AUTH_STATE_INVALID');
  if (!verifier || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) throw new Error('AUTH_STATE_INVALID');
  // This code is issued by Supabase after it brokers custom:telegram. A raw
  // Telegram authorization code is never accepted by this callback.
  const tokenResponse = await exchangeCodeForSession(code, verifier);
  if (!tokenResponse.ok) throw codeExchangeError(tokenResponse);
  const auth = (await tokenResponse.json()) as SupabaseSession;
  if (!auth.access_token || !auth.refresh_token || !auth.user?.id)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  // Supabase validates state, PKCE and the provider nonce during the code exchange.
  // Require an identity claim from the trusted response before accepting a link.
  const claim = auth.user.identities?.find(
    (item) => item.provider === 'telegram' || item.provider === 'custom:telegram',
  );
  const subject = claim?.identity_data?.sub || claim?.identity_data?.id;
  if (!subject) throw new Error('TELEGRAM_IDENTITY_CLAIM_INVALID');
  response.cookies.set(TELEGRAM_PKCE_COOKIE, '', {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  await createCustomerSession(response, auth, linkedCustomerId, 'telegram', false);
  return safeCustomerRedirect(nextPath);
}

export async function completeGoogleLogin(
  code: string,
  verifier: string | null,
  response: NextResponse,
  nextPath = '/account',
): Promise<string> {
  if (!code || !verifier || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier))
    throw new Error('AUTH_STATE_INVALID');
  const tokenResponse = await exchangeCodeForSession(code, verifier);
  if (!tokenResponse.ok) throw codeExchangeError(tokenResponse);
  const auth = (await tokenResponse.json()) as SupabaseSession;
  if (!auth.access_token || !auth.refresh_token || !auth.user?.id)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  await createCustomerSession(response, auth, null, 'google', false);
  response.cookies.set(GOOGLE_PKCE_COOKIE, '', {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return safeCustomerRedirect(nextPath);
}

async function exchangeCodeForSession(code: string, verifier: string): Promise<Response> {
  return supabase('/auth/v1/token?grant_type=pkce', {
    method: 'POST',
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
}

function codeExchangeError(response: Response): Error {
  if (response.status === 400 || response.status === 401) return new Error('AUTH_STATE_INVALID');
  if (response.status === 429) return new Error('AUTH_RATE_LIMITED');
  return new Error('AUTH_PROVIDER_UNAVAILABLE');
}

export { GOOGLE_PKCE_COOKIE, TELEGRAM_PKCE_COOKIE };

export async function completeRecovery(
  stateValue: string,
  code: string,
  response: NextResponse,
): Promise<string> {
  const stored = await getRepo().consumeAuthState(digest(stateValue));
  if (!stored || stored.provider !== 'RECOVERY' || !stored.codeVerifierCiphertext)
    throw new Error('AUTH_STATE_INVALID');
  const tokenResponse = await supabase('/auth/v1/token?grant_type=pkce', {
    method: 'POST',
    body: JSON.stringify({
      auth_code: code,
      code_verifier: decrypt(stored.codeVerifierCiphertext),
    }),
  });
  if (!tokenResponse.ok) throw codeExchangeError(tokenResponse);
  const auth = (await tokenResponse.json()) as SupabaseSession;
  if (!auth.access_token || !auth.refresh_token || !auth.user?.id)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  await createCustomerSession(response, auth, null, undefined, true);
  return stored.nextPath;
}

export async function completeSignup(
  stateValue: string,
  code: string,
  response: NextResponse,
): Promise<string> {
  const stored = await getRepo().consumeAuthState(digest(stateValue));
  if (!stored || stored.provider !== 'SIGNUP' || !stored.codeVerifierCiphertext)
    throw new Error('AUTH_STATE_INVALID');
  const tokenResponse = await supabase('/auth/v1/token?grant_type=pkce', {
    method: 'POST',
    body: JSON.stringify({
      auth_code: code,
      code_verifier: decrypt(stored.codeVerifierCiphertext),
    }),
  });
  if (!tokenResponse.ok) throw codeExchangeError(tokenResponse);
  const auth = (await tokenResponse.json()) as SupabaseSession;
  if (!auth.access_token || !auth.refresh_token || !auth.user?.id)
    throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  await createCustomerSession(response, auth, null, undefined, true);
  return stored.nextPath;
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
  const accessToken = authenticated.bearerToken;
  const providerResponse = await supabase('/auth/v1/user', {
    method: 'PUT',
    headers: { authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ password }),
  });
  if (!providerResponse.ok) throw genericAuthError(providerResponse.status);
  const raw = rawSessionCookie(request);
  if (!raw) throw new Error('SESSION_EXPIRED');
  const rotated = randomBytes(32).toString('base64url');
  const expiresAt = await getRepo().rotateSessionAfterPasswordChange(
    authenticated.session.customerId,
    digest(raw),
    digest(rotated),
  );
  response.cookies.set(cookieName(), rotated, {
    httpOnly: true,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
  });
}
