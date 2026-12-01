import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { CustomerAuthStateProvider } from '@sumistore/database/customer-auth';
import {
  codeExchangeError,
  customerAuthEnv,
  genericAuthError,
  parseSupabaseSession,
  safeCustomerRedirect,
  supabaseAuthFetch,
  type SupabaseSession,
} from './customer-auth-errors';
import {
  GOOGLE_PKCE_COOKIE,
  TELEGRAM_PKCE_COOKIE,
  decryptAuthSecret,
  digestAuthToken,
  encryptAuthSecret,
  pkceS256Challenge,
  readSessionCookie,
  writeAuthCookie,
} from './customer-session-crypto';
import {
  createCustomerSession,
  getCustomerAuthRepo,
  getCustomerSession,
} from './customer-session-store';

async function createPkceRedirectChallenge(options: {
  provider: Extract<CustomerAuthStateProvider, 'SIGNUP' | 'RECOVERY'>;
  callbackProvider: 'signup' | 'recovery';
  nextPath: string;
  redirectTo: string;
  ttlMs: number;
}): Promise<{ callbackUrl: string; challenge: string }> {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const callback = new URL(options.redirectTo);
  callback.searchParams.set('state', state);
  callback.searchParams.set('provider', options.callbackProvider);
  await getCustomerAuthRepo().createAuthState({
    stateHash: digestAuthToken(state),
    provider: options.provider,
    codeVerifierCiphertext: encryptAuthSecret(verifier),
    nonceHash: null,
    nextPath: options.nextPath,
    expiresAt: new Date(Date.now() + options.ttlMs),
  });
  return { callbackUrl: callback.toString(), challenge: pkceS256Challenge(verifier) };
}

