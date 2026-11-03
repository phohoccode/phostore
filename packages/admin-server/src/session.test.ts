import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAdminSessionManager,
  type AdminSessionRecord,
  type AdminSessionStore,
} from './session.js';

class MemoryStore implements AdminSessionStore {
  records = new Map<string, AdminSessionRecord>();
  async insert(record: AdminSessionRecord) {
    this.records.set(record.idHash, record);
  }
  async get(idHash: string) {
    return this.records.get(idHash) ?? null;
  }
  async revoke(idHash: string, revokedAt: number) {
    const record = this.records.get(idHash);
    if (record) record.revokedAt = revokedAt;
  }
}

const key = Buffer.alloc(32, 7);
const identity = {
  subject: '00000000-0000-4000-8000-000000000001',
  role: 'OWNER' as const,
  accessToken: 'access-token-server-only-123456789',
  refreshToken: 'refresh-token-server-only-123456789',
  expiresAt: 2_000_000,
};

test('opaque cookie sessions encrypt credentials, expire, revoke and rotate', async () => {
  const store = new MemoryStore();
  let now = 1_000_000;
  const manager = createAdminSessionManager({
    store,
    encryptionKey: key,
    ttlSeconds: 600,
    secureCookie: true,
    now: () => now,
  });
  const created = await manager.establish(identity);
  assert.match(created.cookie, /HttpOnly/);
  assert.match(created.cookie, /Secure/);
  assert.doesNotMatch(created.cookie, /access-token|refresh-token/);
  const record = [...store.records.values()][0]!;
  assert.doesNotMatch(record.accessTokenCiphertext, new RegExp(identity.accessToken));
  assert.doesNotMatch(record.refreshTokenCiphertext, new RegExp(identity.refreshToken));
  assert.equal(await manager.getServerSessionToken(created.cookie), identity.accessToken);
  assert.equal(
    (await manager.getServerSessionCredentials(created.cookie))?.refreshToken,
    identity.refreshToken,
  );
  const rotated = await manager.rotate(created.cookie, {
    ...identity,
    accessToken: 'access-token-rotated-123456789',
    refreshToken: 'refresh-token-rotated-123456789',
  });
  assert.equal(await manager.getServerSessionToken(created.cookie), null);
  assert.equal(
    await manager.getServerSessionToken(rotated.cookie),
    'access-token-rotated-123456789',
  );
  now = 1_700_000;
  assert.equal(await manager.getServerSession(rotated.cookie), null);
});

test('login, callback and logout aliases use the same session lifecycle', async () => {
  const store = new MemoryStore();
  const manager = createAdminSessionManager({ store, encryptionKey: key, secureCookie: false });
  const sessionIdentity = { ...identity, expiresAt: Date.now() + 60_000 };
  const loggedIn = await manager.login(sessionIdentity);
  assert.equal(await manager.getServerSessionToken(loggedIn.cookie), identity.accessToken);
  await manager.logout(loggedIn.cookie);
  assert.equal(await manager.getServerSessionToken(loggedIn.cookie), null);
  const callbackSession = await manager.callback(sessionIdentity);
  assert.equal(
    await manager.getServerSessionToken(callbackSession.cookie),
    sessionIdentity.accessToken,
  );
});

test('mutation protection requires same origin and session-bound CSRF token', async () => {
  const store = new MemoryStore();
  const manager = createAdminSessionManager({
    store,
    encryptionKey: key,
    ttlSeconds: 600,
    secureCookie: false,
    now: () => 1_000_000,
  });
  const created = await manager.establish(identity);
  await manager.protectMutation({
    cookieHeader: created.cookie,
    csrfToken: created.csrfToken,
    origin: 'https://admin.example',
    expectedOrigin: 'https://admin.example',
    method: 'PATCH',
  });
  await assert.rejects(
    manager.protectMutation({
      cookieHeader: created.cookie,
      csrfToken: created.csrfToken,
      origin: 'https://evil.example',
      expectedOrigin: 'https://admin.example',
      method: 'PATCH',
    }),
    /ORIGIN_INVALID/,
  );
  await assert.rejects(
    manager.protectMutation({
      cookieHeader: created.cookie,
      csrfToken: 'wrong',
      origin: 'https://admin.example',
      expectedOrigin: 'https://admin.example',
      method: 'PATCH',
    }),
    /CSRF_INVALID/,
  );
  await assert.rejects(
    manager.protectMutation({
      cookieHeader: created.cookie,
      csrfToken: created.csrfToken,
      origin: null,
      expectedOrigin: 'https://admin.example',
      method: 'POST',
    }),
    /ORIGIN_INVALID/,
  );
});

test('invalid key, role and session cookie fail closed', async () => {
  const store = new MemoryStore();
  assert.throws(
    () => createAdminSessionManager({ store, encryptionKey: Buffer.alloc(31) }),
    /ADMIN_SESSION_KEY_INVALID/,
  );
  const manager = createAdminSessionManager({ store, encryptionKey: key });
  await assert.rejects(manager.requireAdminSession('sumistore_admin_sid=bad'), /SESSION_REQUIRED/);
  await assert.rejects(
    manager.establish({ ...identity, role: 'SUPPORT' as never }),
    /ADMIN_SESSION_IDENTITY_INVALID/,
  );
});
