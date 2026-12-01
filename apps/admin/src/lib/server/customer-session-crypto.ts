import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { isIP } from 'node:net';
import { NextRequest, NextResponse } from 'next/server';
import { customerAuthEnv } from './customer-auth-errors';

export const PROD_SESSION_COOKIE = '__Host-customer_auth';
export const LOCAL_SESSION_COOKIE = 'customer_auth_session';
export const CSRF_COOKIE = 'customer_auth_csrf';
export const TELEGRAM_PKCE_COOKIE = 'customer_telegram_pkce';
export const GOOGLE_PKCE_COOKIE = 'customer_google_pkce';

const AUTH_RATE_WINDOW_MS = 60_000;
const AUTH_RATE_LIMIT = 12;
const MAX_RATE_BUCKETS = 4096;
type RateBucket = { startedAt: number; count: number };
const rateBuckets = new Map<string, RateBucket>();

function encryptionKey(): Buffer {
  const value = customerAuthEnv('CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64');
  if (value) {
    const key = Buffer.from(value, /^[0-9a-f]{64}$/i.test(value) ? 'hex' : 'base64');
    if (key.length === 32) return key;
    throw new Error('CUSTOMER_SESSION_KEY_INVALID');
  }
  if (process.env.NODE_ENV !== 'production')
    return Buffer.from('sumistore_customer_session_key!!', 'utf8');
  throw new Error('CUSTOMER_SESSION_KEY_INVALID');
}

export function digestAuthToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function pkceS256Challenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function encryptAuthSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString('base64url')).join('.');
}

export function decryptAuthSecret(value: string): string {
  const [ivRaw, tagRaw, bodyRaw] = value.split('.');
  if (!ivRaw || !tagRaw || !bodyRaw) throw new Error('SESSION_INVALID');
  const iv = Buffer.from(ivRaw, 'base64url');
  const tag = Buffer.from(tagRaw, 'base64url');
  if (iv.length !== 12 || tag.length !== 16) throw new Error('SESSION_INVALID');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(Buffer.from(bodyRaw, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export function isSecureCookie(): boolean {
  return process.env.NODE_ENV === 'production' && process.env.APP_ENV !== 'development';
}

export function sessionCookieName(): string {
  return isSecureCookie() ? PROD_SESSION_COOKIE : LOCAL_SESSION_COOKIE;
}

export function readCookieHeader(header: string, name: string): string | null {
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=') || null;
  }
  return null;
}

export function readSessionCookie(request: NextRequest | Request): string | null {
  const name = sessionCookieName();
  return request instanceof NextRequest
    ? request.cookies.get(name)?.value ?? null
    : readCookieHeader(request.headers.get('cookie') || '', name);
}

/** Sets or clears a SameSite=Lax customer auth cookie with uniform security attributes. */
export function writeAuthCookie(
  response: NextResponse,
  name: string,
  value: string,
  options: { httpOnly: boolean; maxAge: number },
): void {
  response.cookies.set(name, value, {
    httpOnly: options.httpOnly,
    secure: isSecureCookie(),
    sameSite: 'lax',
    path: '/',
    maxAge: options.maxAge,
  });
}

/** Resolves verified client IP only from an explicitly configured trusted proxy hop suffix. */
export function trustedClientIp(request: Request): string | null {
  const hops = Number(customerAuthEnv('CUSTOMER_AUTH_TRUSTED_PROXY_HOPS') ?? 0);
  const forwarded = request.headers
    .get('x-forwarded-for')
    ?.split(',')
    .map((ip) => ip.trim());
  const candidate =
    Number.isInteger(hops) && hops > 0 && hops <= 10 && forwarded
      ? forwarded[forwarded.length - hops]
      : undefined;
  return candidate && isIP(candidate) ? candidate.toLowerCase() : null;
}

export function customerRateLimitKey(request: Request, action: string): string {
  // Request has no authenticated socket address. Only trust an explicitly
  // configured suffix of the proxy chain; by default all callers share a
  // conservative bucket instead of trusting client-supplied IP headers.
  const address = trustedClientIp(request) ?? 'unknown';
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
    if (!current && rateBuckets.size >= MAX_RATE_BUCKETS) throw new Error('AUTH_RATE_LIMITED');
    rateBuckets.set(key, { startedAt: now, count: 1 });
    return;
  }
  current.count += 1;
  if (current.count > limit) throw new Error('AUTH_RATE_LIMITED');
}
