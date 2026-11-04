import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { parseEnv, type AppEnv } from '@sumistore/config';
import { bootstrapAdminOwner } from './admin-bootstrap.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let nextUser = 1;

type FakeUser = {
  id: string;
  email: string;
  email_confirmed_at: string;
  app_metadata: Record<string, unknown>;
};

before(async () => {
  db = await isolatedTestDatabase();
});

after(async () => {
  await db?.close();
});

function makeEnv(overrides: Record<string, string> = {}): AppEnv {
  return parseEnv({
    APP_ENV: 'development',
    DATABASE_URL: 'postgresql://sumistore:sumistore_dev_only@127.0.0.1:54329/sumistore',
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_SECRET_KEY: 'server-secret-for-tests',
    ADMIN_BOOTSTRAP_ENABLED: 'true',
    ADMIN_BOOTSTRAP_EMAIL: 'owner@example.com',
    ADMIN_BOOTSTRAP_PASSWORD: 'Strong-Owner-Password-123!',
    ADMIN_BOOTSTRAP_INSTANCE_ID: 'test-bootstrap-instance',
    ...overrides,
  });
}

function authFetch(users: FakeUser[], postBodies: string[]) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    if (url.pathname === '/auth/v1/admin/users' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as {
        email: string;
        password: string;
        app_metadata: Record<string, unknown>;
      };
      postBodies.push(JSON.stringify(body));
      if (users.some((user) => user.email === body.email))
        return new Response(JSON.stringify({ msg: 'already registered' }), { status: 422 });
      const user: FakeUser = {
        id: `00000000-0000-4000-8000-${String(nextUser++).padStart(12, '0')}`,
        email: body.email,
        email_confirmed_at: new Date().toISOString(),
        app_metadata: body.app_metadata,
      };
      users.push(user);
      return new Response(JSON.stringify(user), { status: 201 });
    }
    if (url.pathname === '/auth/v1/admin/users' && init?.method === 'GET')
      return new Response(JSON.stringify({ users }), { status: 200 });
    return new Response('{}', { status: 404 });
  };
}

test('bootstrap disabled performs no Auth or database work', async () => {
  const result = await bootstrapAdminOwner({
    env: makeEnv({ ADMIN_BOOTSTRAP_ENABLED: 'false' }),
    pool: db.pool,
    fetchImpl: async () => {
      throw new Error('must_not_call_auth');
    },
  });
  assert.deepEqual(result, { status: 'SKIPPED', code: 'BOOTSTRAP_DISABLED' });
});

test('placeholder or weak bootstrap secrets fail before any Auth request', async () => {
  const result = await bootstrapAdminOwner({
    env: makeEnv({ ADMIN_BOOTSTRAP_PASSWORD: 'replace_me_with_a_password' }),
    pool: db.pool,
    fetchImpl: async () => {
      throw new Error('must_not_call_auth');
    },
  });
  assert.deepEqual(result, { status: 'BLOCKED', code: 'BOOTSTRAP_PASSWORD_INVALID' });
});

test('first bootstrap creates one marked Auth user and OWNER membership, then is idempotent', async () => {
  const users: FakeUser[] = [];
  const postBodies: string[] = [];
  const fetchImpl = authFetch(users, postBodies);
  const env = makeEnv({
    ADMIN_BOOTSTRAP_EMAIL: 'first-owner@example.com',
    ADMIN_BOOTSTRAP_INSTANCE_ID: 'first-instance',
  });
  const first = await bootstrapAdminOwner({ env, pool: db.pool, fetchImpl });
  assert.equal(first.status, 'CREATED');
  const subject = users[0]!.id;
  const row = (
    await db.pool.query(
      'SELECT auth_subject,role,active,bootstrap_instance_id,bootstrap_email FROM admin_users WHERE auth_subject=$1',
      [subject],
    )
  ).rows[0];
  assert.deepEqual(row, {
    auth_subject: subject,
    role: 'OWNER',
    active: true,
    bootstrap_instance_id: 'first-instance',
    bootstrap_email: 'first-owner@example.com',
  });
  const second = await bootstrapAdminOwner({ env, pool: db.pool, fetchImpl });
  assert.equal(second.status, 'EXISTS_VERIFIED');
  assert.equal(postBodies.length, 1);
  assert.match(postBodies[0]!, /Strong-Owner-Password-123!/);
});

