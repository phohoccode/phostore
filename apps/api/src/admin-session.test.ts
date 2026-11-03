import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { createAdminSessionManager, PostgresAdminSessionStore } from '@sumistore/admin-server';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('Postgres admin session store persists encrypted session and revocation', async () => {
  let now = 1_000_000;
  const manager = createAdminSessionManager({
    store: new PostgresAdminSessionStore(db.pool),
    encryptionKey: Buffer.alloc(32, 9),
    ttlSeconds: 600,
    secureCookie: false,
    now: () => now,
  });
  const created = await manager.establish({
    subject: '00000000-0000-4000-8000-000000000002',
    role: 'ADMIN',
    accessToken: 'access-token-postgres-123456789',
    refreshToken: 'refresh-token-postgres-123456789',
    expiresAt: 2_000_000,
  });
  const stored = (
    await db.pool.query(
      'SELECT access_token_ciphertext,refresh_token_ciphertext,revoked_at FROM admin_sessions',
    )
  ).rows[0];
  assert.ok(stored);
  assert.notEqual(stored.access_token_ciphertext, 'access-token-postgres-123456789');
  assert.notEqual(stored.refresh_token_ciphertext, 'refresh-token-postgres-123456789');
  assert.equal(
    await manager.getServerSessionToken(created.cookie),
    'access-token-postgres-123456789',
  );
  await manager.revoke(created.cookie);
  assert.equal(await manager.getServerSessionToken(created.cookie), null);
  now = 2_000_000;
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM admin_sessions')).rows[0].n, 1);
});
