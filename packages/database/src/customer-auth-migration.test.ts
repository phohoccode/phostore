import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from './testing.js';
import { readFile } from 'node:fs/promises';
import { CustomerIdentityRepository } from './customer-auth.js';

test('0038 backfills Bot identity and stores one-time link challenges', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0037_refund_evidence_contract.sql' });
  try {
    const customer = (await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('123456') RETURNING id")).rows[0]!.id;
    await db.pool.query(await readFile(new URL('../../../supabase/migrations/0038_customer_auth_identity.sql', import.meta.url), 'utf8'));
    const identity = (await db.pool.query("SELECT provider,provider_subject,customer_id FROM customer_identities WHERE provider='TELEGRAM_BOT' AND provider_subject='123456'")).rows[0]!;
    assert.equal(identity.provider, 'TELEGRAM_BOT');
    assert.equal(String(identity.customer_id), String(customer));
    await db.pool.query("INSERT INTO customer_identity_link_challenges(token_hash,customer_id,expires_at) VALUES(repeat('a',64),$1,now()+interval '5 minutes')", [customer]);
    const consumed = (await db.pool.query("UPDATE customer_identity_link_challenges SET telegram_user_id='123456',consumed_at=now() WHERE token_hash=repeat('a',64) AND consumed_at IS NULL RETURNING customer_id")).rows[0]!;
    assert.equal(String(consumed.customer_id), String(customer));
    assert.equal((await db.pool.query("UPDATE customer_identity_link_challenges SET consumed_at=now() WHERE token_hash=repeat('a',64) AND consumed_at IS NULL RETURNING customer_id")).rowCount, 0);
    const repo = new CustomerIdentityRepository(db.pool);
    await repo.consumeRateLimit('auth-test', 2);
    await repo.consumeRateLimit('auth-test', 2);
    await assert.rejects(repo.consumeRateLimit('auth-test', 2), /AUTH_RATE_LIMITED/);
  } finally {
    await db.close();
  }
});

test('Google identity provisioning is idempotent and conflict-safe', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0037_refund_evidence_contract.sql' });
  try {
    await db.pool.query(await readFile(new URL('../../../supabase/migrations/0038_customer_auth_identity.sql', import.meta.url), 'utf8'));
    await db.pool.query(await readFile(new URL('../../../supabase/migrations/0039_customer_google_identity.sql', import.meta.url), 'utf8'));
    const repo = new CustomerIdentityRepository(db.pool);
    const subject = '11111111-1111-4111-8111-111111111111';
    const first = await repo.provisionSupabaseIdentityWithProvider({ subject, email: 'google@example.com', verified: true, provider: 'GOOGLE', providerSubject: 'google-sub-1' });
    const second = await repo.provisionSupabaseIdentityWithProvider({ subject, email: 'google@example.com', verified: true, provider: 'GOOGLE', providerSubject: 'google-sub-1' });
    assert.equal(second.supabase.customerId, first.supabase.customerId);
    assert.equal((await db.pool.query('SELECT count(*)::int AS count FROM customers')).rows[0].count, 1);
    assert.equal((await db.pool.query("SELECT count(*)::int AS count FROM customer_identities WHERE provider='GOOGLE'")).rows[0].count, 1);
    await assert.rejects(
      repo.provisionSupabaseIdentityWithProvider({ subject: '22222222-2222-4222-8222-222222222222', email: 'other@example.com', verified: true, provider: 'GOOGLE', providerSubject: 'google-sub-1' }),
      /ACCOUNT_MERGE_REVIEW_REQUIRED/,
    );
  } finally {
    await db.close();
  }
});
