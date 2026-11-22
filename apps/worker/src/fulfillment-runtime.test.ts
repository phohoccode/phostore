import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createHmac, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase, claimJob, recoverExpiredJobs } from '@sumistore/database';
import { parseEnv } from '@sumistore/config';
import { createSupplierAdapter } from '@sumistore/sumistore';
import { isolatedLivePaidFixture } from '@sumistore/fulfillment/testing';
import { FulfillmentReadRepository, TelegramPrivateTransport } from '@sumistore/fulfillment';
import { FulfillmentEngine, SupplierPurchaseAdapters } from '@sumistore/fulfillment';
import { LivePartnerPurchaseProvider } from '@sumistore/sumistore';
import { SupplierRegistry } from '@sumistore/sumistore';
import { encryptUtf8 } from '@sumistore/security';
import { createFulfillmentRuntime } from './fulfillment-runtime.js';
import { createWorkerRunner } from './runner.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
const key = randomBytes(32).toString('base64');
const env = parseEnv({
  NODE_ENV: 'test',
  PURCHASE_RUNTIME_MODE: 'live',
  LIVE_READ_ONLY_CONSENT: 'true',
  SUMISTORE_PARTNER_API_KEY: 'isolated-key',
  TELEGRAM_BOT_TOKEN: '12345:ISOLATED_ONLY_TOKEN_1234567890',
  FULFILLMENT_ENCRYPTION_KEY_BASE64: key,
});
let posts = 0,
  sends = 0;
