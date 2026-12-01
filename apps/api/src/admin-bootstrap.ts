import type { PoolClient } from 'pg';
import {
  type AuthUser,
  AuthRequestFailure,
  BootstrapBlocked,
  type BootstrapConfig,
  type BootstrapOptions,
  type BootstrapResult,
  type BootstrapStatus,
  activeBan,
  allowlisted,
  createBootstrapUser,
  listBootstrapUsers,
  markerMatches,
  maskedEmail,
  maskedSubject,
  validateBootstrapConfig,
} from './admin-bootstrap-http.js';

export type { BootstrapOptions, BootstrapResult, BootstrapStatus };

const LOCK_KEY = 782013;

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
  config: BootstrapConfig,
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
  const config = validateBootstrapConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const client = await options.pool.connect();
  let locked = false;
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    locked = true;
    const users = await listBootstrapUsers(config, fetchImpl, sleep);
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
        user = await createBootstrapUser(config, fetchImpl, sleep);
        authCreated = true;
      } catch (error) {
        if (
          !(error instanceof AuthRequestFailure) ||
          error.code !== 'AUTH_ADMIN_DUPLICATE_OR_REJECTED'
        )
          throw error;
        const afterDuplicate = (await listBootstrapUsers(config, fetchImpl, sleep)).find(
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
