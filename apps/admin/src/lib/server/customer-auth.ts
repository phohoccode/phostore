import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createRuntimePool } from '@sumistore/database/pool';
import { CustomerIdentityRepository } from '@sumistore/database/customer-auth';

type SupabaseIdentityClaim = { provider?: string; identity_data?: { sub?: string; id?: string; nonce?: string } };
type SupabaseSession = { access_token: string; refresh_token: string; expires_in?: number; user: { id: string; email?: string | null; email_confirmed_at?: string | null; identities?: SupabaseIdentityClaim[] } };
export type CustomerSession = { customerId: string; authSubject: string; email: string | null; csrfToken: string };
const PROD_COOKIE = '__Host-customer_auth';
const LOCAL_COOKIE = 'customer_auth_session';
const CSRF_COOKIE = 'customer_auth_csrf';
let pool: ReturnType<typeof createRuntimePool> | null = null;

function env(name: string): string | undefined { const value = process.env[name]; return value === '' ? undefined : value; }
function supabaseUrl(): string { const value = env('SUPABASE_URL') || env('NEXT_PUBLIC_SUPABASE_URL'); if (!value) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED'); return value.replace(/\/$/, ''); }
function anonKey(): string { const value = env('SUPABASE_ANON_KEY') || env('NEXT_PUBLIC_SUPABASE_ANON_KEY'); if (!value) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED'); return value; }
function encryptionKey(): Buffer {
  const value = env('CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64');
  if (value) { const key = Buffer.from(value, /^[0-9a-f]{64}$/i.test(value) ? 'hex' : 'base64'); if (key.length === 32) return key; throw new Error('CUSTOMER_SESSION_KEY_INVALID'); }
  if (process.env.NODE_ENV !== 'production') return Buffer.from('sumistore_customer_session_key!!', 'utf8');
  throw new Error('CUSTOMER_SESSION_KEY_INVALID');
}
function digest(value: string): string { return createHash('sha256').update(value).digest('hex'); }
export function assertTelegramNonce(expectedHash: string | null, returnedNonce: unknown): void {
  if (!expectedHash || !/^[a-f0-9]{64}$/i.test(expectedHash) || typeof returnedNonce !== 'string' || returnedNonce.length === 0) {
    throw new Error('AUTH_STATE_INVALID');
  }
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = createHash('sha256').update(returnedNonce).digest();
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new Error('AUTH_STATE_INVALID');
}
function encrypt(value: string): string {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv); const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
}
function decrypt(value: string): string {
  const [ivRaw, tagRaw, bodyRaw] = value.split('.'); if (!ivRaw || !tagRaw || !bodyRaw) throw new Error('SESSION_INVALID');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivRaw, 'base64url')); decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(bodyRaw, 'base64url')), decipher.final()]).toString('utf8');
}
function getRepo(): CustomerIdentityRepository {
  if (!pool) { pool = createRuntimePool(process.env, { max: 5, connectionTimeoutMillis: 2000 }); pool.on('error', () => undefined); }
  return new CustomerIdentityRepository(pool);
}
function cookieName(): string { return process.env.NODE_ENV === 'production' ? PROD_COOKIE : LOCAL_COOKIE; }
export function safeCustomerRedirect(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return '/account';
  try { const url = new URL(value, 'https://customer.invalid'); if (url.origin !== 'https://customer.invalid' || /^\/admin(?:\/|$)/i.test(url.pathname)) return '/account'; return `${url.pathname}${url.search}${url.hash}`; } catch { return '/account'; }
}