let scenario = 'success';
let sent: Array<{ chat_id: string; text: string; protect_content: boolean }> = [];
let documents: Array<{ content: string; filename: string; caption: string }> = [];
const jsonProduct = JSON.stringify(
  { accessToken: 'ISOLATED_NOT_REAL_' + 'x'.repeat(4500), email: 'fixture@example.invalid' },
  null,
  2,
);
const textProduct = 'ISOLATED_LINE_1\r\nISOLATED_LINE_2\n' + 'x'.repeat(1800);
const originalFetch = globalThis.fetch;
let previousMode: string | undefined;
let previousNode: string | undefined;
before(async () => {
  db = await isolatedTestDatabase();
  previousMode = process.env.PURCHASE_RUNTIME_MODE;
  previousNode = process.env.NODE_ENV;
  process.env.PURCHASE_RUNTIME_MODE = 'live';
  process.env.NODE_ENV = 'test';
  globalThis.fetch = async (url, init) => {
    const target = new URL(String(url));
    if (
      target.origin === 'https://sumistore.me' &&
      target.pathname === '/api/partner/v1/orders' &&
      init?.method === 'POST'
    ) {
      posts++;
      const input = JSON.parse(String(init.body)) as {
        product_id: string;
        quantity: number;
        partner_ref: string;
      };
      // Acquire the same order/job locks from another connection during HTTP.
      const probe = await db.pool.connect();
      try {
        await probe.query('BEGIN');
        await probe.query(
          'SELECT o.id FROM orders o JOIN worker_jobs j ON j.aggregate_id=o.id WHERE o.id=$1::uuid FOR UPDATE OF o,j NOWAIT',
          [input.partner_ref.slice(3)],
        );
        await probe.query('ROLLBACK');
      } finally {
        await probe.query('ROLLBACK');
        probe.release();
      }
      if (scenario === 'timeout') throw new Error('ISOLATED_TIMEOUT_AFTER_ACCEPT');
      if (['500', '429', '401', '422', '202'].includes(scenario))
        return new Response(
          JSON.stringify({
            success: false,
            code: scenario === '422' ? 'INSUFFICIENT_BALANCE' : 'FIXTURE',
          }),
          { status: Number(scenario) },
        );
      const accounts = Array.from(
        { length: input.quantity },
        (_, i) =>
          `test-${input.partner_ref}-${i}@example.invalid|${'x'.repeat(scenario === 'long' ? 900 : 10)}`,
      );
      if (scenario === 'duplicate_credential')
        accounts[0] = 'duplicate@example.invalid|ISOLATED_PASSWORD';
      if (scenario === 'partial') accounts.pop();
      if (scenario === 'mixed') {
        assert.equal(input.quantity, 5);
        return new Response(
          JSON.stringify({
            success: true,
            code: 'ORDER_COMPLETED',
            data: {
              order_code: `ORDER_${input.partner_ref}`,
              partner_ref: input.partner_ref,
              product_id: input.product_id,
              quantity: 5,
              currency: 'VND',
              total_amount: 50000,
              items: [
                { index: 1, key: `KEY_${input.partner_ref}` },
                {
                  index: 2,
                  email: `${input.partner_ref}@example.invalid`,
                  password: 'ISOLATED_PASSWORD',
                },
                { index: 3, raw: jsonProduct },
                { index: 4, raw: textProduct },
                {
                  index: 5,
                  raw: `RAW_${input.partner_ref}`,
                  email: null,
                  password: '',
                  two_factor: null,
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (scenario.startsWith('account')) {
        const items = accounts.map((account, index) => {
          const [email, password] = account.split('|') as [string, string];
          const two_factor = `ISOLATED_2FA_${index}`;
          return { index: index + 1, email, password, two_factor, raw: `${account}|${two_factor}` };
        });
        if (scenario === 'account_conflict') items[0]!.password = 'CONTRADICTORY_PASSWORD';
        return new Response(
          JSON.stringify({
            success: true,
            code: 'ORDER_COMPLETED',
            data: {
              order_code: `ORDER_${input.partner_ref}`,
              partner_ref: input.partner_ref,
              product_id: input.product_id,
              quantity: input.quantity,
              currency: 'VND',
              total_amount: 10000 * input.quantity,
              items,
              plain_accounts: items.map((item) => item.raw).join('\n'),
            },
          }),
          { status: 200 },
        );
      }
      if (['json', 'json_timeout', 'json_blocked'].includes(scenario))
        return new Response(
          JSON.stringify({
            success: true,
            code: 'ORDER_COMPLETED',
            data: {
              order_code: `ORDER_${input.partner_ref}`,
              partner_ref: input.partner_ref,
              product_id: input.product_id,
              quantity: input.quantity,
              currency: 'VND',
              total_amount: 10000 * input.quantity,
              items: Array.from({ length: input.quantity }, (_, i) => ({
                index: i + 1,
                raw: jsonProduct,
                key: jsonProduct,
              })),
              plain_accounts: jsonProduct,
            },
          }),
          { status: 200 },
        );
      return new Response(
        JSON.stringify({
          success: true,
          code: 'ORDER_COMPLETED',
          order: {
            order_code: `ORDER_${input.partner_ref}`,
            partner_ref: input.partner_ref,
            status: 'completed',
            product: { product_id: input.product_id },
            quantity: input.quantity,
            unit_price: 10000,
            total_amount: input.quantity * 10000,
            accounts,
          },
        }),
        { status: 201 },
      );
    }
    if (target.origin === 'https://api.telegram.org' && target.pathname.endsWith('/sendDocument')) {
      sends++;
      const form = init?.body as FormData;
      assert.ok(form instanceof FormData);
      assert.equal(form.get('chat_id'), '101');
      assert.equal(form.get('protect_content'), 'true');
      assert.equal(form.get('parse_mode'), null);
      const file = form.get('document') as File;
      const txt = scenario === 'mixed' && file.name.endsWith('-4.txt');
      assert.equal(file.type, txt ? 'text/plain' : 'application/json');
      assert.match(
        file.name,
        scenario === 'mixed' ? /^SS[A-Z0-9]+-(3\.json|4\.txt)$/ : /^SS[A-Z0-9]+-1\.json$/,
      );
      assert.equal(await file.text(), txt ? textProduct : jsonProduct);
      assert.doesNotMatch(String(form.get('caption')), /ISOLATED_NOT_REAL_/);
      assert.doesNotMatch(String(form.get('caption')), /ISOLATED_LINE_/);
      if (scenario === 'json_timeout') throw new Error('ISOLATED_UNKNOWN_DOCUMENT_SEND');
      if (scenario === 'json_blocked')
        return new Response(JSON.stringify({ ok: false, error_code: 403 }), { status: 403 });
      documents.push({
        content: await file.text(),
        filename: file.name,
        caption: String(form.get('caption')),
      });
      return new Response(
        JSON.stringify({
          ok: true,
          result: { message_id: sends, chat: { id: 101, type: 'private' } },
        }),
      );
    }
    if (target.origin === 'https://api.telegram.org' && target.pathname.endsWith('/sendMessage')) {
      sends++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.chat_id, '101');
      assert.equal(body.protect_content, true);
      assert.equal(body.parse_mode, undefined);
      if (scenario === 'send_timeout' || scenario === 'account_timeout')
        throw new Error('ISOLATED_SEND_ACCEPTED_UNKNOWN');
      const code =
        scenario === 'blocked' || scenario === 'account_blocked'
          ? 403
          : scenario === 'bad_format'
            ? 400
            : scenario === 'rate' && sends === 1
              ? 429
              : null;
      if (code)
        return new Response(
          JSON.stringify({ ok: false, error_code: code, parameters: { retry_after: 1 } }),
          { status: code },
        );
      sent.push(body);
      return new Response(
        JSON.stringify({
          ok: true,
          result: { message_id: sends, chat: { id: 101, type: 'private' } },
        }),
      );
    }
    throw new Error('UNEXPECTED_NETWORK_FORBIDDEN');
  };
});
after(async () => {
  globalThis.fetch = originalFetch;
  if (previousMode === undefined) delete process.env.PURCHASE_RUNTIME_MODE;
  else process.env.PURCHASE_RUNTIME_MODE = previousMode;
  if (previousNode === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previousNode;
  await db?.close();
});
beforeEach(async () => {
  await db.pool.query("ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'P08'");
  posts = 0;
  sends = 0;
  sent = [];
  documents = [];
  scenario = 'success';
  await db.pool.query(
    'TRUNCATE categories,customers,orders,worker_jobs,payments,payment_intents,payment_events,payment_event_inbox,payment_notifications,supplier_purchases,fulfillments,reconciliation_cases,purchase_events,synthetic_purchase_authorizations,audit_logs CASCADE',
  );
});
async function runtime() {
  return (await createFulfillmentRuntime(
    db.pool,
    env,
    createSupplierAdapter({
      LIVE_READ_ONLY_CONSENT: 'true',
      SUMISTORE_PARTNER_API_KEY: 'isolated-key',
      SUMISTORE_MIN_INTERVAL_MS: '0',
    }),
  ))!;
}
async function drain() {
  const r = await runtime();
  const worker = createWorkerRunner({
    pool: db.pool,
    workerId: 'isolated',
    handlers: r.handlers,
    liveFulfillmentOnly: true,
    beforeTick: () => r.engine.recover(),
  });
  for (let i = 0; i < 30 && (await worker.tick()); i++) {
    /* bounded */
  }
  return r;
}

test('WALLET order reaches website delivery through the existing worker and restart cannot repurchase', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1, true, {}, 'WEBSITE', 'WALLET');
  assert.equal(fixture.view.status, 'PAID');
  await drain();
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 0);
  const result = await db.pool.query(
    `SELECT o.purchase_state,o.fulfillment_state FROM orders o WHERE o.id=$1`,
    [fixture.orderId],
  );
  assert.deepEqual(result.rows, [{ purchase_state: 'PURCHASED', fulfillment_state: 'DELIVERED' }]);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM wallet_ledger_entries WHERE source_id=$1 AND direction='DEBIT'", [fixture.orderId])).rows[0]!.n, 1);
});

test('WALLET supplier timeout preserves the debit and does not repurchase or refund', async () => {
  scenario = 'timeout';
  const fixture = await isolatedLivePaidFixture(db.pool, 1, true, {}, 'WEBSITE', 'WALLET');
  await drain();
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 0);
  const result = await db.pool.query(
    'SELECT purchase_state,fulfillment_state,refund_state FROM orders WHERE id=$1',
    [fixture.orderId],
  );
  assert.deepEqual(result.rows, [{
    purchase_state: 'RECONCILING', fulfillment_state: 'NOT_READY', refund_state: 'NONE',
  }]);
  await assert.rejects(
    fixture.payment.refundWalletOrder(fixture.orderId, 'test-owner', 'Uncertain supplier outcome'),
    { code: 'REFUND_NOT_ELIGIBLE' },
  );
  const refunds = await db.pool.query('SELECT id FROM wallet_refunds WHERE order_id=$1', [fixture.orderId]);
  assert.equal(refunds.rowCount, 0);
});

test('P01 source binding is immutable and a forged claim cannot dispatch to another supplier', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  const r = await runtime();
  assert.deepEqual(r.supplierRegistry.ids(), ['sumistore', 'canboso', 'vuavia']);
  const claim = await r.engine.claimPurchase();
  assert.ok(claim);
  assert.equal(claim.supplierId, 'sumistore');
  await assert.rejects(r.engine.processPurchase({...claim, supplierId:'canboso'}), /CLAIM_BINDING_MISMATCH/);
  assert.equal(posts, 0);
  await assert.rejects(db.pool.query("UPDATE supplier_purchases SET supplier_id='canboso' WHERE id=$1",[claim.purchaseId]), /SUPPLIER_BINDING_IMMUTABLE/);
  await assert.rejects(db.pool.query("UPDATE orders SET supplier_id='canboso' WHERE id=$1",[fixture.orderId]), /ORDER_SUPPLIER_IMMUTABLE/);
  await r.engine.processPurchase(claim);
  assert.equal(posts,1);
  const binding=(await db.pool.query('SELECT operation_key,request_fingerprint FROM supplier_purchases WHERE id=$1',[claim.purchaseId])).rows[0]!;
  assert.equal(binding.operation_key,`purchase:${fixture.orderId}`);
  assert.match(binding.request_fingerprint,/^[a-f0-9]{64}$/);
});

test('P01 disabling a source blocks a new dispatch without selecting a fallback source', async () => {
  await isolatedLivePaidFixture(db.pool,1);
  const r=await runtime();
  try {
    await db.pool.query("UPDATE suppliers SET status='DISABLED' WHERE id='sumistore'");
    assert.equal(await r.engine.claimPurchase(),null);
    assert.equal(posts,0);
    assert.equal((await db.pool.query("SELECT last_error_code FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!.last_error_code,'SUPPLIER_DISABLED');
  } finally { await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='sumistore'"); }
});

test('a registered purchase provider without fulfillment capability cannot dispatch or fall back', async () => {
  await isolatedLivePaidFixture(db.pool, 1);
  const r = await runtime();
  const engine = new FulfillmentEngine(db.pool, r.supplierRegistry, new TelegramPrivateTransport(env.TELEGRAM_BOT_TOKEN!), {
    enabled: true, mode: 'LIVE', fixtureTag: 'P08_LIVE', testOwnerIds: [],
    currentKeyVersion: env.FULFILLMENT_ENCRYPTION_KEY_VERSION,
    keyring: { [env.FULFILLMENT_ENCRYPTION_KEY_VERSION]: key },
    customer: { callbackSecret: '', maxAgeSeconds: 60, minMarginBps: 0 },
    purchaseAdapters: new SupplierPurchaseAdapters(),
  });
  assert.equal(await engine.claimPurchase(), null);
  assert.equal(posts, 0);
  assert.equal((await db.pool.query("SELECT last_error_code FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!.last_error_code,
    'SUPPLIER_FULFILLMENT_CAPABILITY_UNAVAILABLE');
  assert.equal((await db.pool.query('SELECT 1 FROM supplier_purchases')).rowCount, 0);
});

test('P01 canonical paid/pending supplier order is reconciled with no delivery or purchase retry', async () => {
  const fixture=await isolatedLivePaidFixture(db.pool,1);
  const r=await runtime();
  let calls=0;
  const adapter=r.supplierRegistry.require('sumistore');
  const registry=new SupplierRegistry().register({
    ...adapter,
    getProducts:adapter.getProducts.bind(adapter),getBalance:adapter.getBalance.bind(adapter),
    purchaseProvider:{mode:'LIVE',
      purchase:async()=>{calls++;return {kind:'PENDING',supplierPayment:'paid',supplierOrderCode:'PENDING_ONLY',httpStatus:201,reason:'SUPPLIER_PENDING'};},
      findHistoricalPurchase:async()=>({kind:'NOT_SUPPORTED'}),
    },
  });
  const engine=new FulfillmentEngine(db.pool,registry,new TelegramPrivateTransport(env.TELEGRAM_BOT_TOKEN!),{
    enabled:true,mode:'LIVE',fixtureTag:'P08_LIVE',testOwnerIds:[],
    currentKeyVersion:env.FULFILLMENT_ENCRYPTION_KEY_VERSION,
    keyring:{[env.FULFILLMENT_ENCRYPTION_KEY_VERSION]:key},
    customer:{callbackSecret:'',maxAgeSeconds:60,minMarginBps:0},
  });
  const claim=await engine.claimPurchase();assert.ok(claim);
  await engine.processPurchase(claim);
  assert.equal(calls,1);assert.equal(posts,0);assert.equal(sends,0);
  const outcome=(await db.pool.query(`SELECT o.purchase_state,o.fulfillment_state,a.normalized_outcome,a.response_metadata,s.supplier_order_code
    FROM orders o JOIN supplier_purchases s ON s.order_id=o.id JOIN purchase_attempts a ON a.supplier_purchase_id=s.id WHERE o.id=$1`,[fixture.orderId])).rows[0]!;
  assert.equal(outcome.purchase_state,'RECONCILING');assert.equal(outcome.fulfillment_state,'NOT_READY');
  assert.equal(outcome.normalized_outcome,'PENDING');assert.equal(outcome.response_metadata.supplierPayment,'paid');
  assert.equal(outcome.supplier_order_code,'PENDING_ONLY');
  await engine.recover();assert.equal(await engine.claimPurchase(),null);
  await assert.rejects(engine.processPurchase(claim), /STALE_LEASE/);
  assert.equal(calls,1);
  assert.equal((await db.pool.query("SELECT 1 FROM worker_jobs WHERE kind='DELIVERY'")).rowCount,0);
});

test('P16B production runner hook consumes recovery outbox after ambiguous purchase, then restart does not resend', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  scenario = 'timeout';
  const r = await runtime();
  const worker = createWorkerRunner({
    pool: db.pool,
    workerId: 'p16b-isolated',
    handlers: r.handlers,
    liveFulfillmentOnly: true,
    beforeTick: r.beforeTick,
  });
  await worker.tick();
  assert.equal(posts, 1);
  assert.equal(sends, 0);
  await worker.tick();
  assert.equal(posts, 1);
  assert.equal(sends, 1);
  assert.match(sent[0]!.text, /chưa xác nhận khả năng cung cấp/);
  assert.doesNotMatch(sent[0]!.text, /hết hàng|password|ISOLATED_PASSWORD|ORDER_/);
  const row = (
    await db.pool.query(
      `SELECT n.state,n.telegram_message_id,n.recipient_telegram_snapshot,
    o.payment_state,o.purchase_state,o.fulfillment_state FROM recovery_notifications n JOIN orders o ON o.id=n.order_id WHERE o.id=$1`,
      [fixture.orderId],
    )
  ).rows[0]!;
  assert.deepEqual(row, {
    state: 'SENT',
    telegram_message_id: '1',
    recipient_telegram_snapshot: '101',
    payment_state: 'PAID',
    purchase_state: 'RECONCILING',
    fulfillment_state: 'NOT_READY',
  });
  const restarted = await runtime();
  await restarted.beforeTick();
  assert.equal(sends, 1);
  assert.ok(
    (
      await db.pool.query(
        "SELECT 1 FROM audit_logs WHERE aggregate_id=$1 AND action='RECOVERY_NOTIFICATION_STATE' AND metadata->>'state'='SENT'",
        [fixture.orderId],
      )
    ).rowCount,
  );
});

test('P16B delivered order cancels stale outbox without another Telegram send', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  const previousSends = sends;
  await db.pool.query(
    "INSERT INTO recovery_notifications(order_id,reason_code) VALUES($1,'TIMEOUT')",
    [fixture.orderId],
  );
  const r = await runtime();
  await r.beforeTick();
  assert.equal(sends, previousSends);
  assert.equal(
    (await db.pool.query('SELECT last_error_code FROM recovery_notifications')).rows[0]!
      .last_error_code,
    'STALE_DELIVERED',
  );
});

test('P16B disabled runtime has no consumer; missing notification migration fails closed', async () => {
  assert.equal(
    await createFulfillmentRuntime(db.pool, { ...env, PURCHASE_RUNTIME_MODE: 'disabled' }),
    undefined,
  );
  await db.pool.query(
    'ALTER TABLE recovery_notifications RENAME COLUMN telegram_message_id TO hidden_message_id',
  );
  try {
    await assert.rejects(runtime(), /FULFILLMENT_SCHEMA_OUTDATED/);
  } finally {
    await db.pool.query(
      'ALTER TABLE recovery_notifications RENAME COLUMN hidden_message_id TO telegram_message_id',
    );
  }
});

test('P08 real registered adapters: signed PAID quantities 1/2/3/5/10, replay, encrypted durable payload, private delivery', async () => {
  for (const quantity of [1, 2, 3, 5, 10]) {
    const f = await isolatedLivePaidFixture(db.pool, quantity);
    await Promise.all(Array.from({ length: 10 }, () => f.payment.webhook(f.body)));
    await drain();
    const row = (
      await db.pool.query(
        'SELECT o.purchase_state,o.fulfillment_state,f.ciphertext FROM orders o JOIN fulfillments f ON f.order_id=o.id WHERE o.id=$1',
        [f.orderId],
      )
    ).rows[0]!;
    assert.equal(row.purchase_state, 'PURCHASED');
    assert.equal(row.fulfillment_state, 'DELIVERED');
    assert.doesNotMatch(row.ciphertext.toString('utf8'), /example\.invalid/);
    const parts = (
      await db.pool.query(
        'SELECT * FROM fulfillment_delivery_parts WHERE fulfillment_id=(SELECT id FROM fulfillments WHERE order_id=$1)',
        [f.orderId],
      )
    ).rows;
    assert.ok(parts.every((p) => p.state === 'SENT' && p.message_id));
    assert.match(sent.at(-1)!.text, new RegExp(`${quantity}/${quantity}\\.`));
  }
  assert.equal(posts, 5);
  assert.equal(sends, 5);
  assert.equal(
    (await db.pool.query("SELECT count(*)::int n FROM worker_jobs WHERE kind='PURCHASE'")).rows[0]!
      .n,
    5,
  );
});

test('P08 ten production workers race without duplicate purchase/send; snapshot price changes do not rewrite old order', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 3);
  await db.pool.query('UPDATE store_products SET sale_price_vnd=99000,version=version+1');
  const r = await runtime();
  const workers = Array.from({ length: 10 }, (_, index) =>
    createWorkerRunner({
      pool: db.pool,
      workerId: `worker-${index}`,
      handlers: r.handlers,
      liveFulfillmentOnly: true,
      beforeTick: () => r.engine.recover(),
    }),
  );
  await Promise.all(workers.map((w) => w.tick()));
  await Promise.all(workers.map((w) => w.tick()));
  assert.equal(posts, 1);
  assert.equal(sends, 1);
  assert.equal(
    (
      await db.pool.query('SELECT total_estimate_vnd FROM supplier_purchases WHERE order_id=$1', [
        f.orderId,
      ])
    ).rows[0]!.total_estimate_vnd,
    '30000',
  );
});

test('P08 PENDING/forged webhook/amount mismatch cannot cause supplier POST', async () => {
  for (const change of ['pending', 'forged', 'amount']) {
    const f = await isolatedLivePaidFixture(db.pool, 1, false);
    if (change === 'forged')
      await assert.rejects(f.payment.webhook({ ...f.body, signature: 'invalid' }));
    if (change === 'amount') {
      const data = { ...f.body.data, amount: f.view.amountVnd + 1 };
      await f.payment.webhook({ ...f.body, data, signature: await f.sign(data) });
      assert.equal(
        (await db.pool.query('SELECT payment_state FROM orders WHERE id=$1', [f.orderId])).rows[0]!
          .payment_state,
        'PAYMENT_RECONCILING',
      );
    }
    await drain();
  }
  assert.equal(posts, 0);
  assert.equal(sends, 0);
});

test('P08 timeout/500/429/auth/balance/pending/partial response never repurchases; partial evidence is encrypted', async () => {
  for (const fault of ['timeout', '500', '429', '401', '422', '202', 'partial']) {
    scenario = fault;
    const f = await isolatedLivePaidFixture(db.pool, 2);
    await drain();
    await drain();
    assert.equal(
      (await db.pool.query('SELECT purchase_state FROM orders WHERE id=$1', [f.orderId])).rows[0]!
        .purchase_state,
      'RECONCILING',
    );
    if (fault === 'partial') {
      const p = (
        await db.pool.query(
          'SELECT evidence_ciphertext FROM purchase_attempts WHERE supplier_purchase_id=(SELECT id FROM supplier_purchases WHERE order_id=$1)',
          [f.orderId],
        )
      ).rows[0]!;
      assert.ok(p.evidence_ciphertext);
      assert.doesNotMatch(p.evidence_ciphertext.toString('utf8'), /example\.invalid/);
    }
  }
  assert.equal(posts, 7);
  assert.equal(sends, 0);
});

test('P08 long delivery persists every part; 429 resumes without repurchase, 403/400/timeout stops', async () => {
  scenario = 'long';
  const long = await isolatedLivePaidFixture(db.pool, 10);
  await drain();
  assert.equal(posts, 1);
  assert.ok(sends > 1);
  assert.ok(sent.every((p) => p.text.length <= 3500));
  const all = sent.map((p) => p.text).join('\n');
  for (let i = 1; i <= 10; i++) assert.match(all, new RegExp(`${i}/10\\.`));
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [long.orderId]))
      .rows[0]!.fulfillment_state,
    'DELIVERED',
  );
  for (const fault of ['rate', 'blocked', 'bad_format', 'send_timeout']) {
    scenario = fault;
    sends = 0;
    const f = await isolatedLivePaidFixture(db.pool, 1);
    await drain();
    if (fault === 'rate') {
      await db.pool.query(
        "UPDATE worker_jobs SET next_run_at=now() WHERE aggregate_id=$1 AND kind='DELIVERY'",
        [f.orderId],
      );
      await drain();
      assert.equal(sends, 2);
    } else {
      await drain();
      assert.equal(sends, 1);
    }
  }
  assert.equal(posts, 5);
});

test('P08 expired dispatch fences late completion and never generic requeues secret sends', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1);
  const r = await runtime();
  const job = (await claimJob(db.pool, 'crash', ['PURCHASE'], 60, true))!;
  const claim = (await r.engine.claimPurchase(job))!;
  await db.pool.query(
    "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=$1",
    [job.id],
  );
  await r.engine.recover();
  await assert.rejects(r.engine.processPurchase(claim), /STALE_LEASE/);
  await drain();
  assert.equal(posts, 0);
  const f2 = await isolatedLivePaidFixture(db.pool, 1);
  const purchase = (await r.engine.claimPurchase())!;
  await r.engine.processPurchase(purchase);
  const delivery = (await r.engine.claimDelivery())!;
  await db.pool.query(
    "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=$1",
    [delivery.jobId],
  );
  await recoverExpiredJobs(db.pool);
  assert.equal(
    (await db.pool.query('SELECT state FROM worker_jobs WHERE id=$1', [delivery.jobId])).rows[0]!
      .state,
    'RUNNING',
  );
  await r.engine.recover();
  await drain();
  assert.equal(sends, 0);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f2.orderId])).rows[0]!
      .fulfillment_state,
    'DELIVERY_UNCERTAIN',
  );
  assert.ok(f.orderId);
});
test('P08 recovery batches purchase locks, handles missing purchases, and is safe under concurrent recovery', async () => {
  const first = await isolatedLivePaidFixture(db.pool, 1), second = await isolatedLivePaidFixture(db.pool, 1), third = await isolatedLivePaidFixture(db.pool, 1), r = await runtime();
  const firstClaim = (await r.engine.claimPurchase())!;
  const secondJob = (await db.pool.query("SELECT id FROM worker_jobs WHERE aggregate_id=$1 AND kind='PURCHASE'", [second.orderId])).rows[0]!;
  await db.pool.query("UPDATE worker_jobs SET state='RUNNING',attempts=1,locked_by='missing-purchase-test',lease_token=gen_random_uuid(),lease_expires_at=now()-interval '1 second',payload=$2::jsonb WHERE id=$1", [secondJob.id, JSON.stringify({ phase: 'P08_LIVE' })]);
  const thirdClaim = (await r.engine.claimPurchase())!, claims = [firstClaim, { jobId: secondJob.id, orderId: second.orderId }, thirdClaim], orderIds = claims.map((claim) => claim.orderId);
  await db.pool.query("UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=ANY($1::uuid[])", [claims.map((claim) => claim.jobId)]);
  const recovered = await Promise.all([r.engine.recover(), r.engine.recover()]);
  assert.equal(recovered[0]! + recovered[1]!, 3);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM reconciliation_cases WHERE order_id=$1 AND reason_code='PURCHASE_CLAIM_LOST'", [second.orderId])).rows[0].n, 1);
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM purchase_events WHERE order_id=ANY($1::uuid[]) AND kind='LEASE_RECOVERY'", [orderIds])).rows[0].n, 3);
  assert.ok(first.orderId !== third.orderId);
});
test('P08 recovery rolls back all state and audit changes when review persistence fails', async () => {
  const fixture = await isolatedLivePaidFixture(db.pool, 1), r = await runtime(), claim = (await r.engine.claimPurchase())!;
  await db.pool.query("UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=$1", [claim.jobId]);
  await db.pool.query("CREATE OR REPLACE FUNCTION fail_recovery_review() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'RECOVERY_REVIEW_FAILURE'; END $$;");
  await db.pool.query('CREATE TRIGGER fail_recovery_review_trigger BEFORE INSERT ON reconciliation_cases FOR EACH ROW EXECUTE FUNCTION fail_recovery_review()');
  try { await assert.rejects(r.engine.recover(), /RECOVERY_REVIEW_FAILURE/); } finally { await db.pool.query('DROP TRIGGER fail_recovery_review_trigger ON reconciliation_cases'); await db.pool.query('DROP FUNCTION fail_recovery_review()'); }
  assert.deepEqual((await db.pool.query('SELECT state,last_error_code FROM worker_jobs WHERE id=$1', [claim.jobId])).rows[0], { state: 'RUNNING', last_error_code: null });
  assert.equal((await db.pool.query('SELECT state FROM supplier_purchases WHERE order_id=$1', [fixture.orderId])).rows[0].state, 'PURCHASING');
});