export async function registerCustomer(
  email: string,
  password: string,
  redirectTo: string,
): Promise<{ session: SupabaseSession | null; pendingVerification: boolean }> {
  const { callbackUrl, challenge } = await createPkceRedirectChallenge({
    provider: 'SIGNUP',
    callbackProvider: 'signup',
    nextPath: '/account',
    redirectTo,
    ttlMs: 24 * 60 * 60 * 1000,
  });
  const response = await supabaseAuthFetch(
    `/auth/v1/signup?redirect_to=${encodeURIComponent(callbackUrl)}`,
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
  const response = await supabaseAuthFetch('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw genericAuthError(response.status);
  return parseSupabaseSession(await response.json());
}

export async function requestPasswordReset(email: string, redirectTo: string): Promise<void> {
  const { callbackUrl, challenge } = await createPkceRedirectChallenge({
    provider: 'RECOVERY',
    callbackProvider: 'recovery',
    nextPath: '/reset-password',
    redirectTo,
    ttlMs: 15 * 60 * 1000,
  });
  // Supabase's recovery link is exchanged with the PKCE verifier in the
  // callback. The challenge must be sent with the recovery request so the
  // verifier we retain server-side is actually bound to the issued code.
  const response = await supabaseAuthFetch(
    `/auth/v1/recover?redirect_to=${encodeURIComponent(callbackUrl)}`,
    {
      method: 'POST',
      body: JSON.stringify({ email, code_challenge: challenge, code_challenge_method: 'S256' }),
    },
  );
  if (!response.ok && response.status !== 429) throw genericAuthError(response.status);
}

export async function resendConfirmation(email: string, redirectTo: string): Promise<void> {
  const { callbackUrl, challenge } = await createPkceRedirectChallenge({
    provider: 'SIGNUP',
    callbackProvider: 'signup',
    nextPath: '/account',
    redirectTo,
    ttlMs: 24 * 60 * 60 * 1000,
  });
  const response = await supabaseAuthFetch(
    `/auth/v1/resend?redirect_to=${encodeURIComponent(callbackUrl)}`,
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

function beginOidcAuthorize(options: {
  enabledEnv: string;
  unavailableError: string;
  provider: 'custom:telegram' | 'google';
  nextPath: string;
  linkMode?: boolean;
}): { url: string; verifier: string } {
  if (process.env[options.enabledEnv] !== 'true') throw new Error(options.unavailableError);
  const base = customerAuthEnv('SUPABASE_URL') || customerAuthEnv('NEXT_PUBLIC_SUPABASE_URL');
  const appBase = customerAuthEnv('CUSTOMER_WEB_BASE_URL');
  if (!base || !appBase) throw new Error('AUTH_PROVIDER_NOT_CONFIGURED');
  const redirectTo = new URL('/auth/callback', appBase);
  redirectTo.searchParams.set('next', safeCustomerRedirect(options.nextPath));
  // Keep provider explicit through the Supabase broker callback so stale cookies cannot misclassify returns.
  redirectTo.searchParams.set('provider', options.provider);
  if (options.linkMode) redirectTo.searchParams.set('mode', 'link');
  const verifier = randomBytes(48).toString('base64url');
  const url = new URL(`${base.replace(/\/$/, '')}/auth/v1/authorize`);
  url.searchParams.set('provider', options.provider);
  url.searchParams.set('redirect_to', redirectTo.toString());
  url.searchParams.set('code_challenge', pkceS256Challenge(verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  return { url: url.toString(), verifier };
}

export async function beginTelegramLogin(
  nextPath: string,
  customerId?: string | null,
): Promise<{ url: string; verifier: string }> {
  return beginOidcAuthorize({
    enabledEnv: 'CUSTOMER_TELEGRAM_OIDC_ENABLED',
    unavailableError: 'TELEGRAM_LOGIN_UNAVAILABLE',
    provider: 'custom:telegram',
    nextPath,
    linkMode: Boolean(customerId),
  });
}

export async function beginGoogleLogin(
  nextPath: string,
): Promise<{ url: string; verifier: string }> {
  return beginOidcAuthorize({
    enabledEnv: 'CUSTOMER_GOOGLE_OIDC_ENABLED',
    unavailableError: 'GOOGLE_LOGIN_UNAVAILABLE',
    provider: 'google',
    nextPath,
  });
}

export function customerOAuthCookieName(
  provider: 'GOOGLE' | 'TELEGRAM_OIDC',
  appState: string,
): string {
  if (!/^[A-Za-z0-9_-]{43}$/.test(appState)) throw new Error('AUTH_STATE_INVALID');
  return `${provider === 'GOOGLE' ? GOOGLE_PKCE_COOKIE : TELEGRAM_PKCE_COOKIE}_${appState}`;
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
  const raw = readSessionCookie(request);
  if (customerId && !raw) throw new Error('SESSION_EXPIRED');
  await getCustomerAuthRepo().createAuthState({
    stateHash: digestAuthToken(appState),
    provider,
    codeVerifierCiphertext: encryptAuthSecret(start.verifier),
    nonceHash: null,
    customerId,
    sessionHash: raw ? digestAuthToken(raw) : null,
    nextPath: safeCustomerRedirect(nextPath),
    expiresAt: new Date(Date.now() + 600_000),
  });
  const url = new URL(start.url);
  const callback = new URL(url.searchParams.get('redirect_to')!);
  callback.searchParams.set('app_state', appState);
  url.searchParams.set('redirect_to', callback.toString());
  return { url: url.toString(), cookieName: customerOAuthCookieName(provider, appState) };
}

export async function consumeCustomerOAuthCallback(
  request: Request,
  appState: string,
  provider: 'GOOGLE' | 'TELEGRAM_OIDC',
  verifier: string | null,
): Promise<{ nextPath: string; customerId: string | null }> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(appState) || !verifier) throw new Error('AUTH_STATE_INVALID');
  const transaction = await getCustomerAuthRepo().consumeAuthState(digestAuthToken(appState));
  if (!transaction || transaction.provider !== provider || !transaction.codeVerifierCiphertext)
    throw new Error('AUTH_STATE_INVALID');
  const expected = Buffer.from(decryptAuthSecret(transaction.codeVerifierCiphertext));
  const supplied = Buffer.from(verifier);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied))
    throw new Error('AUTH_STATE_INVALID');
  const raw = readSessionCookie(request);
  if (transaction.sessionHash && (!raw || digestAuthToken(raw) !== transaction.sessionHash))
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
  const botUsername = customerAuthEnv('NEXT_PUBLIC_TELEGRAM_BOT_USERNAME')
    ?.replace(/^@/, '')
    .trim();
  if (!botUsername || !/^[A-Za-z0-9_]{5,32}$/.test(botUsername))
    throw new Error('TELEGRAM_BOT_NOT_CONFIGURED');
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await getCustomerAuthRepo().createBotLinkChallenge({
    tokenHash: digestAuthToken(token),
    customerId: session.customerId,
    expiresAt,
  });
  return { token, expiresAt: expiresAt.toISOString(), botUsername };
}

export async function confirmTelegramBotLink(token: string, telegramUserId: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token) || !/^\d{1,30}$/.test(telegramUserId))
    throw new Error('LINK_CHALLENGE_INVALID');
  await getCustomerAuthRepo().confirmBotLink(digestAuthToken(token), telegramUserId);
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
  const secret = customerAuthEnv('CUSTOMER_BOT_LINK_CONFIRM_SECRET');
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

async function exchangePkceSession(code: string, verifier: string): Promise<SupabaseSession> {
  const tokenResponse = await supabaseAuthFetch('/auth/v1/token?grant_type=pkce', {
    method: 'POST',
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  if (!tokenResponse.ok) throw codeExchangeError(tokenResponse);
  return parseSupabaseSession(await tokenResponse.json());
}

export async function completeTelegramLogin(
  code: string,
  verifier: string | null,
  response: NextResponse,
  nextPath = '/account',
  linkedCustomerId?: string | null,
): Promise<string> {
  if (!code || !verifier || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier))
    throw new Error('AUTH_STATE_INVALID');
  // This code is issued by Supabase after it brokers custom:telegram. A raw
  // Telegram authorization code is never accepted by this callback.
  const auth = await exchangePkceSession(code, verifier);
  const claim = auth.user.identities?.find(
    (item) => item.provider === 'telegram' || item.provider === 'custom:telegram',
  );
  const subject = claim?.identity_data?.sub || claim?.identity_data?.id;
  if (!subject) throw new Error('TELEGRAM_IDENTITY_CLAIM_INVALID');
  writeAuthCookie(response, TELEGRAM_PKCE_COOKIE, '', { httpOnly: true, maxAge: 0 });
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
  const auth = await exchangePkceSession(code, verifier);
  await createCustomerSession(response, auth, null, 'google', false);
  writeAuthCookie(response, GOOGLE_PKCE_COOKIE, '', { httpOnly: true, maxAge: 0 });
  return safeCustomerRedirect(nextPath);
}

async function completeStoredAuthState(
  expectedProvider: Extract<CustomerAuthStateProvider, 'RECOVERY' | 'SIGNUP'>,
  stateValue: string,
  code: string,
  response: NextResponse,
): Promise<string> {
  const stored = await getCustomerAuthRepo().consumeAuthState(digestAuthToken(stateValue));
  if (!stored || stored.provider !== expectedProvider || !stored.codeVerifierCiphertext)
    throw new Error('AUTH_STATE_INVALID');
  const auth = await exchangePkceSession(code, decryptAuthSecret(stored.codeVerifierCiphertext));
  await createCustomerSession(response, auth, null, undefined, true);
  return stored.nextPath;
}

export function completeRecovery(
  stateValue: string,
  code: string,
  response: NextResponse,
): Promise<string> {
  return completeStoredAuthState('RECOVERY', stateValue, code, response);
}

export function completeSignup(
  stateValue: string,
  code: string,
  response: NextResponse,
): Promise<string> {
  return completeStoredAuthState('SIGNUP', stateValue, code, response);
}
