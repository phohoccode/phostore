import type { AppEnv } from '@sumistore/config';
import type { Pool, PoolClient } from 'pg';

export type BootstrapStatus =
  'CREATED' | 'EXISTS_VERIFIED' | 'RECONCILED' | 'SKIPPED' | 'BLOCKED' | 'ERROR';
export type BootstrapResult = {
  status: BootstrapStatus;
  code: string;
  subject?: string;
  email?: string;
};

type AuthUser = {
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

const MARKER_KEY = 'sumistore_bootstrap_instance_id';
const EMAIL_MARKER_KEY = 'sumistore_bootstrap_email';
const ROLE_MARKER_KEY = 'sumistore_bootstrap_role';
const LOCK_KEY = 782013;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_TIMEOUT_MS = 5000;

class BootstrapBlocked extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

class AuthRequestFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function maskedEmail(email: string): string {
  const at = email.indexOf('@');
  return at > 0 ? `${email.slice(0, 1)}***${email.slice(at)}` : '***';
}

function maskedSubject(subject: string): string {
  return `${subject.slice(0, 8)}…${subject.slice(-4)}`;
}

function isPlaceholder(value: string): boolean {
  return /^(replace_me|change_me|placeholder|example|password|secret)(?:$|[_-])/i.test(value);
}

function allowlisted(subject: string, allowlist: string): boolean {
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

function validateConfig(env: AppEnv): {
  email: string;
  password: string;
  instanceId: string;
  supabaseUrl: URL;
  key: string;
  timeoutMs: number;
  allowlist: string;
} {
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

function markerMatches(user: AuthUser, email: string, instanceId: string): boolean {
  return (
    user.email?.trim().toLowerCase() === email &&
    user.app_metadata?.[MARKER_KEY] === instanceId &&
    user.app_metadata?.[EMAIL_MARKER_KEY] === email &&
    user.app_metadata?.[ROLE_MARKER_KEY] === 'OWNER'
  );
}

function activeBan(user: AuthUser): boolean {
  if (!user.banned_until) return false;
  const timestamp = Date.parse(user.banned_until);
  return Number.isFinite(timestamp) && timestamp > Date.now();
}

async function requestAdmin(
  config: ReturnType<typeof validateConfig>,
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

async function listUsers(
  config: ReturnType<typeof validateConfig>,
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

async function createUser(
  config: ReturnType<typeof validateConfig>,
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

type MembershipRow = {
  auth_subject: string;
  role: string;
  active: boolean;
  bootstrap_instance_id: string | null;
  bootstrap_email: string | null;
};

async function ensureMembership(
  client: PoolClient,
  user: AuthUser,
  config: ReturnType<typeof validateConfig>,
  authCreated: boolean,
): Promise<BootstrapResult> {
  if (!allowlisted(user.id, config.allowlist))
    throw new BootstrapBlocked('BOOTSTRAP_SUBJECT_NOT_ALLOWLISTED');
  if (activeBan(user)) throw new BootstrapBlocked('AUTH_USER_BANNED');

  await client.query('BEGIN');
  try {
    const bySubject = await client.query<MembershipRow>(
      `SELECT auth_subject,role,active,bootstrap_instance_id,bootstrap_email
         FROM admin_users WHERE auth_subject=$1 FOR UPDATE`,
      [user.id],
    );
    const byInstance = await client.query<MembershipRow>(
      `SELECT auth_subject,role,active,bootstrap_instance_id,bootstrap_email
         FROM admin_users WHERE bootstrap_instance_id=$1 FOR UPDATE`,
      [config.instanceId],
    );
    const existing = bySubject.rows[0];
    const instanceRow = byInstance.rows[0];
    if (instanceRow && instanceRow.auth_subject !== user.id)
      throw new BootstrapBlocked('BOOTSTRAP_INSTANCE_ALREADY_BOUND');
    if (existing) {
      if (!existing.active || existing.role !== 'OWNER')
        throw new BootstrapBlocked('BOOTSTRAP_MEMBERSHIP_REVOKED_OR_DOWNGRADED');
      if (
        existing.bootstrap_instance_id !== config.instanceId ||
        existing.bootstrap_email !== config.email
      )
        throw new BootstrapBlocked('BOOTSTRAP_MEMBERSHIP_MARKER_MISMATCH');
      await client.query('COMMIT');
      return {
        status: 'EXISTS_VERIFIED',
        code: 'OWNER_MEMBERSHIP_VERIFIED',
        subject: maskedSubject(user.id),
        email: maskedEmail(config.email),
      };
    }
    await client.query(
      `INSERT INTO admin_users(auth_subject,role,active,bootstrap_instance_id,bootstrap_email)
       VALUES($1,'OWNER',true,$2,$3)`,
      [user.id, config.instanceId, config.email],
    );
    await client.query('COMMIT');
    return {
      status: authCreated ? 'CREATED' : 'RECONCILED',
      code: authCreated ? 'OWNER_CREATED' : 'OWNER_MEMBERSHIP_RECONCILED',
      subject: maskedSubject(user.id),
      email: maskedEmail(config.email),
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

async function runBootstrap(options: BootstrapOptions): Promise<BootstrapResult> {
  const config = validateConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const client = await options.pool.connect();
  let locked = false;
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    locked = true;
    const users = await listUsers(config, fetchImpl, sleep);
    const existing = users.find((user) => user.email?.trim().toLowerCase() === config.email);
    let user: AuthUser;
    let authCreated = false;
    if (existing) {
      if (!markerMatches(existing, config.email, config.instanceId))
        throw new BootstrapBlocked('AUTH_USER_EMAIL_COLLISION');
      user = existing;
    } else {
      if (config.allowlist.trim())
        throw new BootstrapBlocked('ALLOWLIST_REQUIRES_EXISTING_BOOTSTRAP_USER');
      try {
        user = await createUser(config, fetchImpl, sleep);
        authCreated = true;
      } catch (error) {
        if (
          !(error instanceof AuthRequestFailure) ||
          error.code !== 'AUTH_ADMIN_DUPLICATE_OR_REJECTED'
        )
          throw error;
        const afterDuplicate = (await listUsers(config, fetchImpl, sleep)).find(
          (candidate) => candidate.email?.trim().toLowerCase() === config.email,
        );
        if (!afterDuplicate || !markerMatches(afterDuplicate, config.email, config.instanceId))
          throw new BootstrapBlocked('AUTH_USER_EMAIL_COLLISION');
        user = afterDuplicate;
      }
    }
    if (!user.email_confirmed_at && !authCreated)
      throw new BootstrapBlocked('AUTH_USER_EMAIL_NOT_CONFIRMED');
    return await ensureMembership(client, user, config, authCreated);
  } finally {
    if (locked)
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
    client.release();
  }
}

export async function bootstrapAdminOwner(options: BootstrapOptions): Promise<BootstrapResult> {
  if (!options.env.ADMIN_BOOTSTRAP_ENABLED)
    return { status: 'SKIPPED', code: 'BOOTSTRAP_DISABLED' };
  try {
    return await runBootstrap(options);
  } catch (error) {
    if (error instanceof BootstrapBlocked) return { status: 'BLOCKED', code: error.code };
    if (error instanceof AuthRequestFailure) return { status: 'ERROR', code: error.code };
    return { status: 'ERROR', code: 'BOOTSTRAP_DATABASE_OR_RUNTIME_FAILURE' };
  }
}