test('P08 migration repeatability, historical backlog guard and startup fail closed', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query("UPDATE fulfillment_runtime_control SET cutover_at=now()+interval '1 hour'");
  await drain();
  assert.equal(posts, 0);
  await db.pool.query(
    await readFile(
      new URL('../../../supabase/migrations/0018_production_fulfillment.sql', import.meta.url),
      'utf8',
    ),
  );
  await drain();
  assert.equal(posts, 0);
  await db.pool.query(
    "INSERT INTO fulfillment_backlog_authorizations(order_id,approved_by,reason) VALUES($1,'test:owner','isolated recovery')",
    [f.orderId],
  );
  await drain();
  assert.equal(posts, 1);
  await assert.rejects(
    createFulfillmentRuntime(db.pool, { ...env, FULFILLMENT_ENCRYPTION_KEY_BASE64: '' }),
    /CONFIG_INVALID/,
  );
  await db.pool.query('UPDATE fulfillment_runtime_control SET cutover_at=now()');
});

test('P08 crash after supplier success before fulfillment commit preserves encrypted evidence and never POSTs again', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1);
  await db.pool.query(
    "CREATE FUNCTION p08_fail_fulfill() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'ISOLATED_COMMIT_FAILURE'; END $$; CREATE TRIGGER p08_fail BEFORE INSERT ON fulfillments FOR EACH ROW EXECUTE FUNCTION p08_fail_fulfill()",
  );
  await drain();
  assert.equal(posts, 1);
  const row = (
    await db.pool.query(
      'SELECT evidence_ciphertext FROM purchase_attempts WHERE supplier_purchase_id=(SELECT id FROM supplier_purchases WHERE order_id=$1)',
      [f.orderId],
    )
  ).rows[0]!;
  assert.ok(row.evidence_ciphertext);
  assert.doesNotMatch(row.evidence_ciphertext.toString('utf8'), /example\.invalid/);
  await db.pool.query('DROP TRIGGER p08_fail ON fulfillments; DROP FUNCTION p08_fail_fulfill()');
  await db.pool.query(
    "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE state='RUNNING'",
  );
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 0);
  assert.equal(
    (await db.pool.query('SELECT purchase_state FROM orders WHERE id=$1', [f.orderId])).rows[0]!
      .purchase_state,
    'RECONCILING',
  );
});

