import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { isolatedTestDatabase, recoverExpiredJobs, createLocalPool } from '@sumistore/database';
import { decryptUtf8, encryptUtf8 } from '@sumistore/security';
import {
  FakePartnerPurchaseProvider,
  BlockedLivePartnerPurchaseProvider,
} from '@sumistore/sumistore';
import {
  TestFulfillmentEngine,
  FulfillmentReadRepository,
  InterceptedTelegramTransport,
  formatDelivery,
} from './index.js';
import { syntheticOptions, syntheticPaidFixture } from './testing.js';
let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
let options: ReturnType<typeof syntheticOptions>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.pool.query(
    'TRUNCATE categories,customers,orders,worker_jobs,payments,payment_intents,payment_events,payment_event_inbox,payment_notifications,supplier_purchases,fulfillments,reconciliation_cases,purchase_events,synthetic_purchase_authorizations,audit_logs CASCADE',
  );
  options = syntheticOptions();
});
function setup(
  scenario: ConstructorParameters<typeof FakePartnerPurchaseProvider>[0] = 'completed',
  delivery: ConstructorParameters<typeof InterceptedTelegramTransport>[0] = 'success',
) {
  const provider = new FakePartnerPurchaseProvider(scenario),
    transport = new InterceptedTelegramTransport(delivery);
  return {
    engine: new TestFulfillmentEngine(db.pool, provider, transport, options),
    provider,
    transport,
    read: new FulfillmentReadRepository(db.pool),
  };
}
async function expireClaims() {
  await db.pool.query(
    "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE state='RUNNING'",
  );
}

test('T01/T02 signed authorized payment replay produces one intent; unverified/pending/review/expired cannot purchase', async () => {
  const { engine, provider } = setup(),
    fixture = await syntheticPaidFixture(db.pool, options);
  await Promise.all(Array.from({ length: 20 }, () => fixture.payment.webhook(fixture.body)));
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    1,
  );
  assert.equal(await engine.purchaseTick(), true);
  assert.equal(await engine.purchaseTick(), false);
  assert.equal(provider.calls, 1);
  assert.deepEqual(
    (await new FulfillmentReadRepository(db.pool).list({ attentionOnly: true })).items,
    [],
  );
  assert.equal(
    (await db.pool.query('SELECT count(*)::int n FROM supplier_purchases')).rows[0]!.n,
    1,
  );
  for (const state of ['PENDING', 'REVIEW', 'EXPIRED'] as const) {
    const f = await syntheticPaidFixture(db.pool, options, '101', state);
    await db.pool.query(
      "INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES('PURCHASE',$1,$2,'{}') ON CONFLICT DO NOTHING",
      [f.orderId, `purchase:${f.orderId}`],
    );
    assert.equal(await engine.purchaseTick(), false);
  }
  const f = await syntheticPaidFixture(db.pool, options);
  await db.pool.query(
    'UPDATE payment_event_inbox SET signature_verified=false WHERE order_code=$1',
    [f.body.data.orderCode],
  );
  assert.equal(await engine.purchaseTick(), false);
  assert.equal(provider.calls, 1);
  const attention = await new FulfillmentReadRepository(db.pool).list({ attentionOnly: true });
  assert.equal(attention.total, 4);
  assert.ok(attention.items.every((item) => item.needsAttention && item.safeReasonCode));
});

test('health counts durable queued jobs, excluding completed and permanently failed deliveries', async () => {
  const f = await syntheticPaidFixture(db.pool, options);
  const { engine, read } = setup('completed', '403');
  assert.equal((await read.health()).purchaseQueued, 1);
  assert.equal((await read.health()).deliveryQueued, 0);
  await engine.purchaseTick();
  assert.equal((await read.health()).purchaseQueued, 0);
  assert.equal((await read.health()).deliveryQueued, 1);
  await engine.deliveryTick();
  assert.equal((await read.health()).deliveryQueued, 0);
  assert.equal((await read.detail(f.orderId)).purchaseStatus, 'DELIVERY_FAILED');
});

