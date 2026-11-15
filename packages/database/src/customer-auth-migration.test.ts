import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from './testing.js';
import { readFile } from 'node:fs/promises';
import { CustomerIdentityRepository } from './customer-auth.js';

test('0038 backfills Bot identity and stores one-time link challenges', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0037_refund_evidence_contract.sql' });
  try {
    const customer = (
      await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('123456') RETURNING id")
    ).rows[0]!.id;
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0038_customer_auth_identity.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0045_customer_password_credential.sql', import.meta.url),
        'utf8',
      ),
    );
    const identity = (
      await db.pool.query(
        "SELECT provider,provider_subject,customer_id FROM customer_identities WHERE provider='TELEGRAM_BOT' AND provider_subject='123456'",
      )
    ).rows[0]!;
    assert.equal(identity.provider, 'TELEGRAM_BOT');
    assert.equal(String(identity.customer_id), String(customer));
    await db.pool.query(
      "INSERT INTO customer_identity_link_challenges(token_hash,customer_id,expires_at) VALUES(repeat('a',64),$1,now()+interval '5 minutes')",
      [customer],
    );
    const consumed = (
      await db.pool.query(
        "UPDATE customer_identity_link_challenges SET telegram_user_id='123456',consumed_at=now() WHERE token_hash=repeat('a',64) AND consumed_at IS NULL RETURNING customer_id",
      )
    ).rows[0]!;
    assert.equal(String(consumed.customer_id), String(customer));
    assert.equal(
      (
        await db.pool.query(
          "UPDATE customer_identity_link_challenges SET consumed_at=now() WHERE token_hash=repeat('a',64) AND consumed_at IS NULL RETURNING customer_id",
        )
      ).rowCount,
      0,
    );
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
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0038_customer_auth_identity.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0045_customer_password_credential.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0039_customer_google_identity.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0045_customer_password_credential.sql', import.meta.url),
        'utf8',
      ),
    );
    const repo = new CustomerIdentityRepository(db.pool);
    const subject = '11111111-1111-4111-8111-111111111111';
    const first = await repo.provisionSupabaseIdentityWithProvider({
      subject,
      email: 'google@example.com',
      verified: true,
      provider: 'GOOGLE',
      providerSubject: 'google-sub-1',
    });
    const second = await repo.provisionSupabaseIdentityWithProvider({
      subject,
      email: 'google@example.com',
      verified: true,
      provider: 'GOOGLE',
      providerSubject: 'google-sub-1',
    });
    assert.equal(second.supabase.customerId, first.supabase.customerId);
    assert.equal(
      (await db.pool.query('SELECT count(*)::int AS count FROM customers')).rows[0].count,
      1,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS count FROM customer_identities WHERE provider='GOOGLE'",
        )
      ).rows[0].count,
      1,
    );
    await assert.rejects(
      repo.provisionSupabaseIdentityWithProvider({
        subject: '22222222-2222-4222-8222-222222222222',
        email: 'other@example.com',
        verified: true,
        provider: 'GOOGLE',
        providerSubject: 'google-sub-1',
      }),
      /ACCOUNT_MERGE_REVIEW_REQUIRED/,
    );
  } finally {
    await db.close();
  }
});

test('Telegram Bot link challenge consumes once and creates the canonical identity', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0037_refund_evidence_contract.sql' });
  try {
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0038_customer_auth_identity.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0045_customer_password_credential.sql', import.meta.url),
        'utf8',
      ),
    );
    const customer = (
      await db.pool.query(
        "INSERT INTO customers(email) VALUES('link-owner@example.test') RETURNING id",
      )
    ).rows[0]!.id;
    const repo = new CustomerIdentityRepository(db.pool);
    const tokenHash = 'b'.repeat(64);
    await repo.createBotLinkChallenge({
      tokenHash,
      customerId: String(customer),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    const linked = await repo.confirmBotLink(tokenHash, '777777');
    assert.equal(linked.provider, 'TELEGRAM_BOT');
    assert.equal(linked.providerSubject, '777777');
    assert.equal(String(linked.customerId), String(customer));
    assert.equal(
      (await db.pool.query('SELECT telegram_user_id FROM customers WHERE id=$1', [customer]))
        .rows[0]!.telegram_user_id,
      '777777',
    );
    await assert.rejects(repo.confirmBotLink(tokenHash, '777777'), /LINK_CHALLENGE_INVALID/);
  } finally {
    await db.close();
  }
});