test('P08 crash after Telegram accepted before commit becomes SEND_UNKNOWN; forged owner/part fails before sending', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1);
  const r = await runtime();
  const purchase = (await r.engine.claimPurchase())!;
  await r.engine.processPurchase(purchase);
  const delivery = (await r.engine.claimDelivery())!;
  await assert.rejects(
    r.engine.processDelivery({ ...delivery, ownerId: '202' }),
    /CLAIM_BINDING_MISMATCH/,
  );
  await assert.rejects(
    r.engine.processDelivery({ ...delivery, partNo: 2 }),
    /CLAIM_BINDING_MISMATCH/,
  );
  await db.pool.query(
    "CREATE FUNCTION p08_fail_send() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.state='SENT' THEN RAISE EXCEPTION 'ISOLATED_SEND_COMMIT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER p08_fail_send BEFORE UPDATE ON fulfillment_delivery_parts FOR EACH ROW EXECUTE FUNCTION p08_fail_send()",
  );
  await assert.rejects(r.engine.processDelivery(delivery), /ISOLATED_SEND_COMMIT_FAILURE/);
  assert.equal(sends, 1);
  await db.pool.query(
    'DROP TRIGGER p08_fail_send ON fulfillment_delivery_parts; DROP FUNCTION p08_fail_send()',
  );
  await db.pool.query(
    "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE state='RUNNING'",
  );
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 1);
  assert.equal(
    (
      await db.pool.query(
        'SELECT state FROM fulfillment_delivery_parts WHERE fulfillment_id=(SELECT id FROM fulfillments WHERE order_id=$1)',
        [f.orderId],
      )
    ).rows[0]!.state,
    'SEND_UNKNOWN',
  );
});