test('existing same-marker Auth user reconciles missing membership without changing password', async () => {
  const users: FakeUser[] = [];
  const postBodies: string[] = [];
  const fetchImpl = authFetch(users, postBodies);
  const env = makeEnv({
    ADMIN_BOOTSTRAP_EMAIL: 'reconcile-owner@example.com',
    ADMIN_BOOTSTRAP_INSTANCE_ID: 'reconcile-instance',
  });
  const created = await bootstrapAdminOwner({ env, pool: db.pool, fetchImpl });
  assert.equal(created.status, 'CREATED');
  await db.pool.query('DELETE FROM admin_users WHERE auth_subject=$1', [users[0]!.id]);
  const reconciled = await bootstrapAdminOwner({ env, pool: db.pool, fetchImpl });
  assert.equal(reconciled.status, 'RECONCILED');
  assert.equal(postBodies.length, 1);
});

test('email collision, allowlist mismatch, and revoked membership fail closed', async () => {
  const users: FakeUser[] = [
    {
      id: '00000000-0000-4000-8000-000000000901',
      email: 'collision@example.com',
      email_confirmed_at: new Date().toISOString(),
      app_metadata: {},
    },
  ];
  const postBodies: string[] = [];
  const fetchImpl = authFetch(users, postBodies);
  const collision = await bootstrapAdminOwner({
    env: makeEnv({ ADMIN_BOOTSTRAP_EMAIL: 'collision@example.com' }),
    pool: db.pool,
    fetchImpl,
  });
  assert.equal(collision.status, 'BLOCKED');
  assert.equal(collision.code, 'AUTH_USER_EMAIL_COLLISION');
  const allowlisted = await bootstrapAdminOwner({
    env: makeEnv({ ADMIN_AUTH_SUBJECT_ALLOWLIST: '00000000-0000-4000-8000-000000000999' }),
    pool: db.pool,
    fetchImpl,
  });
  assert.equal(allowlisted.code, 'ALLOWLIST_REQUIRES_EXISTING_BOOTSTRAP_USER');

  const revokedEnv = makeEnv({
    ADMIN_BOOTSTRAP_EMAIL: 'revoked@example.com',
    ADMIN_BOOTSTRAP_INSTANCE_ID: 'revoked-instance',
  });
  const created = await bootstrapAdminOwner({ env: revokedEnv, pool: db.pool, fetchImpl });
  assert.equal(created.status, 'CREATED');
  await db.pool.query('UPDATE admin_users SET active=false WHERE bootstrap_instance_id=$1', [
    'revoked-instance',
  ]);
  const restarted = await bootstrapAdminOwner({ env: revokedEnv, pool: db.pool, fetchImpl });
  assert.equal(restarted.code, 'BOOTSTRAP_MEMBERSHIP_REVOKED_OR_DOWNGRADED');
  assert.equal(postBodies.length, 1);
});

test('two concurrent startups share the database advisory lock and create one membership', async () => {
  const users: FakeUser[] = [];
  const postBodies: string[] = [];
  const env = makeEnv({
    ADMIN_BOOTSTRAP_EMAIL: 'concurrent@example.com',
    ADMIN_BOOTSTRAP_INSTANCE_ID: 'concurrent-instance',
  });
  const fetchImpl = authFetch(users, postBodies);
  const results = await Promise.all([
    bootstrapAdminOwner({ env, pool: db.pool, fetchImpl }),
    bootstrapAdminOwner({ env, pool: db.pool, fetchImpl }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['CREATED', 'EXISTS_VERIFIED']);
  assert.equal(postBodies.length, 1);
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS count FROM admin_users WHERE bootstrap_instance_id='concurrent-instance'",
      )
    ).rows[0].count,
    1,
  );
});
