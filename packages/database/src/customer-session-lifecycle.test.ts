import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { CustomerIdentityRepository } from './customer-auth.js';
import { isolatedTestDatabase } from './testing.js';

test('cross-process refresh serializes rotation, preserves absolute expiry and never revives logout', async () => {
  const db = await isolatedTestDatabase();
  try {
    const first = new CustomerIdentityRepository(db.pool);
    const second = new CustomerIdentityRepository(db.pool);
    const owner = await first.provisionSupabaseIdentity({
      subject: randomUUID(),
      email: null,
      verified: true,
    });
    const hash = 'a'.repeat(64);
    const expiresAt = new Date(Date.now() + 3600_000);
    await first.createSession({
      sessionHash: hash,
      customerId: owner.customerId,
      authSubject: owner.providerSubject,
      accessTokenCiphertext: 'old-access',
      refreshTokenCiphertext: 'old-refresh',
      csrfTokenHash: 'c'.repeat(64),
      expiresAt,
      accessExpiresAt: new Date(0),
    });
    let rotations = 0;
    const rotate = async () => {
      ++rotations;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return {
        accessTokenCiphertext: 'next-access',
        refreshTokenCiphertext: 'next-refresh',
        accessExpiresAt: new Date(Date.now() + 3600_000),
      };
    };
    const records = await Promise.all([
      first.refreshSession(hash, rotate),
      second.refreshSession(hash, rotate),
    ]);
    assert.equal(rotations, 1);
    assert(records.every((record) => record?.accessTokenCiphertext === 'next-access'));
    assert.equal(records[0]?.expiresAt.getTime(), expiresAt.getTime());
    await db.pool.query(
      'UPDATE customer_auth_sessions SET access_expires_at=now() WHERE session_hash=$1',
      [hash],
    );
    await assert.rejects(
      first.refreshSession(hash, async () => {
        throw new Error('temporary outage');
      }),
      /temporary outage/,
    );
    assert.equal((await first.getSession(hash))?.revokedAt, null);
    await second.revokeSession(hash);
    assert.equal(await first.refreshSession(hash, rotate), null);
    assert.equal(rotations, 1);
  } finally {
    await db.close();
  }
});

test('expired auth data is removed in bounded batches while active rows survive', async () => {
  const db = await isolatedTestDatabase();
  try {
    const repo = new CustomerIdentityRepository(db.pool);
    const owner = await repo.provisionSupabaseIdentity({
      subject: randomUUID(),
      email: null,
      verified: true,
    });
    await db.pool.query(
      `INSERT INTO customer_auth_sessions(session_hash,customer_id,auth_subject,
      access_token_ciphertext,refresh_token_ciphertext,csrf_token_hash,created_at,expires_at,access_expires_at)
      VALUES(repeat('a',64),$1,$2,'access','refresh',repeat('b',64),now()-interval '10 days',now()-interval '9 days',now()-interval '9 days')`,
      [owner.customerId, owner.providerSubject],
    );
    for (const [hash, days] of [
      ['c', -9],
      ['d', 1],
    ] as const) {
      await repo.createAuthState({
        stateHash: hash.repeat(64),
        provider: 'GOOGLE',
        codeVerifierCiphertext: null,
        nonceHash: null,
        nextPath: '/account',
        expiresAt: new Date(Date.now() + days * 86400_000),
      });
      await repo.createBotLinkChallenge({
        tokenHash: hash.repeat(64),
        customerId: owner.customerId,
        expiresAt: new Date(Date.now() + days * 86400_000),
      });
    }
    await db.pool.query(
      "INSERT INTO customer_access_rates(bucket,window_start,hits) VALUES('old',now()-interval '2 days',1),('new',now(),1)",
    );
    await repo.cleanupExpiredAuthData();
    assert.equal(await repo.getSession('a'.repeat(64)), null);
    assert.equal(await repo.consumeAuthState('c'.repeat(64)), null);
    assert.notEqual(await repo.consumeAuthState('d'.repeat(64)), null);
    assert.equal(
      (await db.pool.query('SELECT count(*)::int n FROM customer_identity_link_challenges')).rows[0]
        .n,
      1,
    );
    assert.deepEqual((await db.pool.query('SELECT bucket FROM customer_access_rates')).rows, [
      { bucket: 'new' },
    ]);
  } finally {
    await db.close();
  }
});