test('P08 owner operations retry confirmed non-send only, refuse uncertain/active, audit manual review', async () => {
  const repo = new FulfillmentReadRepository(db.pool);
  scenario = 'blocked';
  const f = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  assert.equal(sends, 1);
  assert.deepEqual(await repo.retryDelivery(f.orderId, 'test:owner'), { queued: true });
  scenario = 'success';
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 2);
  await assert.rejects(repo.retryDelivery(f.orderId, 'test:owner'), /DELIVERY_RETRY_UNSAFE/);
  scenario = 'send_timeout';
  const unknown = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  await assert.rejects(repo.retryDelivery(unknown.orderId, 'test:owner'), /DELIVERY_RETRY_UNSAFE/);
  scenario = 'success';
  const queued = await isolatedLivePaidFixture(db.pool, 1);
  assert.deepEqual(await repo.manualReview(queued.orderId, 'test:owner'), { review: true });
  await drain();
  assert.equal(posts, 2);
  assert.equal(
    (
      await db.pool.query('SELECT status FROM reconciliation_cases WHERE order_id=$1', [
        queued.orderId,
      ])
    ).rows[0]!.status,
    'OPEN',
  );
  const active = await isolatedLivePaidFixture(db.pool, 1);
  const job = await claimJob(db.pool, 'active', ['PURCHASE'], 60, true);
  assert.equal(job?.aggregateId, active.orderId);
  await assert.rejects(
    repo.manualReview(active.orderId, 'test:owner'),
    /MANUAL_REVIEW_UNAVAILABLE/,
  );
  const audit = (
    await db.pool.query("SELECT action,metadata FROM audit_logs WHERE action LIKE 'FULFILLMENT_%'")
  ).rows;
  assert.ok(audit.length >= 2);
  assert.doesNotMatch(JSON.stringify(audit), /example\.invalid|ciphertext/);
});