test('fulfillment list searches across the full result set with one paginated query', async () => {
  const fixture = await syntheticPaidFixture(db.pool, options);
  let queryCount = 0;
  const query = ((...args: unknown[]) => {
    queryCount++;
    return (db.pool.query as unknown as (...input: unknown[]) => unknown)(...args);
  }) as unknown as typeof db.pool.query;
  const read = new FulfillmentReadRepository({
    query,
  });
  const page = await read.list({ page: 1, limit: 15, search: 'TEST approved' });
  assert.equal(page.total, 1);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0]?.orderId, fixture.orderId);
  assert.equal(queryCount, 1);
  queryCount = 0;
  const emptyPage = await read.list({ page: 2, limit: 1, search: 'TEST approved' });
  assert.equal(emptyPage.items.length, 0);
  assert.equal(emptyPage.total, 1);
  assert.equal(queryCount, 2);
});
test('P16C paid-undelivered includes reconciling purchases independently from purchased-undelivered', async () => {
  await syntheticPaidFixture(db.pool, options);
  const { engine } = setup('timeout');
  await engine.purchaseTick();
  const health = await new FulfillmentReadRepository(db.pool).health();
  assert.equal(health.paidUndeliveredCount, 1);
  assert.equal(health.undeliveredCount, 0);
});
test('T03 ten workers race; only one active claim and dispatch CAS; stale fencing denies late completion', async () => {
  const fixture = await syntheticPaidFixture(db.pool, options);
  const { engine, provider } = setup();
  const claims = await Promise.all(Array.from({ length: 10 }, () => engine.claimPurchase()));
  const claim = claims.find((c) => c !== null)!;
  assert.equal(claims.filter(Boolean).length, 1);
  const result = await Promise.allSettled([
    engine.processPurchase(claim),
    engine.processPurchase(claim),
  ]);
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(provider.calls, 1);
  assert.equal(
    (await new FulfillmentReadRepository(db.pool).detail(fixture.orderId)).purchaseStatus,
    'READY_TO_DELIVER',
  );
  const f2 = await syntheticPaidFixture(db.pool, options);
  const c2 = (await engine.claimPurchase())!;
  await expireClaims();
  assert.equal(await engine.recover(), 1);
  await assert.rejects(engine.processPurchase(c2), /STALE_LEASE/);
  assert.equal(
    (await new FulfillmentReadRepository(db.pool).detail(f2.orderId)).purchaseStatus,
    'RECONCILING',
  );
});
test('T04/T09 matching 201 encrypts ownership-bound payload and intercepted private delivery reaches DELIVERED', async () => {
  const f = await syntheticPaidFixture(db.pool, options);
  const { engine, provider, transport, read } = setup();
  await engine.purchaseTick();
  const row = (await db.pool.query('SELECT * FROM fulfillments WHERE order_id=$1', [f.orderId]))
    .rows[0]!;
  assert.equal(row.owner_telegram_snapshot, '101');
  assert.equal(row.nonce.length, 12);
  assert.equal(row.auth_tag.length, 16);
  assert.doesNotMatch(row.ciphertext.toString('utf8'), /TEST_PASSWORD|SUPPLIER_SOURCE/);
  const sealed = {
    ciphertext: row.ciphertext.toString('base64'),
    nonce: row.nonce.toString('base64'),
    authTag: row.auth_tag.toString('base64'),
    keyVersion: row.key_version,
  };
  assert.match(decryptUtf8(sealed, options.keyring.test_v1!, `${f.orderId}:101`), /TEST_PASSWORD/);
  assert.throws(() => decryptUtf8(sealed, options.keyring.test_v1!, `${f.orderId}:202`));
  await engine.deliveryTick();
  await engine.deliveryTick();
  assert.equal(transport.sent.length, 1);
  assert.equal(provider.calls, 1);
  assert.equal(transport.sent[0]!.ownerId, '101');
  assert.match(transport.sent[0]!.text, /TEST —/);
  assert.doesNotMatch(
    transport.sent[0]!.text,
    /sumistore|SUPPLIER_SOURCE|remaining_balance|unit_price|partner_ref/,
  );
  assert.equal((await read.detail(f.orderId)).purchaseStatus, 'DELIVERED');
  assert.equal((await f.customer.orders('101'))[0]!.state, 'DELIVERED');
  assert.deepEqual(await f.customer.orders('202'), []);
  const timeline = (await read.detail(f.orderId)).events.map((e) => e.kind);
  assert.ok(timeline.includes('WEBHOOK_PAID'));
  assert.ok(timeline.includes('DELIVERY_RESULT'));
});
test('T05 invalid/missing/partial/mismatching supplier responses require review without delivery', async () => {
  for (const scenario of [
    'malformed',
    'missing',
    'partial',
    'wrong_ref',
    'wrong_product',
    'wrong_cost',
  ] as const) {
    const f = await syntheticPaidFixture(db.pool, options);
    const { engine, provider, transport, read } = setup(scenario);
    await engine.purchaseTick();
    await engine.deliveryTick();
    assert.equal((await read.detail(f.orderId)).purchaseStatus, 'RECONCILING', scenario);
    assert.equal(transport.calls, 0);
    assert.equal(provider.calls, 1);
    assert.equal(
      (
        await db.pool.query('SELECT count(*)::int n FROM fulfillments WHERE order_id=$1', [
          f.orderId,
        ])
      ).rows[0]!.n,
      0,
    );
  }
});
test('T06/T07 ambiguous commit/socket/timeout/5xx never POST again; deterministic known failures never deliver', async () => {
  for (const scenario of [
    'timeout',
    'socket_after_commit',
    '500',
    'crash',
    'insufficient_balance',
    'out_of_stock',
    '401',
    '403',
    '429',
  ] as const) {
    const f = await syntheticPaidFixture(db.pool, options);
    const { engine, provider, transport, read } = setup(scenario);
    await engine.purchaseTick();
    await engine.purchaseTick();
    await engine.deliveryTick();
    const expected = ['timeout', 'socket_after_commit', '500', 'crash'].includes(scenario)
      ? 'RECONCILING'
      : 'PURCHASE_FAILED';
    assert.equal((await read.detail(f.orderId)).purchaseStatus, expected);
    assert.equal(provider.calls, 1);
    assert.equal(transport.calls, 0);
    assert.deepEqual(await provider.findHistoricalPurchase('anything'), { kind: 'NOT_SUPPORTED' });
  }
});
test('T08 crash after external commit before DB commit leaves STARTED; recovery fences and never calls provider again', async () => {
  const f = await syntheticPaidFixture(db.pool, options);
  const { engine, provider, read } = setup();
  await db.pool.query(
    "CREATE FUNCTION fail_p05_cipher() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SIMULATED_COMMIT_INTERRUPTION'; END $$;CREATE TRIGGER fail_p05_cipher BEFORE INSERT ON fulfillments FOR EACH ROW EXECUTE FUNCTION fail_p05_cipher()",
  );
  await assert.rejects(engine.purchaseTick(), /SIMULATED_COMMIT_INTERRUPTION/);
  assert.equal(provider.commits, 1);
  await db.pool.query(
    'DROP TRIGGER fail_p05_cipher ON fulfillments;DROP FUNCTION fail_p05_cipher()',
  );
  await expireClaims();
  const restarted = new TestFulfillmentEngine(
    db.pool,
    provider,
    new InterceptedTelegramTransport(),
    options,
  );
  assert.equal(await restarted.recover(), 1);
  assert.equal(await restarted.purchaseTick(), false);
  assert.equal(provider.calls, 1);
  assert.equal((await read.detail(f.orderId)).purchaseStatus, 'RECONCILING');
});
test('T10 delivery 403/missing/timeout/crash outcomes never blind resend; 429 retries only known non-delivery', async () => {
  for (const scenario of ['403', 'missing', 'timeout', 'crash', '429'] as const) {
    const f = await syntheticPaidFixture(db.pool, options);
    const { engine, provider, transport, read } = setup('completed', scenario);
    await engine.purchaseTick();
    await engine.deliveryTick();
    const expected =
      scenario === '429'
        ? 'DELIVERY_FAILED'
        : ['timeout', 'crash'].includes(scenario)
          ? 'DELIVERY_UNCERTAIN'
          : 'DELIVERY_FAILED';
    assert.equal((await read.detail(f.orderId)).purchaseStatus, expected);
    if (scenario === '429') {
      assert.equal(await engine.deliveryTick(), false);
      await db.pool.query(
        "UPDATE worker_jobs SET next_run_at=now() WHERE kind='DELIVERY' AND aggregate_id=$1",
        [f.orderId],
      );
      await engine.deliveryTick();
      assert.equal((await read.detail(f.orderId)).purchaseStatus, 'DELIVERED');
      assert.equal(transport.calls, 2);
    } else {
      await engine.deliveryTick();
      assert.equal(transport.calls, 1);
    }
    assert.equal(provider.calls, 1);
  }
});
test('T10 generic queue recovery cannot requeue a P05 secret send; crash after claim becomes UNCERTAIN', async () => {
  const f = await syntheticPaidFixture(db.pool, options);
  const { engine, transport, read } = setup();
  await engine.purchaseTick();
  const claim = (await engine.claimDelivery())!;
  await assert.rejects(
    engine.processDelivery({ ...claim, ownerId: '202' }),
    /CLAIM_BINDING_MISMATCH/,
  );
  await expireClaims();
  await recoverExpiredJobs(db.pool);
  assert.equal(
    (await db.pool.query('SELECT state FROM worker_jobs WHERE id=$1', [claim.jobId])).rows[0]!
      .state,
    'RUNNING',
  );
  await engine.recover();
  await assert.rejects(engine.processDelivery(claim), /STALE_LEASE/);
  assert.equal(transport.calls, 0);
  assert.equal((await read.detail(f.orderId)).purchaseStatus, 'DELIVERY_UNCERTAIN');
  assert.equal((await f.customer.orders('101'))[0]!.state, 'ATTENTION');
});
test('T12 immutable snapshots, safe DTOs/audit and RLS deny plaintext and source identifiers', async () => {
  const f = await syntheticPaidFixture(db.pool, options);
  const { engine, read } = setup();
  await engine.purchaseTick();
  const serialized = JSON.stringify({
    list: await read.list(),
    detail: await read.detail(f.orderId),
    health: await read.health(),
    metrics: await read.metrics(),
    customer: await f.customer.orders('101'),
  });
  assert.doesNotMatch(
    serialized,
    /TEST_PASSWORD|test-user|SUPPLIER_SOURCE|supplier_product|ciphertext|unit_price|remaining_balance|partner_ref|owner_telegram|TEST_REF_/,
  );
  assert.equal((await read.detail(f.orderId)).secretsRedacted, true);
  await assert.rejects(
    db.pool.query("UPDATE supplier_purchases SET partner_ref='ALTERED'"),
    /PURCHASE_SNAPSHOT_IMMUTABLE/,
  );
  await assert.rejects(
    db.pool.query("UPDATE orders SET supplier_product_snapshot='ALTERED'"),
    /SUPPLIER_SNAPSHOT_IMMUTABLE/,
  );
  await assert.rejects(
    db.pool.query("UPDATE purchase_events SET kind='ALTERED'"),
    /PURCHASE_AUDIT_APPEND_ONLY/,
  );
  const flags = (
    await db.pool.query(
      "SELECT relrowsecurity FROM pg_class WHERE relnamespace=$1::regnamespace AND relname IN ('supplier_purchases','fulfillments','purchase_events','reconciliation_cases','synthetic_purchase_authorizations')",
      [db.schema],
    )
  ).rows;
  assert.equal(flags.length, 5);
  assert.ok(flags.every((r) => r.relrowsecurity));
});
test('T13 product version/price/cost/stock/refund guards block before any POST', async () => {
  for (const change of [
    "UPDATE supplier_products SET stock_qty=NULL,stock_status='UNKNOWN'",
    "UPDATE supplier_products SET synced_at=now()-interval '2 hours'",
    'UPDATE supplier_products SET cost_price_vnd=12000',
    'UPDATE store_products SET version=version+1',
    "UPDATE orders SET refund_state='REFUND_PENDING'",
  ]) {
    await syntheticPaidFixture(db.pool, options);
    const { engine, provider } = setup();
    await db.pool.query(change);
    await engine.purchaseTick();
    assert.equal(provider.calls, 0);
  }
});
test('T14 crypto fresh IVs, tampering and key rotation metadata retain owner binding', () => {
  const k1 = randomBytes(32).toString('base64'),
    k2 = randomBytes(32).toString('base64');
  const a = encryptUtf8('TEST_ONLY', k1, 'v1', 'order:101'),
    b = encryptUtf8('TEST_ONLY', k1, 'v1', 'order:101');
  assert.notEqual(a.nonce, b.nonce);
  const rotated = encryptUtf8(decryptUtf8(a, k1, 'order:101'), k2, 'v2', 'order:101');
  assert.equal(rotated.keyVersion, 'v2');
  assert.equal(decryptUtf8(rotated, k2, 'order:101'), 'TEST_ONLY');
  assert.throws(() => decryptUtf8({ ...a, keyVersion: 'v2' }, k1, 'order:101'));
  assert.throws(() =>
    decryptUtf8({ ...a, authTag: randomBytes(16).toString('base64') }, k1, 'order:101'),
  );
});
test('RLS denies even explicitly granted non-backend roles; isolated workflow refuses persistent schema', async () => {
  await syntheticPaidFixture(db.pool, options);
  const { engine } = setup();
  await engine.purchaseTick();
  const role = `p05_reader_${randomUUID().replaceAll('-', '')}`;
  const client = await db.pool.connect();
  try {
    await client.query(`CREATE ROLE ${role} NOLOGIN`);
    await client.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
    await client.query(
      `GRANT SELECT ON supplier_purchases,fulfillments,purchase_events,reconciliation_cases,synthetic_purchase_authorizations TO ${role}`,
    );
    await client.query('BEGIN');
    await client.query(`SET LOCAL ROLE ${role}`);
    for (const table of [
      'supplier_purchases',
      'fulfillments',
      'purchase_events',
      'reconciliation_cases',
      'synthetic_purchase_authorizations',
    ])
      assert.equal((await client.query(`SELECT count(*)::int n FROM ${table}`)).rows[0]!.n, 0);
    await client.query('ROLLBACK');
  } finally {
    await client.query('ROLLBACK');
    await client.query(`DROP OWNED BY ${role}`);
    await client.query(`DROP ROLE ${role}`);
    client.release();
  }
  const other = createLocalPool();
  try {
    await assert.rejects(syntheticPaidFixture(other, options), /ISOLATED_LOOPBACK/);
    await assert.rejects(
      new TestFulfillmentEngine(
        other,
        new FakePartnerPurchaseProvider(),
        new InterceptedTelegramTransport(),
        options,
      ).purchaseTick(),
      /ISOLATED_LOOPBACK/,
    );
  } finally {
    await other.end();
  }
});
test('delivery Retry-After is bounded and repeated known non-delivery stops at configured limit', async () => {
  const f = await syntheticPaidFixture(db.pool, options);
  const { engine, transport, read } = setup();
  let calls = 0;
  transport.sendPrivate = async () => {
    calls++;
    return { kind: 'NOT_SENT', reason: 'RATE_LIMITED', retryAfterSeconds: 1 };
  };
  await engine.purchaseTick();
  for (let i = 0; i < 5; i++) {
    await db.pool.query(
      "UPDATE worker_jobs SET next_run_at=now() WHERE aggregate_id=$1 AND kind='DELIVERY'",
      [f.orderId],
    );
    await engine.deliveryTick();
  }
  assert.equal(calls, 3);
  assert.equal((await read.detail(f.orderId)).purchaseStatus, 'DELIVERY_FAILED');
  assert.equal(
    (
      await db.pool.query(
        "SELECT state FROM worker_jobs WHERE aggregate_id=$1 AND kind='DELIVERY'",
        [f.orderId],
      )
    ).rows[0]!.state,
    'FAILED',
  );
});
test('T15/T16 live env flags and real adapter can never open test workflow or native network', async () => {
  const old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error('LIVE_NETWORK_FORBIDDEN');
  };
  try {
    await assert.doesNotReject(
      new BlockedLivePartnerPurchaseProvider({ apiKey: 'TEST_NOT_SECRET' }).purchase({
        productId: 'p_TEST',
        quantity: 1,
        partnerRef: 'TEST_REF',
        unitCostVnd: 10000,
      }),
    );
    for (const key of ['NODE_ENV', 'PURCHASE_RUNTIME_MODE']) {
      const previous = process.env[key];
      process.env[key] = key === 'NODE_ENV' ? 'production' : 'live';
      try {
        assert.throws(() => setup(), /PLATFORM_COMPLIANCE_BLOCKED/);
      } finally {
        if (previous === undefined) delete process.env[key];
        else process.env[key] = previous;
      }
    }
    await syntheticPaidFixture(db.pool, options);
    const { engine } = setup();
    await engine.purchaseTick();
    await engine.deliveryTick();
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = old;
  }
});
test('source sentinels, HTML, bidi/control bytes are rejected without rewriting legitimate Markdown punctuation', () => {
  for (const secret of [
    'SUPPLIER_SOURCE_SENTINEL',
    'https://sumistore.me/account',
    '<b>password</b>',
    'secret\u202eXYZ',
    'secret\nINJECT',
  ])
    assert.throws(() => formatDelivery('SSTEST', 'Shop title', [secret]));
  assert.match(formatDelivery('SSTEST', 'Shop title', ['user|pa_*[]`ss!']), /pa_\*\[\]`ss!/);
});