type RateBucket = { startedAt: number; count: number };
const rateBuckets = new Map<string, RateBucket>();
const AUTH_RATE_WINDOW_MS = 60_000;
const AUTH_RATE_LIMIT = 12;
export function customerRateLimitKey(request: Request, action: string): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const address = forwarded || request.headers.get('x-real-ip') || 'unknown';
  return `${action}:${address.slice(0, 128)}`;
}
export function assertCustomerRateLimit(key: string, limit = AUTH_RATE_LIMIT, now = Date.now()): void {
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
export async function enforceCustomerRateLimit(request: Request, action: string, limit = AUTH_RATE_LIMIT): Promise<void> {
  await getRepo().consumeRateLimit(customerRateLimitKey(request, action), limit);
}
async function supabase(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${supabaseUrl()}${path}`, { ...init, headers: { apikey: anonKey(), 'content-type': 'application/json', ...(init.headers || {}) }, cache: 'no-store' });
}
function genericAuthError(status: number): Error { if (status === 429) return new Error('AUTH_RATE_LIMITED'); if (status === 400 || status === 401) return new Error('AUTH_INVALID_CREDENTIALS'); return new Error('AUTH_PROVIDER_UNAVAILABLE'); }
export async function registerCustomer(email: string, password: string, redirectTo: string): Promise<{ session: SupabaseSession | null; pendingVerification: boolean }> {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const callback = new URL(redirectTo);
  callback.searchParams.set('state', state);
  callback.searchParams.set('provider', 'signup');
  await getRepo().createAuthState({ stateHash: digest(state), provider: 'SIGNUP', codeVerifierCiphertext: encrypt(verifier), nonceHash: null, nextPath: '/account', expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const response = await supabase(`/auth/v1/signup?redirect_to=${encodeURIComponent(callback.toString())}`, { method: 'POST', body: JSON.stringify({ email, password, code_challenge: challenge, code_challenge_method: 'S256' }) });
  if (!response.ok) throw genericAuthError(response.status);
  const body = await response.json() as SupabaseSession; return { session: body.access_token ? body : null, pendingVerification: !body.access_token };
}
export async function loginCustomer(email: string, password: string): Promise<SupabaseSession> {
  const response = await supabase('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) });
  if (!response.ok) throw genericAuthError(response.status); const body = await response.json() as SupabaseSession;
  if (!body.access_token || !body.refresh_token || !body.user?.id) throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE'); return body;
}
async function refreshCustomer(refreshToken: string): Promise<SupabaseSession> {
  const response = await supabase('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }) });
  if (!response.ok) throw new Error('SESSION_EXPIRED'); return await response.json() as SupabaseSession;
}
export async function requestPasswordReset(email: string, redirectTo: string): Promise<void> {
  const state = randomBytes(32).toString('base64url'); const verifier = randomBytes(48).toString('base64url');
  await getRepo().createAuthState({ stateHash: digest(state), provider: 'RECOVERY', codeVerifierCiphertext: encrypt(verifier), nonceHash: null, nextPath: '/reset-password', expiresAt: new Date(Date.now() + 15 * 60 * 1000) });
  const callback = new URL(redirectTo); callback.searchParams.set('state', state); callback.searchParams.set('provider', 'recovery');
  // Supabase's recovery link is exchanged with the PKCE verifier in the
  // callback. The challenge must be sent with the recovery request so the
  // verifier we retain server-side is actually bound to the issued code.
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const response = await supabase(`/auth/v1/recover?redirect_to=${encodeURIComponent(callback.toString())}`, { method: 'POST', body: JSON.stringify({ email, code_challenge: challenge, code_challenge_method: 'S256' }) });
  if (!response.ok && response.status !== 429) throw genericAuthError(response.status);
}
export async function resendConfirmation(email: string, redirectTo: string): Promise<void> {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const callback = new URL(redirectTo);
  callback.searchParams.set('state', state);
  callback.searchParams.set('provider', 'signup');
  await getRepo().createAuthState({ stateHash: digest(state), provider: 'SIGNUP', codeVerifierCiphertext: encrypt(verifier), nonceHash: null, nextPath: '/account', expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const response = await supabase(`/auth/v1/resend?redirect_to=${encodeURIComponent(callback.toString())}`, { method: 'POST', body: JSON.stringify({ type: 'signup', email, code_challenge: challenge, code_challenge_method: 'S256' }) });
  if (!response.ok && response.status !== 429) throw genericAuthError(response.status);
}
export async function createCustomerSession(response: NextResponse, auth: SupabaseSession, linkedCustomerId?: string | null): Promise<CustomerSession> {
  const telegramClaim = auth.user.identities?.find((item) => item.provider === 'telegram' || item.provider === 'custom:telegram');
  const telegramSubject = telegramClaim?.identity_data?.sub || telegramClaim?.identity_data?.id;
  if (linkedCustomerId && !telegramSubject) throw new Error('TELEGRAM_IDENTITY_CLAIM_INVALID');
  const identity = linkedCustomerId
    ? (await getRepo().linkVerifiedSupabaseAndProvider({ customerId: linkedCustomerId, subject: auth.user.id, email: auth.user.email || null, providerSubject: telegramSubject! })).supabase
    : (await getRepo().provisionSupabaseIdentityWithProvider({ subject: auth.user.id, email: auth.user.email || null, verified: Boolean(auth.user.email_confirmed_at), ...(telegramSubject ? { provider: 'TELEGRAM_OIDC' as const, providerSubject: telegramSubject } : {}) })).supabase;
  const rawSession = randomBytes(32).toString('base64url'); const csrfToken = randomBytes(32).toString('base64url');
  const ttl = Math.max(60, Number(process.env.CUSTOMER_SESSION_TTL_SECONDS || 3600));
  await getRepo().createSession({ sessionHash: digest(rawSession), customerId: identity.customerId, authSubject: auth.user.id, accessTokenCiphertext: encrypt(auth.access_token), refreshTokenCiphertext: encrypt(auth.refresh_token), csrfTokenHash: digest(csrfToken), expiresAt: new Date(Date.now() + ttl * 1000) });
  response.cookies.set(cookieName(), rawSession, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: ttl });
  response.cookies.set(CSRF_COOKIE, csrfToken, { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: ttl });
  return { customerId: identity.customerId, authSubject: auth.user.id, email: identity.email, csrfToken };
}
export async function getCustomerSession(request: NextRequest | Request): Promise<CustomerSession | null> {
  const cookieHeader = request.headers.get('cookie') || ''; const raw = request instanceof NextRequest ? request.cookies.get(cookieName())?.value : readCookie(cookieHeader, cookieName()); if (!raw) return null;
  const record = await getRepo().getSession(digest(raw)); if (!record || record.revokedAt || record.expiresAt.getTime() <= Date.now()) return null;
  let access = ''; let refresh = ''; try { access = decrypt(record.accessTokenCiphertext); refresh = decrypt(record.refreshTokenCiphertext); } catch { return null; }
  if (record.expiresAt.getTime() - Date.now() < 60_000) { try { const next = await refreshCustomer(refresh); await getRepo().touchSession(digest(raw), new Date(Date.now() + (next.expires_in || 3600) * 1000), encrypt(next.access_token), encrypt(next.refresh_token)); } catch { await getRepo().revokeSession(digest(raw)); return null; } }
  const csrf = request instanceof NextRequest ? request.cookies.get(CSRF_COOKIE)?.value : readCookie(cookieHeader, CSRF_COOKIE); if (!csrf || digest(csrf) !== record.csrfTokenHash) return null;
  void access;
  const identity = await getRepo().getSupabaseIdentity(record.authSubject); if (!identity || identity.customerId !== record.customerId) return null;
  return { customerId: record.customerId, authSubject: record.authSubject, email: identity.email, csrfToken: csrf };
}
function readCookie(header: string, name: string): string | null { for (const part of header.split(';')) { const [key, ...rest] = part.trim().split('='); if (key === name) return rest.join('=') || null; } return null; }
export async function revokeCustomerSession(request: NextRequest | Request, response: NextResponse): Promise<void> { const raw = request instanceof NextRequest ? request.cookies.get(cookieName())?.value : readCookie(request.headers.get('cookie') || '', cookieName()); if (raw) await getRepo().revokeSession(digest(raw)); response.cookies.set(cookieName(), '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 }); response.cookies.set(CSRF_COOKIE, '', { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 }); }
export function assertCustomerCsrf(request: NextRequest): void { const cookie = request.cookies.get(CSRF_COOKIE)?.value; const header = request.headers.get('x-csrf-token'); if (!cookie || !header || cookie !== header) throw new Error('CSRF_INVALID'); }
export function validateCredentials(email: unknown, password: unknown): { email: string; password: string } { if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 320) throw new Error('AUTH_INPUT_INVALID'); if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new Error('AUTH_INPUT_INVALID'); return { email: email.trim().toLowerCase(), password }; }
export function authErrorResponse(error: unknown): { status: number; code: string; message: string } { const code = error instanceof Error ? error.message : 'AUTH_PROVIDER_UNAVAILABLE'; const map: Record<string, [number, string]> = { AUTH_INPUT_INVALID: [400, 'Thông tin đăng nhập không hợp lệ.'], AUTH_STATE_INVALID: [400, 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.'], LINK_CHALLENGE_INVALID: [400, 'Liên kết Telegram không hợp lệ hoặc đã hết hạn.'], LINK_PROOF_INVALID: [403, 'Yêu cầu liên kết Telegram không hợp lệ.'], LINK_PROOF_UNAVAILABLE: [503, 'Liên kết Telegram hiện chưa được cấu hình.'], AUTH_INVALID_CREDENTIALS: [401, 'Email hoặc mật khẩu không đúng.'], AUTH_RATE_LIMITED: [429, 'Vui lòng thử lại sau.'], AUTH_PROVIDER_NOT_CONFIGURED: [503, 'Đăng nhập hiện chưa được cấu hình.'], TELEGRAM_LOGIN_UNAVAILABLE: [503, 'Đăng nhập Telegram hiện chưa khả dụng.'], TELEGRAM_IDENTITY_CLAIM_INVALID: [400, 'Không xác minh được danh tính Telegram.'], ACCOUNT_MERGE_REVIEW_REQUIRED: [409, 'Danh tính đã thuộc tài khoản khác và cần được xem xét.'], CSRF_INVALID: [403, 'Yêu cầu không hợp lệ.'], SESSION_EXPIRED: [401, 'Phiên đăng nhập đã hết hạn.'], AUTH_PROVIDER_MALFORMED_RESPONSE: [502, 'Nhà cung cấp xác thực trả về dữ liệu không hợp lệ.'] }; const [status, message] = map[code] || [503, 'Không thể hoàn tất yêu cầu xác thực.']; return { status, code, message }; }

export async function beginTelegramLogin(nextPath: string, customerId?: string | null): Promise<string> {
  if (process.env.CUSTOMER_TELEGRAM_OIDC_ENABLED !== 'true') throw new Error('TELEGRAM_LOGIN_UNAVAILABLE');
  const authorizationUrl = env('CUSTOMER_TELEGRAM_OIDC_AUTHORIZATION_URL'); const clientId = env('CUSTOMER_TELEGRAM_OIDC_CLIENT_ID'); const redirectUri = env('CUSTOMER_TELEGRAM_OIDC_REDIRECT_URI');
  if (!authorizationUrl || !clientId || !redirectUri) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  const state = randomBytes(32).toString('base64url'); const verifier = randomBytes(48).toString('base64url'); const nonce = randomBytes(32).toString('base64url');
  await getRepo().createAuthState({ stateHash: digest(state), provider: 'TELEGRAM_OIDC', codeVerifierCiphertext: encrypt(verifier), nonceHash: digest(nonce), customerId: customerId ?? null, nextPath: safeCustomerRedirect(nextPath), expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  const challenge = createHash('sha256').update(verifier).digest('base64url'); const url = new URL(authorizationUrl); url.searchParams.set('response_type', 'code'); url.searchParams.set('client_id', clientId); url.searchParams.set('redirect_uri', redirectUri); url.searchParams.set('scope', 'openid profile email'); url.searchParams.set('state', state); url.searchParams.set('nonce', nonce); url.searchParams.set('code_challenge', challenge); url.searchParams.set('code_challenge_method', 'S256'); return url.toString();
}

export async function createTelegramBotLink(request: NextRequest): Promise<{ token: string; expiresAt: string }> {
  const session = await getCustomerSession(request);
  if (!session) throw new Error('SESSION_EXPIRED');
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await getRepo().createBotLinkChallenge({ tokenHash: digest(token), customerId: session.customerId, expiresAt });
  return { token, expiresAt: expiresAt.toISOString() };
}

export async function confirmTelegramBotLink(token: string, telegramUserId: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token) || !/^\d{1,30}$/.test(telegramUserId)) throw new Error('LINK_CHALLENGE_INVALID');
  await getRepo().confirmBotLink(digest(token), telegramUserId);
}

export function assertBotLinkProof(request: Request, token: unknown, telegramUserId: unknown): asserts token is string {
  if (typeof token !== 'string' || typeof telegramUserId !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token) || !/^\d{1,30}$/.test(telegramUserId)) {
    throw new Error('LINK_CHALLENGE_INVALID');
  }
  const secret = env('CUSTOMER_BOT_LINK_CONFIRM_SECRET');
  if (!secret || secret.length < 32) throw new Error('LINK_PROOF_UNAVAILABLE');
  const supplied = request.headers.get('x-customer-bot-link-proof') || '';
  const expected = createHmac('sha256', secret).update(`${token}.${telegramUserId}`).digest('hex');
  const suppliedBytes = Buffer.from(supplied, 'hex');
  const expectedBytes = Buffer.from(expected, 'hex');
  if (suppliedBytes.length !== expectedBytes.length || !timingSafeEqual(suppliedBytes, expectedBytes)) throw new Error('LINK_PROOF_INVALID');
}

export async function completeTelegramLogin(stateValue: string, code: string, response: NextResponse): Promise<string> {
  if (!stateValue || !code) throw new Error('AUTH_STATE_INVALID'); const stored = await getRepo().consumeAuthState(digest(stateValue)); if (!stored || stored.provider !== 'TELEGRAM_OIDC' || !stored.codeVerifierCiphertext) throw new Error('AUTH_STATE_INVALID');
  // Supabase Auth's browser PKCE callback produces a short-lived exchange
  // code; it is redeemed with the PKCE grant, not the provider's raw
  // authorization-code grant.
  const tokenResponse = await supabase('/auth/v1/token?grant_type=pkce', { method: 'POST', body: JSON.stringify({ auth_code: code, code_verifier: decrypt(stored.codeVerifierCiphertext) }) });
  if (!tokenResponse.ok) throw new Error('AUTH_PROVIDER_UNAVAILABLE'); const auth = await tokenResponse.json() as SupabaseSession;
  if (!auth.access_token || !auth.refresh_token || !auth.user?.id) throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  // Supabase validates state, PKCE and the provider nonce during the code exchange.
  // Require an identity claim from the trusted response before accepting a link.
  const claim = auth.user.identities?.find((item) => item.provider === 'telegram' || item.provider === 'custom:telegram');
  const subject = claim?.identity_data?.sub || claim?.identity_data?.id;
  if (!subject || !stored.nonceHash) throw new Error('TELEGRAM_IDENTITY_CLAIM_INVALID');
  const returnedNonce = claim?.identity_data?.nonce;
  assertTelegramNonce(stored.nonceHash, returnedNonce);
  await createCustomerSession(response, auth, stored.customerId); return stored.nextPath;
}

export async function completeRecovery(stateValue: string, code: string, response: NextResponse): Promise<string> {
  const stored = await getRepo().consumeAuthState(digest(stateValue)); if (!stored || stored.provider !== 'RECOVERY' || !stored.codeVerifierCiphertext) throw new Error('AUTH_STATE_INVALID');
  const tokenResponse = await supabase('/auth/v1/token?grant_type=pkce', { method: 'POST', body: JSON.stringify({ auth_code: code, code_verifier: decrypt(stored.codeVerifierCiphertext) }) });
  if (!tokenResponse.ok) throw new Error('AUTH_PROVIDER_UNAVAILABLE'); const auth = await tokenResponse.json() as SupabaseSession; if (!auth.access_token || !auth.refresh_token || !auth.user?.id) throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE'); await createCustomerSession(response, auth); return stored.nextPath;
}

export async function completeSignup(stateValue: string, code: string, response: NextResponse): Promise<string> {
  const stored = await getRepo().consumeAuthState(digest(stateValue));
  if (!stored || stored.provider !== 'SIGNUP' || !stored.codeVerifierCiphertext) throw new Error('AUTH_STATE_INVALID');
  const tokenResponse = await supabase('/auth/v1/token?grant_type=pkce', { method: 'POST', body: JSON.stringify({ auth_code: code, code_verifier: decrypt(stored.codeVerifierCiphertext) }) });
  if (!tokenResponse.ok) throw new Error('AUTH_PROVIDER_UNAVAILABLE');
  const auth = await tokenResponse.json() as SupabaseSession;
  if (!auth.access_token || !auth.refresh_token || !auth.user?.id) throw new Error('AUTH_PROVIDER_MALFORMED_RESPONSE');
  await createCustomerSession(response, auth);
  return stored.nextPath;
}

export async function resetPasswordForSession(request: NextRequest, password: string): Promise<void> {
  const raw = request.cookies.get(cookieName())?.value; if (!raw) throw new Error('SESSION_EXPIRED');
  const record = await getRepo().getSession(digest(raw)); if (!record || record.revokedAt || record.expiresAt.getTime() <= Date.now()) throw new Error('SESSION_EXPIRED');
  const accessToken = decrypt(record.accessTokenCiphertext); const response = await supabase('/auth/v1/user', { method: 'PUT', headers: { authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ password }) }); if (!response.ok) throw genericAuthError(response.status);
}
