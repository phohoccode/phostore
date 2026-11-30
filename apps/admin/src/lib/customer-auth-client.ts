import {
  customerOrdersQueryCache,
  customerPurchasesQueryCache,
  checkoutPaymentCache,
} from './query-cache';

export interface CustomerSessionData {
  authenticated: boolean;
  customerId?: string;
  email?: string | null;
  csrfToken?: string;
  linkedProviders?: string[];
  hasPassword?: boolean;
}

export interface CustomerAuthErrorPayload {
  code: string;
  message: string;
}

export class CustomerAuthError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'CustomerAuthError';
  }
}

/**
 * Extract CSRF token from customer_auth_csrf cookie in browser
 */
export function getCustomerCsrfToken(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)customer_auth_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const code = json?.error?.code || 'AUTH_PROVIDER_UNAVAILABLE';
    const message = json?.error?.message || 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.';
    throw new CustomerAuthError(code, message, res.status);
  }
  return json?.data as T;
}

/**
 * Ensure CSRF token is available, checking cookie first, then session endpoint.
 */
async function resolveCsrfToken(provided?: string | null): Promise<string> {
  if (provided) return provided;
  const fromCookie = getCustomerCsrfToken();
  if (fromCookie) return fromCookie;
  const session = await fetchCustomerSession();
  if (session.csrfToken) return session.csrfToken;
  throw new CustomerAuthError(
    'CSRF_INVALID',
    'Phiên đăng nhập chưa được xác thực hoặc đã hết hạn. Vui lòng tải lại trang và thử lại.',
    403,
  );
}

interface CachedCustomerSession {
  data: CustomerSessionData;
  timestamp: number;
}

let inFlightSessionPromise: Promise<CustomerSessionData> | null = null;
let memoryCachedSession: CachedCustomerSession | null = null;
const CUSTOMER_SESSION_STALE_MS = 15_000;
let authGeneration = 0;

export function getCustomerAuthGeneration(): number {
  return authGeneration;
}

export function invalidateCustomerSessionCache(): void {
  authGeneration += 1;
  memoryCachedSession = null;
  inFlightSessionPromise = null;
  customerOrdersQueryCache.clear();
  customerPurchasesQueryCache.clear();
  checkoutPaymentCache.clear();
}

export function setCustomerSessionCache(data: CustomerSessionData): void {
  const previous = memoryCachedSession?.data;
  if (
    previous &&
    (previous.customerId !== data.customerId || previous.csrfToken !== data.csrfToken)
  ) {
    invalidateCustomerSessionCache();
  }
  memoryCachedSession = {
    data,
    timestamp: Date.now(),
  };
}

export function getCachedCustomerSession(): CustomerSessionData | null {
  if (!memoryCachedSession) return null;
  if (Date.now() - memoryCachedSession.timestamp > CUSTOMER_SESSION_STALE_MS) {
    return null;
  }
  return memoryCachedSession.data;
}

export interface FetchCustomerSessionOptions {
  force?: boolean;
  signal?: AbortSignal;
}

/**
 * GET /api/customer/auth/session
 */
export async function fetchCustomerSession(
  options?: FetchCustomerSessionOptions,
): Promise<CustomerSessionData> {
  const force = options?.force === true;

  // 1. Return fresh cached session if not forced and within stale window
  if (
    !force &&
    memoryCachedSession &&
    Date.now() - memoryCachedSession.timestamp < CUSTOMER_SESSION_STALE_MS
  ) {
    return memoryCachedSession.data;
  }

  // Force bypasses cached data, never an already running validation.
  if (inFlightSessionPromise) {
    return inFlightSessionPromise;
  }

  const generation = authGeneration;
  async function executeFetch(): Promise<CustomerSessionData> {
    try {
      const res = await fetch('/api/customer/auth/session', {
        method: 'GET',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
        },
        cache: 'no-store',
        signal: options?.signal,
      });
      const data = await handleResponse<CustomerSessionData>(res);
      if (generation !== authGeneration) throw new DOMException('Session changed', 'AbortError');
      setCustomerSessionCache(data);
      return data;
    } catch (err) {
      if (generation !== authGeneration) throw new DOMException('Session changed', 'AbortError');
      if (err instanceof CustomerAuthError) {
        if (generation === authGeneration && (err.status === 401 || err.status === 403)) {
          setCustomerSessionCache({ authenticated: false });
        }
        throw err;
      }
      throw err;
    } finally {
      if (inFlightSessionPromise === promise) inFlightSessionPromise = null;
    }
  }

  const promise = Promise.resolve().then(executeFetch);
  inFlightSessionPromise = promise;
  return promise;
}

/**
 * POST /api/customer/auth/login
 */