test('P08 same credential across live orders is escrowed and never delivered twice', async () => {
  scenario = 'duplicate_credential';
  await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  const second = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  await db.pool.query(
    "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE state='RUNNING'",
  );
  await drain();
  assert.equal(posts, 2);
  assert.equal(sends, 1);
  assert.equal(
    (await db.pool.query('SELECT purchase_state FROM orders WHERE id=$1', [second.orderId]))
      .rows[0]!.purchase_state,
    'RECONCILING',
  );
  assert.ok(
    (
      await db.pool.query(
        'SELECT evidence_ciphertext FROM purchase_attempts WHERE supplier_purchase_id=(SELECT id FROM supplier_purchases WHERE order_id=$1)',
        [second.orderId],
      )
    ).rows[0]!.evidence_ciphertext,
  );
});

test('P08 startup requires the key version of encrypted supplier evidence even without fulfillment', async () => {
  scenario = 'partial';
  const f = await isolatedLivePaidFixture(db.pool, 2);
  await drain();
  assert.equal(
    (await db.pool.query('SELECT 1 FROM fulfillments WHERE order_id=$1', [f.orderId])).rowCount,
    0,
  );
  await db.pool.query(
    "UPDATE purchase_attempts SET evidence_key_version='previous_key' WHERE evidence_ciphertext IS NOT NULL",
  );
  await assert.rejects(runtime(), /FULFILLMENT_PREVIOUS_KEY_REQUIRED/);
  assert.equal(posts, 1);
  assert.equal(sends, 0);
});

test('P08 Telegram cancels oversized response streams and rejects invalid message confirmation', async () => {
  const fixtureFetch = globalThis.fetch;
  let cancelled = false;
  let reads = 0;
  const transport = new TelegramPrivateTransport(env.TELEGRAM_BOT_TOKEN!);
  const delivery = {
    ownerId: '101',
    text: 'ISOLATED_PAYLOAD',
    dedupeMarker: 'isolated',
    disableLinkPreviews: true as const,
  };
  try {
    globalThis.fetch = async () =>
      new Response(
        new ReadableStream<Uint8Array>(
          {
            pull(controller) {
              reads++;
              if (reads <= 10) controller.enqueue(new Uint8Array(32768));
              else controller.close();
            },
            cancel() {
              cancelled = true;
            },
          },
          { highWaterMark: 0 },
        ),
      );
    assert.deepEqual(await transport.sendPrivate(delivery), {
      kind: 'UNCERTAIN',
      reason: 'TRANSPORT_UNKNOWN',
    });
    assert.equal(cancelled, true);
    assert.ok(reads < 10);
    for (const result of [
      { message_id: 0, chat: { id: 101, type: 'private' } },
      { message_id: 1, chat: { id: -101, type: 'group' } },
      { message_id: 1, chat: { id: 202, type: 'private' } },
    ]) {
      globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, result }));
      assert.deepEqual(await transport.sendPrivate(delivery), {
        kind: 'UNCERTAIN',
        reason: 'TRANSPORT_UNKNOWN',
      });
    }
  } finally {
    globalThis.fetch = fixtureFetch;
  }
});

test('mixed product representations deliver exact key/account/text/JSON parts automatically without manual recovery', async () => {
  scenario = 'mixed';
  const f = await isolatedLivePaidFixture(db.pool, 5);
  await drain();
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 5);
  assert.equal(sent.length, 3);
  assert.equal(documents.length, 2);
  const ref = (
    await db.pool.query('SELECT partner_ref FROM supplier_purchases WHERE order_id=$1', [f.orderId])
  ).rows[0]!.partner_ref;
  assert.ok(sent[0]!.text.includes(`KEY_${ref}`));
  assert.ok(sent[1]!.text.includes(`${ref}@example.invalid|ISOLATED_PASSWORD`));
  assert.ok(sent[2]!.text.includes(`RAW_${ref}`));
  assert.deepEqual(
    documents.map((document) => [document.filename, document.content]),
    [
      [`${f.view.publicCode}-3.json`, jsonProduct],
      [`${f.view.publicCode}-4.txt`, textProduct],
    ],
  );
  const parts = (
    await db.pool.query(
      'SELECT d.part_no,d.state FROM fulfillment_delivery_parts d JOIN fulfillments f ON f.id=d.fulfillment_id WHERE f.order_id=$1 ORDER BY d.part_no',
      [f.orderId],
    )
  ).rows;
  assert.deepEqual(
    parts.map((part) => [part.part_no, part.state]),
    [1, 2, 3, 4, 5].map((index) => [index, 'SENT']),
  );
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId])).rows[0]!
      .fulfillment_state,
    'DELIVERED',
  );
});

