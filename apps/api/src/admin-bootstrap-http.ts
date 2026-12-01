import type { AppEnv } from '@sumistore/config';
import type { Pool } from 'pg';

export type BootstrapStatus =
  | 'CREATED'
  | 'EXISTS_VERIFIED'
  | 'RECONCILED'
  | 'SKIPPED'
  | 'BLOCKED'
  | 'ERROR';

export type BootstrapResult = {
  status: BootstrapStatus;
  code: string;
  subject?: string;
  email?: string;
};

export type AuthUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  banned_until?: string | null;
  app_metadata?: Record<string, unknown>;
};

export type BootstrapOptions = {
  env: AppEnv;
  pool: Pool;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

export type BootstrapConfig = {
  email: string;
  password: string;
  instanceId: string;
  supabaseUrl: URL;
  key: string;
  timeoutMs: number;
  allowlist: string;
};

const MARKER_KEY = 'sumistore_bootstrap_instance_id';
const EMAIL_MARKER_KEY = 'sumistore_bootstrap_email';
const ROLE_MARKER_KEY = 'sumistore_bootstrap_role';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_TIMEOUT_MS = 5000;

export class BootstrapBlocked extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export class AuthRequestFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export function maskedEmail(email: string): string {
  const at = email.indexOf('@');
  return at > 0 ? `${email.slice(0, 1)}***${email.slice(at)}` : '***';
}

export function maskedSubject(subject: string): string {
  return `${subject.slice(0, 8)}…${subject.slice(-4)}`;
}

function isPlaceholder(value: string): boolean {
  return /^(replace_me|change_me|placeholder|example|password|secret)(?:$|[_-])/i.test(value);
}

export function allowlisted(subject: string, allowlist: string): boolean {
  const values = allowlist
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return values.length === 0 || values.includes(subject);
}

function authKey(env: AppEnv): string {
  const key = [env.SUPABASE_SECRET_KEY, env.SUPABASE_SERVICE_ROLE_KEY].find(
    (candidate) => candidate && !isPlaceholder(candidate),
  );
  if (!key || isPlaceholder(key)) throw new BootstrapBlocked('AUTH_ADMIN_KEY_INVALID');
  return key;
}

export function validateBootstrapConfig(env: AppEnv): BootstrapConfig {
  if (!env.ADMIN_BOOTSTRAP_ENABLED) throw new BootstrapBlocked('BOOTSTRAP_DISABLED');
  const email = env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const password = env.ADMIN_BOOTSTRAP_PASSWORD ?? '';
  const instanceId = env.ADMIN_BOOTSTRAP_INSTANCE_ID?.trim() ?? '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new BootstrapBlocked('BOOTSTRAP_EMAIL_INVALID');
  if (
    password.length < 16 ||
    isPlaceholder(password) ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  )
    throw new BootstrapBlocked('BOOTSTRAP_PASSWORD_INVALID');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,127}$/.test(instanceId))
    throw new BootstrapBlocked('BOOTSTRAP_INSTANCE_ID_INVALID');
  let supabaseUrl: URL;
  try {
    supabaseUrl = new URL(env.SUPABASE_URL ?? '');
  } catch {
    throw new BootstrapBlocked('SUPABASE_URL_INVALID');
  }
  if (supabaseUrl.protocol !== 'https:' || !supabaseUrl.hostname.endsWith('.supabase.co'))
    throw new BootstrapBlocked('SUPABASE_URL_INVALID');
  return {
    email,
    password,
    instanceId,
    supabaseUrl,
    key: authKey(env),
    timeoutMs: env.ADMIN_BOOTSTRAP_TIMEOUT_MS || DEFAULT_TIMEOUT_MS,
    allowlist: env.ADMIN_AUTH_SUBJECT_ALLOWLIST,
  };
}

function userFromUnknown(value: unknown): AuthUser | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !UUID_PATTERN.test(candidate.id)) return null;
  const user: AuthUser = {
    id: candidate.id,
    email_confirmed_at:
      typeof candidate.email_confirmed_at === 'string' ? candidate.email_confirmed_at : null,
    banned_until: typeof candidate.banned_until === 'string' ? candidate.banned_until : null,
    app_metadata:
      candidate.app_metadata && typeof candidate.app_metadata === 'object'
        ? (candidate.app_metadata as Record<string, unknown>)
        : {},
  };
  if (typeof candidate.email === 'string') user.email = candidate.email;
  return user;
}