export async function loginCustomer(input: {
  email: string;
  password: string;
  next?: string;
}): Promise<{ authenticated: boolean; next: string }> {
  invalidateCustomerSessionCache();
  const res = await fetch('/api/customer/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      next: input.next,
    }),
  });
  const result = await handleResponse<{ authenticated: boolean; next: string }>(res);
  invalidateCustomerSessionCache();
  return result;
}

/**
 * POST /api/customer/auth/register
 */
export async function registerCustomer(input: {
  email: string;
  password: string;
}): Promise<{ authenticated: boolean; pendingVerification: boolean }> {
  invalidateCustomerSessionCache();
  const res = await fetch('/api/customer/auth/register', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: input.email.trim().toLowerCase(),
      password: input.password,
    }),
  });
  return handleResponse<{ authenticated: boolean; pendingVerification: boolean }>(res);
}

/**
 * POST /api/customer/auth/logout
 */
export async function logoutCustomer(csrfToken?: string | null): Promise<{ success: boolean }> {
  invalidateCustomerSessionCache();
  try {
    const csrf = await resolveCsrfToken(csrfToken);
    const res = await fetch('/api/customer/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': csrf,
        Accept: 'application/json',
      },
    });
    return await handleResponse<{ success: boolean }>(res);
  } finally {
    invalidateCustomerSessionCache();
  }
}

/**
 * POST /api/customer/auth/forgot-password
 */
export async function requestForgotPassword(email: string): Promise<{ accepted: boolean }> {
  const res = await fetch('/api/customer/auth/forgot-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
    }),
  });
  return handleResponse<{ accepted: boolean }>(res);
}

/**
 * POST /api/customer/auth/resend-confirmation
 */
export async function resendConfirmationEmail(email: string): Promise<{ accepted: boolean }> {
  const res = await fetch('/api/customer/auth/resend-confirmation', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
    }),
  });
  return handleResponse<{ accepted: boolean }>(res);
}

/**
 * POST /api/customer/auth/reset-password
 */
export async function resetCustomerPassword(
  password: string,
  csrfToken?: string | null,
): Promise<{ success: boolean }> {
  const csrf = await resolveCsrfToken(csrfToken);
  const res = await fetch('/api/customer/auth/reset-password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'x-csrf-token': csrf,
      Accept: 'application/json',
    },
    body: JSON.stringify({ password }),
  });
  return handleResponse<{ success: boolean }>(res);
}

/**
 * GET /api/customer/auth/telegram/start?next=...&mode=...
 */
export async function getTelegramAuthStart(options?: {
  mode?: 'login' | 'link';
  next?: string;
  probe?: boolean;
}): Promise<{ available: boolean }> {
  const params = new URLSearchParams();
  if (options?.mode === 'link') params.set('mode', 'link');
  if (options?.next) params.set('next', options.next);
  if (options?.probe) params.set('probe', '1');

  const qs = params.toString();
  const url = `/api/customer/auth/telegram/start${qs ? `?${qs}` : ''}`;

  const res = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
    cache: 'no-store',
  });
  return handleResponse<{ available: boolean }>(res);
}

/**
 * GET /api/customer/auth/google/start?next=...
 * The endpoint performs the Supabase-native Google redirect and owns the
 * short-lived PKCE cookie. The browser must navigate to the returned route.
 */
export async function getGoogleAuthStart(options?: {
  next?: string;
  probe?: boolean;
}): Promise<{ available: boolean }> {
  const params = new URLSearchParams();
  if (options?.next) params.set('next', options.next);
  if (options?.probe) params.set('probe', '1');
  const qs = params.toString();
  const res = await fetch(`/api/customer/auth/google/start${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  return handleResponse<{ available: boolean }>(res);
}

export function buildGoogleAuthStartUrl(next = '/account'): string {
  const params = new URLSearchParams({ next });
  return `/api/customer/auth/google/start?${params.toString()}`;
}

export function buildTelegramAuthStartUrl(options?: {
  mode?: 'login' | 'link';
  next?: string;
}): string {
  const params = new URLSearchParams();
  if (options?.mode === 'link') params.set('mode', 'link');
  if (options?.next) params.set('next', options.next);
  const qs = params.toString();
  return `/api/customer/auth/telegram/start${qs ? `?${qs}` : ''}`;
}

/**
 * POST /api/customer/auth/telegram/link
 */
export async function createTelegramBotLink(
  csrfToken?: string | null,
): Promise<{ botStartPayload: string; expiresAt: string; botUsername: string }> {
  const csrf = await resolveCsrfToken(csrfToken);
  const res = await fetch('/api/customer/auth/telegram/link', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'x-csrf-token': csrf,
      Accept: 'application/json',
    },
  });
  return handleResponse<{ botStartPayload: string; expiresAt: string; botUsername: string }>(res);
}