test('observed 200 email/password/2FA accounts without key complete the automatic paid-to-delivery flow', async () => {
  scenario = 'account';
  for (const quantity of [1, 2, 3, 5, 10]) {
    const previousPosts = posts;
    const previousSends = sends;
    const f = await isolatedLivePaidFixture(db.pool, quantity);
    await drain();
    await drain();
    assert.equal(posts, previousPosts + 1);
    assert.equal(sends, previousSends + 1);
    assert.equal(documents.length, 0);
    const raw = sent[sent.length - 1]!.text;
    const ref = (
      await db.pool.query('SELECT partner_ref FROM supplier_purchases WHERE order_id=$1', [
        f.orderId,
      ])
    ).rows[0]!.partner_ref;
    for (let index = 0; index < quantity; index++)
      assert.ok(
        raw.includes(
          `test-${ref}-${index}@example.invalid|${'x'.repeat(10)}|ISOLATED_2FA_${index}`,
        ),
      );
    assert.equal(
      (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId]))
        .rows[0]!.fulfillment_state,
      'DELIVERED',
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT 1 FROM audit_logs WHERE aggregate_id=$1 AND action='FULFILLMENT_RECONCILE_EVIDENCE'",
          [f.orderId],
        )
      ).rowCount,
      0,
    );
  }
});

for (const fault of ['account_conflict', 'account_blocked', 'account_timeout']) {
  test(`observed 200 account ${fault} stops safely without repurchase or blind resend`, async () => {
    scenario = fault;
    const f = await isolatedLivePaidFixture(db.pool, 1);
    await drain();
    await drain();
    assert.equal(posts, 1);
    assert.equal(sends, fault === 'account_conflict' ? 0 : 1);
    const row = (
      await db.pool.query('SELECT purchase_state,fulfillment_state FROM orders WHERE id=$1', [
        f.orderId,
      ])
    ).rows[0]!;
    assert.equal(row.purchase_state, fault === 'account_conflict' ? 'RECONCILING' : 'PURCHASED');
    assert.equal(
      row.fulfillment_state,
      fault === 'account_conflict'
        ? 'NOT_READY'
        : fault === 'account_blocked'
          ? 'DELIVERY_FAILED'
          : 'DELIVERY_UNCERTAIN',
    );
    if (fault === 'account_timeout')
      await assert.rejects(
        new FulfillmentReadRepository(db.pool).retryDelivery(f.orderId, 'test:owner'),
      );
  });
}

for (const fault of ['json', 'json_blocked', 'json_timeout']) {
  test(`observed 200 JSON fulfillment: ${fault} sends the exact private file once without repurchase`, async () => {
    scenario = fault;
    const f = await isolatedLivePaidFixture(db.pool, 1);
    const previousPosts = posts,
      previousSends = sends;
    await drain();
    await drain();
    assert.equal(posts, previousPosts + 1);
    assert.equal(sends, previousSends + 1);
    const state = (
      await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId])
    ).rows[0]!.fulfillment_state;
    assert.equal(
      state,
      fault === 'json'
        ? 'DELIVERED'
        : fault === 'json_blocked'
          ? 'DELIVERY_FAILED'
          : 'DELIVERY_UNCERTAIN',
    );
    assert.equal(documents.length, fault === 'json' ? 1 : 0);
    if (fault === 'json') assert.equal(documents[0]!.content, jsonProduct);
    else {
      const part = (
        await db.pool.query(
          'SELECT d.state FROM fulfillment_delivery_parts d JOIN fulfillments f ON f.id=d.fulfillment_id WHERE f.order_id=$1',
          [f.orderId],
        )
      ).rows[0]!;
      assert.equal(part.state, fault === 'json_timeout' ? 'SEND_UNKNOWN' : 'PENDING');
      if (fault === 'json_timeout')
        await assert.rejects(
          new FulfillmentReadRepository(db.pool).retryDelivery(f.orderId, 'test:owner'),
        );
      await drain();
      assert.equal(sends, previousSends + 1);
      assert.equal(posts, previousPosts + 1);
    }
  });
}

for (const format of ['json', 'account']) {
  test(`stored ${format} evidence has a read-only preview and recovers the original owner with zero new POSTs`, async () => {
    const product =
      format === 'json' ? jsonProduct : 'fixture@example.invalid|ISOLATED_PASSWORD|ISOLATED_2FA';
    scenario = 'partial';
    const f = await isolatedLivePaidFixture(db.pool, 1);
    await drain();
    const r = await runtime();
    await assert.rejects(
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner'),
      /EVIDENCE_NOT_CONFIRMED/,
    );
    const s = (
      await db.pool.query('SELECT * FROM supplier_purchases WHERE order_id=$1', [f.orderId])
    ).rows[0]!;
    const evidence = {
      success: true,
      code: 'ORDER_COMPLETED',
      data: {
        order_code: `ORDER_${s.partner_ref}`,
        partner_ref: s.partner_ref,
        product_id: s.supplier_product_id,
        quantity: 1,
        currency: 'VND',
        total_amount: 10000,
        items: [
          format === 'json'
            ? { index: 1, raw: product, key: product }
            : {
                index: 1,
                raw: product,
                email: 'fixture@example.invalid',
                password: 'ISOLATED_PASSWORD',
                two_factor: 'ISOLATED_2FA',
              },
        ],
        plain_accounts: product,
      },
    };
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), nonce);
    cipher.setAAD(
      Buffer.from(
        JSON.stringify([
          'sumistore-fulfillment-v1',
          env.FULFILLMENT_ENCRYPTION_KEY_VERSION,
          `${f.orderId}:101`,
        ]),
      ),
    );
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(evidence), 'utf8'),
      cipher.final(),
    ]);
    await db.pool.query(
      'UPDATE purchase_attempts SET http_status=200,evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4 WHERE supplier_purchase_id=$1',
      [s.id, ciphertext, nonce, cipher.getAuthTag()],
    );
    await db.pool.query(
      "UPDATE customers SET telegram_user_id='202' WHERE id=(SELECT customer_id FROM orders WHERE id=$1)",
      [f.orderId],
    );
    await assert.rejects(
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner'),
      /EVIDENCE_RECOVERY_INELIGIBLE/,
    );
    await db.pool.query(
      "UPDATE customers SET telegram_user_id='101' WHERE id=(SELECT customer_id FROM orders WHERE id=$1)",
      [f.orderId],
    );
    await db.pool.query(
      'UPDATE payment_event_inbox SET signature_verified=false WHERE event_key=(SELECT provider_event_id FROM payments WHERE order_id=$1)',
      [f.orderId],
    );
    await assert.rejects(
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner'),
      /EVIDENCE_RECOVERY_UNAVAILABLE/,
    );
    await db.pool.query(
      'UPDATE payment_event_inbox SET signature_verified=true WHERE event_key=(SELECT provider_event_id FROM payments WHERE order_id=$1)',
      [f.orderId],
    );
    await db.pool.query(
      'UPDATE purchase_attempts SET evidence_auth_tag=$2 WHERE supplier_purchase_id=$1',
      [s.id, Buffer.alloc(16)],
    );
    await assert.rejects(
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner'),
      /EVIDENCE_RECOVERY_INVALID/,
    );
    await db.pool.query(
      'UPDATE purchase_attempts SET evidence_auth_tag=$2 WHERE supplier_purchase_id=$1',
      [s.id, cipher.getAuthTag()],
    );
    const fingerprint = createHmac('sha256', Buffer.from(key, 'base64'))
      .update(product)
      .digest('hex');
    await db.pool.query(
      'INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id) VALUES($1,$2)',
      [fingerprint, f.orderId],
    );
    await assert.rejects(
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner'),
      /DUPLICATE_ENTITLEMENT/,
    );
    await db.pool.query('DELETE FROM fulfillment_entitlement_claims WHERE fingerprint=$1', [
      fingerprint,
    ]);
    const summary = await r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner');
    assert.deepEqual(summary, {
      ready: true,
      publicCode: f.view.publicCode,
      quantity: 1,
      parts: 1,
      attachments: format === 'json' ? 1 : 0,
      supplierPosts: 0,
      reconciled: false,
    });
    assert.equal(
      (await db.pool.query('SELECT 1 FROM fulfillments WHERE order_id=$1', [f.orderId])).rowCount,
      0,
    );
    assert.equal(sends, 0);
    assert.doesNotMatch(JSON.stringify(summary), /ISOLATED_NOT_REAL/);
    const attempts = posts;
    const outcomes = await Promise.allSettled([
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner', false),
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner', false),
    ]);
    assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
    scenario = format === 'json' ? 'json' : 'account';
    await drain();
    assert.equal(posts, attempts);
    assert.equal(sends, 1);
    if (format === 'json') assert.equal(documents[0]!.content, product);
    else {
      assert.equal(documents.length, 0);
      assert.ok(sent[0]!.text.includes(product));
    }
    assert.equal(
      (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId]))
        .rows[0]!.fulfillment_state,
      'DELIVERED',
    );
    await assert.rejects(
      r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner', false),
      /EVIDENCE_RECOVERY_UNAVAILABLE/,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM purchase_events WHERE order_id=$1 AND kind='PURCHASE_RECONCILED'",
          [f.orderId],
        )
      ).rows[0]!.n,
      1,
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM audit_logs WHERE aggregate_id=$1 AND action='FULFILLMENT_RECONCILE_EVIDENCE' AND metadata->>'actor'='test:owner'",
          [f.orderId],
        )
      ).rows[0]!.n,
      1,
    );
  });
}