test('numeric and opaque Telegram OIDC subjects stay separate from Bot IDs until explicit proof', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0037_refund_evidence_contract.sql' });
  try {
    const owner = (
      await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('99887766') RETURNING id")
    ).rows[0]!.id;
    const other = (
      await db.pool.query("INSERT INTO customers(email) VALUES('other@example.test') RETURNING id")
    ).rows[0]!.id;
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0038_customer_auth_identity.sql', import.meta.url),
        'utf8',
      ),
    );
    await db.pool.query(
      await readFile(
        new URL('../../../supabase/migrations/0045_customer_password_credential.sql', import.meta.url),
        'utf8',
      ),
    );
    const repo = new CustomerIdentityRepository(db.pool);
    const subject = '33333333-3333-4333-8333-333333333333';
    const linked = await repo.provisionSupabaseIdentityWithProvider({
      subject,
      email: 'telegram@example.test',
      verified: true,
      provider: 'TELEGRAM_OIDC',
      providerSubject: '99887766',
    });
    assert.notEqual(String(linked.supabase.customerId), String(owner));
    assert.equal(
      (await repo.getProvidersForCustomer(String(owner))).includes('TELEGRAM_BOT'),
      true,
    );
    assert.equal(
      (await repo.getProvidersForCustomer(String(owner))).includes('TELEGRAM_OIDC'),
      false,
    );
    assert.equal(
      (await repo.getProvidersForCustomer(linked.supabase.customerId)).includes('TELEGRAM_BOT'),
      false,
    );
    await repo.createBotLinkChallenge({
      tokenHash: 'e'.repeat(64),
      customerId: linked.supabase.customerId,
      expiresAt: new Date(Date.now() + 300000),
    });
    assert.equal((await repo.confirmBotLink('e'.repeat(64), '99887766')).customerId, String(owner));
    await assert.rejects(
      repo.provisionSupabaseIdentityWithProvider({
        subject: '44444444-4444-4444-8444-444444444444',
        email: 'other@example.test',
        verified: true,
        provider: 'TELEGRAM_OIDC',
        providerSubject: '99887766',
      }),
      /ACCOUNT_MERGE_REVIEW_REQUIRED/,
    );
    assert.equal(String(other) !== String(owner), true);
    const opaque = await repo.provisionSupabaseIdentityWithProvider({
      subject: '55555555-5555-4555-8555-555555555555',
      email: 'opaque@example.test',
      verified: true,
      provider: 'TELEGRAM_OIDC',
      providerSubject: 'opaque-telegram-subject',
    });
    assert.equal(String(opaque.supabase.customerId) !== String(owner), true);

    // A customer created after migration 0038 may have the canonical Telegram
    // ID without a backfilled TELEGRAM_BOT identity. Numeric OIDC login still
    // creates a separate owner; repeat OIDC login is idempotent.
    const lateOwner = (
      await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('88776655') RETURNING id")
    ).rows[0]!.id;
    const lateSubject = '66666666-6666-4666-8666-666666666666';
    const lateFirst = await repo.provisionSupabaseIdentityWithProvider({
      subject: lateSubject,
      email: 'late-telegram@example.test',
      verified: true,
      provider: 'TELEGRAM_OIDC',
      providerSubject: '88776655',
    });
    assert.notEqual(String(lateFirst.supabase.customerId), String(lateOwner));
    const lateSecond = await repo.provisionSupabaseIdentityWithProvider({
      subject: lateSubject,
      email: 'late-telegram@example.test',
      verified: true,
      provider: 'TELEGRAM_OIDC',
      providerSubject: '88776655',
    });
    assert.equal(lateSecond.supabase.customerId, lateFirst.supabase.customerId);
  } finally {
    await db.close();
  }
});

test('0045 tracks password credentials accurately without presuming credentials on legacy or OAuth accounts', async () => {
  const db = await isolatedTestDatabase();
  try {
    const repo = new CustomerIdentityRepository(db.pool);

    // 1. Provision an OAuth-only account (e.g. Google)
    const googleSubject = '11111111-1111-4111-8111-111111111111';
    const oauthUser = await repo.provisionSupabaseIdentityWithProvider({
      subject: googleSubject,
      email: 'oauth.user@example.test',
      verified: true,
      provider: 'GOOGLE',
      providerSubject: 'google-sub-12345',
      hasPassword: false,
    });
    const oauthCustomerId = oauthUser.supabase.customerId;

    // OAuth-only must NOT have a password credential
    assert.equal(await repo.hasPasswordCredential(oauthCustomerId), false);
    assert.equal(oauthUser.supabase.hasPassword, false);

    // 2. Provision a Telegram-only account
    const tgSubject = '22222222-2222-4222-8222-222222222222';
    const tgUser = await repo.provisionSupabaseIdentityWithProvider({
      subject: tgSubject,
      email: null,
      verified: true,
      provider: 'TELEGRAM_OIDC',
      providerSubject: 'telegram-sub-99999',
    });
    assert.equal(await repo.hasPasswordCredential(tgUser.supabase.customerId), false);

    // 3. Provision an Email/Password account
    const pwdSubject = '33333333-3333-4333-8333-333333333333';
    const pwdUser = await repo.provisionSupabaseIdentity({
      subject: pwdSubject,
      email: 'password.user@example.test',
      verified: true,
      hasPassword: true,
    });
    const pwdCustomerId = pwdUser.customerId;
    assert.equal(await repo.hasPasswordCredential(pwdCustomerId), true);
    assert.equal(pwdUser.hasPassword, true);

    // 4. Existing password account logs in or links OAuth: password credential is PRESERVED
    const relink = await repo.provisionSupabaseIdentityWithProvider({
      subject: pwdSubject,
      email: 'password.user@example.test',
      verified: true,
      provider: 'GOOGLE',
      providerSubject: 'google-sub-pwd-user',
      hasPassword: false, // login via OAuth must NOT wipe password credential
    });
    assert.equal(await repo.hasPasswordCredential(pwdCustomerId), true);
    assert.equal(relink.supabase.hasPassword, true);

    // 5. Updating password credential explicitly
    await repo.setPasswordCredential(oauthCustomerId, true);
    assert.equal(await repo.hasPasswordCredential(oauthCustomerId), true);
  } finally {
    await db.close();
  }
});

