import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from './testing.js';
import { CustomerIdentityRepository } from './customer-auth.js';

test('Bot link conflicts roll back the fresh challenge and preserve both owners', async () => {
  const db = await isolatedTestDatabase();
  try {
    const repo = new CustomerIdentityRepository(db.pool);
    const web = await repo.provisionSupabaseIdentity({subject:randomUUID(),email:'web@example.test',verified:true});
    const bot = (await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('777777') RETURNING id")).rows[0]!.id as string;
    const hash = 'a'.repeat(64);
    await repo.createBotLinkChallenge({tokenHash:hash,customerId:web.customerId,expiresAt:new Date(Date.now()+300000)});
    await repo.linkIdentity({customerId:bot,provider:'GOOGLE',providerSubject:'another-google-account'});
    await assert.rejects(repo.confirmBotLink(hash,'777777'),/ACCOUNT_MERGE_REVIEW_REQUIRED/);
    assert.equal((await repo.getSupabaseIdentity(web.providerSubject))!.customerId,web.customerId);
    assert.equal((await db.pool.query('SELECT consumed_at FROM customer_identity_link_challenges WHERE token_hash=$1',[hash])).rows[0]!.consumed_at,null);

    await db.pool.query("DELETE FROM customer_identities WHERE customer_id=$1 AND provider='GOOGLE'",[bot]);
    await db.pool.query("INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) VALUES('SSWEBHISTORY',$1,1,10000)",[web.customerId]);
    await assert.rejects(repo.confirmBotLink(hash,'777777'),/ACCOUNT_MERGE_REVIEW_REQUIRED/);
    assert.equal((await db.pool.query("SELECT customer_id FROM orders WHERE public_code='SSWEBHISTORY'")).rows[0]!.customer_id,web.customerId);
    assert.equal((await db.pool.query('SELECT consumed_at FROM customer_identity_link_challenges WHERE token_hash=$1',[hash])).rows[0]!.consumed_at,null);
  } finally { await db.close(); }
});

test('Bot linking preserves an existing Bot identity and invalidates old pending web transactions', async () => {
  const db = await isolatedTestDatabase();
  try {
    const repo = new CustomerIdentityRepository(db.pool);
    const web = await repo.provisionSupabaseIdentity({subject:randomUUID(),email:'web@example.test',verified:true});
    const bot = (await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('777777') RETURNING id")).rows[0]!.id as string;
    const original = await repo.linkBotIdentity({customerId:bot,telegramUserId:'777777'});
    const hash = 'a'.repeat(64), other = 'b'.repeat(64), state = 'c'.repeat(64);
    for (const tokenHash of [hash,other]) await repo.createBotLinkChallenge({tokenHash,customerId:web.customerId,expiresAt:new Date(Date.now()+300000)});
    await repo.createAuthState({stateHash:state,provider:'TELEGRAM_OIDC',codeVerifierCiphertext:null,nonceHash:null,customerId:web.customerId,nextPath:'/account',expiresAt:new Date(Date.now()+300000)});
    const linked = await repo.confirmBotLink(hash,'777777');
    assert.equal(linked.id,original.id);
    assert.equal(linked.customerId,bot);
    assert.equal((await repo.getSupabaseIdentity(web.providerSubject))!.customerId,bot);
    assert.equal(await repo.consumeAuthState(state),null);
    await assert.rejects(repo.confirmBotLink(other,'888888'),/LINK_CHALLENGE_INVALID/);
    const repeated = 'd'.repeat(64);
    await repo.createBotLinkChallenge({tokenHash:repeated,customerId:bot,expiresAt:new Date(Date.now()+300000)});
    assert.equal((await repo.confirmBotLink(repeated,'777777')).customerId,bot);
    const replacement = 'e'.repeat(64);
    await repo.createBotLinkChallenge({tokenHash:replacement,customerId:bot,expiresAt:new Date(Date.now()+300000)});
    await assert.rejects(repo.confirmBotLink(replacement,'888888'),/ACCOUNT_MERGE_REVIEW_REQUIRED/);
  } finally { await db.close(); }
});

test('two web accounts cannot concurrently claim the same Bot customer', async () => {
  const db = await isolatedTestDatabase();
  try {
    const repo = new CustomerIdentityRepository(db.pool);
    const web = await Promise.all([1,2].map(n=>repo.provisionSupabaseIdentity({subject:randomUUID(),email:`web${n}@example.test`,verified:true})));
    const bot = (await db.pool.query("INSERT INTO customers(telegram_user_id) VALUES('777777') RETURNING id")).rows[0]!.id as string;
    const hashes = ['a'.repeat(64),'b'.repeat(64)];
    for (let n=0;n<2;n++) await repo.createBotLinkChallenge({tokenHash:hashes[n]!,customerId:web[n]!.customerId,expiresAt:new Date(Date.now()+300000)});
    const results = await Promise.allSettled(hashes.map(hash=>repo.confirmBotLink(hash,'777777')));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const rejected = results.find(r=>r.status==='rejected');
    assert.equal(rejected?.status==='rejected' && rejected.reason.message,'ACCOUNT_MERGE_REVIEW_REQUIRED');
    assert.equal((await db.pool.query("SELECT count(*)::int n FROM customer_identities WHERE customer_id=$1 AND provider='SUPABASE'",[bot])).rows[0]!.n,1);
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM customer_identity_link_challenges WHERE consumed_at IS NOT NULL')).rows[0]!.n,1);
  } finally { await db.close(); }
});