test('evidence recovery accepts authenticated canonical escrow, retained keys, and fences every key fingerprint', async () => {
  scenario = 'partial';
  const f = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  const row = (
    await db.pool.query('SELECT * FROM supplier_purchases WHERE order_id=$1', [f.orderId])
  ).rows[0]!;
  const product = 'RECOVERY_EXACT_KEY';
  const sealed = encryptUtf8(
    JSON.stringify({
      kind: 'CONFIRMED',
      httpStatus: 200,
      supplierOrderCode: `ORDER_${row.partner_ref}`,
      items: [product],
    }),
    key,
    env.FULFILLMENT_ENCRYPTION_KEY_VERSION,
    `${f.orderId}:101`,
  );
  await db.pool.query(
    `UPDATE purchase_attempts SET http_status=200,evidence_ciphertext=$2,evidence_nonce=$3,evidence_auth_tag=$4,evidence_key_version=$5
    WHERE supplier_purchase_id=$1`,
    [
      row.id,
      Buffer.from(sealed.ciphertext, 'base64'),
      Buffer.from(sealed.nonce, 'base64'),
      Buffer.from(sealed.authTag, 'base64'),
      env.FULFILLMENT_ENCRYPTION_KEY_VERSION,
    ],
  );
  const rotated = randomBytes(32).toString('base64');
  const engine = new FulfillmentEngine(
    db.pool,
    new LivePartnerPurchaseProvider({ apiKey: 'isolated-key' }),
    new TelegramPrivateTransport(env.TELEGRAM_BOT_TOKEN!),
    {
      enabled: true,
      mode: 'LIVE',
      fixtureTag: 'P08_LIVE',
      testOwnerIds: [],
      currentKeyVersion: 'rotated',
      keyring: { [env.FULFILLMENT_ENCRYPTION_KEY_VERSION]: key, rotated },
      customer: { callbackSecret: '', maxAgeSeconds: 60, minMarginBps: 0 },
    },
  );
  const fingerprint = createHmac('sha256', Buffer.from(key, 'base64'))
    .update(product)
    .digest('hex');
  // A provider's unrecognized body cannot impersonate internal canonical escrow.
  await assert.rejects(
    engine.reconcilePurchaseEvidence(f.orderId, 'test:rotated'),
    /EVIDENCE_NOT_CONFIRMED/,
  );
  await db.pool.query(
    `UPDATE purchase_attempts SET response_metadata=response_metadata || '{"evidenceFormat":"CANONICAL_V1"}'::jsonb WHERE supplier_purchase_id=$1`,
    [row.id],
  );
  // Missing SumiStore references may be recovered from authenticated exact evidence;
  // a known reference must always match, even for that capability.
  await db.pool.query('UPDATE supplier_purchases SET supplier_order_code=$2 WHERE id=$1', [row.id, 'WRONG_KNOWN_REFERENCE']);
  await assert.rejects(engine.reconcilePurchaseEvidence(f.orderId, 'test:rotated'), /SUPPLIER_REFERENCE_MISMATCH/);
  await db.pool.query('UPDATE supplier_purchases SET supplier_order_code=NULL WHERE id=$1', [row.id]);
  await db.pool.query(
    'INSERT INTO fulfillment_entitlement_claims(fingerprint,order_id) VALUES($1,$2)',
    [fingerprint, f.orderId],
  );
  await assert.rejects(
    engine.reconcilePurchaseEvidence(f.orderId, 'test:rotated'),
    /DUPLICATE_ENTITLEMENT/,
  );
  await db.pool.query('DELETE FROM fulfillment_entitlement_claims WHERE fingerprint=$1', [
    fingerprint,
  ]);
  const preview = await engine.reconcilePurchaseEvidence(f.orderId, 'test:rotated');
  assert.equal(preview.ready, true);
  assert.equal(
    (await db.pool.query('SELECT 1 FROM fulfillments WHERE order_id=$1', [f.orderId])).rowCount,
    0,
  );
  await engine.reconcilePurchaseEvidence(f.orderId, 'test:rotated', false);
  assert.equal(
    (await db.pool.query('SELECT key_version FROM fulfillments WHERE order_id=$1', [f.orderId]))
      .rows[0]!.key_version,
    'rotated',
  );
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int n FROM fulfillment_entitlement_claims WHERE order_id=$1',
        [f.orderId],
      )
    ).rows[0]!.n,
    2,
  );
  assert.equal(posts, 1);
  assert.equal(sends, 0);
});