export function markerMatches(user: AuthUser, email: string, instanceId: string): boolean {
  return (
    user.email?.trim().toLowerCase() === email &&
    user.app_metadata?.[MARKER_KEY] === instanceId &&
    user.app_metadata?.[EMAIL_MARKER_KEY] === email &&
    user.app_metadata?.[ROLE_MARKER_KEY] === 'OWNER'
  );
}

export function activeBan(user: AuthUser): boolean {
  if (!user.banned_until) return false;
  const timestamp = Date.parse(user.banned_until);
  return Number.isFinite(timestamp) && timestamp > Date.now();
}

async function requestAdmin(
  config: BootstrapConfig,
  path: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<unknown> {
  const url = new URL(`/auth/v1/admin${path}`, config.supabaseUrl.origin);
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      const response = await fetchImpl(url, {
        ...init,
        redirect: 'error',
        signal: controller.signal,
        headers: {
          apikey: config.key,
          authorization: `Bearer ${config.key}`,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(init.headers ?? {}),
        },
      });
      const body = await response.text();
      if (body.length > 1_000_000) throw new AuthRequestFailure('AUTH_ADMIN_RESPONSE_TOO_LARGE');
      let parsed: unknown = undefined;
      if (body) {
        try {
          parsed = JSON.parse(body);
        } catch {
          throw new AuthRequestFailure('AUTH_ADMIN_RESPONSE_INVALID');
        }
      }
      if (response.ok) return parsed;
      if (response.status >= 500 || response.status === 429) {
        lastError = new AuthRequestFailure('AUTH_ADMIN_TEMPORARY_FAILURE');
      } else if (response.status === 409 || response.status === 422) {
        throw new AuthRequestFailure('AUTH_ADMIN_DUPLICATE_OR_REJECTED');
      } else {
        throw new AuthRequestFailure('AUTH_ADMIN_REQUEST_REJECTED');
      }
    } catch (error) {
      lastError = error;
      if (
        error instanceof AuthRequestFailure &&
        (error.code === 'AUTH_ADMIN_REQUEST_REJECTED' ||
          error.code === 'AUTH_ADMIN_DUPLICATE_OR_REJECTED')
      )
        throw error;
    } finally {
      clearTimeout(timer);
    }
    if (attempt < 2) await sleep(attempt === 0 ? 100 : 250);
  }
  if (lastError instanceof AuthRequestFailure) throw lastError;
  throw new AuthRequestFailure('AUTH_ADMIN_NETWORK_FAILURE');
}

export async function listBootstrapUsers(
  config: BootstrapConfig,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<AuthUser[]> {
  const users: AuthUser[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const value = await requestAdmin(
      config,
      `/users?page=${page}&per_page=1000`,
      { method: 'GET' },
      fetchImpl,
      sleep,
    );
    const raw = Array.isArray(value)
      ? value
      : value && typeof value === 'object' && Array.isArray((value as { users?: unknown }).users)
        ? (value as { users: unknown[] }).users
        : null;
    if (!raw) throw new AuthRequestFailure('AUTH_ADMIN_USERS_RESPONSE_INVALID');
    const pageUsers = raw.map(userFromUnknown).filter((user): user is AuthUser => user !== null);
    users.push(...pageUsers);
    if (pageUsers.length < 1000) break;
  }
  return users;
}

export async function createBootstrapUser(
  config: BootstrapConfig,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<AuthUser> {
  const value = await requestAdmin(
    config,
    '/users',
    {
      method: 'POST',
      body: JSON.stringify({
        email: config.email,
        password: config.password,
        email_confirm: true,
        app_metadata: {
          [MARKER_KEY]: config.instanceId,
          [EMAIL_MARKER_KEY]: config.email,
          [ROLE_MARKER_KEY]: 'OWNER',
        },
      }),
    },
    fetchImpl,
    sleep,
  );
  const user = userFromUnknown(value);
  if (!user || !markerMatches(user, config.email, config.instanceId))
    throw new BootstrapBlocked('AUTH_ADMIN_MARKER_UNVERIFIED');
  return user;
}
