import { unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import { parseEnv } from '@sumistore/config';
import { createSupplierAdapter } from '@sumistore/sumistore';
import { isolatedLivePaidFixture } from '@sumistore/fulfillment/testing';
import { FulfillmentReadRepository, type PrivateDelivery } from '@sumistore/fulfillment';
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
let lockProbeError: string | null = null;
let scenario = 'success';
let sent: Array<{
  chat_id: string;
  text: string;
  protect_content: boolean;
  entities?: PrivateDelivery['entities'];
  reply_markup?: PrivateDelivery['replyMarkup'];
}> = [];
let documents: Array<{ entries: Record<string, Uint8Array>; filename: string; caption: string }> =
  [];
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
      } catch (error) {
        lockProbeError = (error as { code?: string }).code ?? 'PROBE_FAILED';
        throw error;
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
      if (scenario.startsWith('file_')) {
        accounts[0] = JSON.stringify({
          __delivery_entitlement_v1: 'file',
          filename: 'supplier.data',
          mimeType: 'application/x-supplier',
          base64: Buffer.from([0, 255, 1, 10]).toString('base64'),
        });
      }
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
      if (scenario.startsWith('file_')) {
        assert.equal(file.name, 'supplier.data');
        assert.equal(file.type, 'application/octet-stream');
        assert.deepEqual(Buffer.from(await file.arrayBuffer()), Buffer.from([0, 255, 1, 10]));
        if (scenario === 'file_timeout') throw new Error('ISOLATED_UNKNOWN_DOCUMENT_SEND');
        if (scenario === 'file_rejected')
          return Response.json({ ok: false, error_code: 400 }, { status: 400 });
        return Response.json({ ok: true, result: { message_id: sends, chat: { id: 101, type: 'private' } } });
      }
      assert.equal(file.type, 'application/zip');
      assert.match(file.name, /^SumiStore_SS[A-Z0-9]+\.zip$/);
      const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
      assert.ok(entries['README.txt']);
      assert.doesNotMatch(String(form.get('caption')), /ISOLATED_|example.invalid/);
      if (scenario === 'zip_timeout') throw new Error('ISOLATED_UNKNOWN_DOCUMENT_SEND');
      const error =
        scenario === 'zip_blocked'
          ? 403
          : scenario === 'zip_bad'
            ? 400
            : scenario === 'zip_rate' && sends === 2
              ? 429
              : null;
      if (error)
        return new Response(
          JSON.stringify({ ok: false, error_code: error, parameters: { retry_after: 1 } }),
          { status: error },
        );
      documents.push({ entries, filename: file.name, caption: String(form.get('caption')) });
      if (scenario === 'zip_lease')
        await db.pool.query(
          "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE kind='DELIVERY' AND state='RUNNING'",
        );
      if (scenario === 'zip_commit')
        await db.pool.query(
          "CREATE FUNCTION fail_zip_ack() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.state='SENT' AND NEW.part_kind='CREDENTIAL_ZIP_DOCUMENT' THEN RAISE EXCEPTION 'ISOLATED_COMMIT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_zip_ack BEFORE UPDATE ON fulfillment_delivery_parts FOR EACH ROW EXECUTE FUNCTION fail_zip_ack()",
        );
      return new Response(
        JSON.stringify({
          ok: true,
          result: {
            message_id: scenario === 'zip_missing_id' ? 0 : sends,
            chat: { id: scenario === 'zip_wrong_chat' ? 202 : 101, type: 'private' },
          },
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
  await db.pool.query("ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'ZIP_V1'");
  posts = 0;
  sends = 0;
  lockProbeError = null;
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

test('P09 signed PAID quantities 1/2/3/5/10: one purchase, info and complete ZIP, all ACKs', async () => {
  for (const qty of [1, 2, 3, 5, 10]) {
    const f = await isolatedLivePaidFixture(db.pool, qty);
    await Promise.all(Array.from({ length: 10 }, () => f.payment.webhook(f.body)));
    await drain();
    const doc = documents.at(-1)!;
    const entries = Object.keys(doc.entries);
    assert.equal(entries.length, qty + 1);
    for (let i = 0; i < qty; i++) {
      const content = Buffer.from(
        doc.entries[`account_${String(i + 1).padStart(2, '0')}.txt`]!,
      ).toString('utf8');
      assert.equal(
        content,
        `test-SS_${f.orderId.replaceAll('-', '')}-${i}@example.invalid|xxxxxxxxxx`,
      );
      assert.ok(!sent.at(-1)!.text.includes(content));
    }
    assert.match(doc.caption, new RegExp(`${qty} sản phẩm`));
    assert.ok(doc.filename.includes(f.view.publicCode));
    const row = (
      await db.pool.query(
        'SELECT o.fulfillment_state,f.ciphertext FROM orders o JOIN fulfillments f ON f.order_id=o.id WHERE o.id=$1',
        [f.orderId],
      )
    ).rows[0]!;
    assert.equal(row.fulfillment_state, 'DELIVERED');
    assert.doesNotMatch(row.ciphertext.toString('utf8'), /example.invalid/);
    const parts = (
      await db.pool.query(
        'SELECT p.* FROM fulfillment_delivery_parts p JOIN fulfillments f ON f.id=p.fulfillment_id WHERE f.order_id=$1 ORDER BY part_no',
        [f.orderId],
      )
    ).rows;
    assert.deepEqual(
      parts.map((p) => p.part_kind),
      ['PRODUCT_INFO_MESSAGE', 'CREDENTIAL_ZIP_DOCUMENT'],
    );
    assert.ok(parts.every((p) => p.state === 'SENT' && Number(p.message_id) > 0));
    assert.doesNotMatch(
      JSON.stringify(await new FulfillmentReadRepository(db.pool).detail(f.orderId)),
      /example.invalid|ISOLATED_PASSWORD|ciphertext/,
    );
  }
  assert.equal(posts, 5);
  assert.equal(sends, 10);
});

for (const [fault, expected] of [
  ['file_success', 'DELIVERED'],
  ['file_rejected', 'DELIVERY_FAILED'],
  ['file_timeout', 'DELIVERY_UNCERTAIN'],
] as const) {
  test(`single supplier file: ${fault} results in ${expected}`, async () => {
    scenario = fault;
    const fixture = await isolatedLivePaidFixture(db.pool, 1);
    await drain();
    const row = (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [fixture.orderId])).rows[0]!;
    assert.equal(row.fulfillment_state, expected);
    const parts = (await db.pool.query(
      'SELECT p.state FROM fulfillment_delivery_parts p JOIN fulfillments f ON f.id=p.fulfillment_id WHERE f.order_id=$1 ORDER BY part_no',
      [fixture.orderId],
    )).rows;
    assert.equal(parts[0]!.state, 'SENT');
    assert.equal(parts[1]!.state === 'SENT', expected === 'DELIVERED');
    if (expected === 'DELIVERY_UNCERTAIN')
      await assert.rejects(new FulfillmentReadRepository(db.pool).retryDelivery(fixture.orderId, 'isolated-owner'));
    assert.equal(posts, 1);
  });
}

test('paid order descriptions keep their blockquote through the worker and Telegram transport', async () => {
  for (const description of [
    'Mô tả 😀\n<b>nguyên văn</b> & [nội dung](sản phẩm)',
    '😀'.repeat(4000),
  ]) {
    const fixture = await isolatedLivePaidFixture(db.pool, 1, true, {
      description,
      usageInstructions: 'Hướng dẫn ở ngoài khung mô tả',
    });
    const firstMessage = sent.length;
    await drain();
    const messages = sent.slice(firstMessage);
    assert.ok(messages.length > 0);
    const quoted = messages.flatMap((message) =>
      (message.entities ?? [])
        .filter((entity) => entity.type === 'blockquote')
        .map((entity) => message.text.slice(entity.offset, entity.offset + entity.length)),
    );
    assert.equal(quoted.join(''), description);
    const first = messages[0]!;
    const code = first.entities?.find((entity) => entity.type === 'code');
    assert.ok(code);
    assert.equal(first.text.slice(code.offset, code.offset + code.length), fixture.view.publicCode);
    const copyButton = first.reply_markup?.inline_keyboard[0]?.[0];
    assert.ok(copyButton && 'copy_text' in copyButton);
    assert.equal(copyButton.copy_text.text, fixture.view.publicCode);
    assert.equal(
      (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [fixture.orderId]))
        .rows[0]!.fulfillment_state,
      'DELIVERED',
    );
  }
  assert.equal(posts, 2);
  assert.equal(documents.length, 2);
});

test('P09 mixed payload preserves JSON, TXT, key and account bytes inside one ZIP', async () => {
  scenario = 'mixed';
  await isolatedLivePaidFixture(db.pool, 5);
  await drain();
  const entries = documents[0]!.entries;
  assert.equal(Object.keys(entries).length, 6);
  assert.equal(Buffer.from(entries['account_03.json']!).toString(), jsonProduct);
  assert.equal(Buffer.from(entries['account_04.txt']!).toString(), textProduct);
  assert.doesNotMatch(sent[0]!.text, /ISOLATED_|example.invalid|KEY_/);
  assert.equal(posts, 1);
  assert.equal(documents.length, 1);
});

test('P09 info ACK then ZIP 429/403/400: eligible retry sends only ZIP', async () => {
  for (const fault of ['zip_rate', 'zip_blocked', 'zip_bad']) {
    scenario = fault;
    sends = 0;
    sent = [];
    documents = [];
    const f = await isolatedLivePaidFixture(db.pool, 1);
    await drain();
    assert.equal(sent.length, 1);
    assert.equal(documents.length, 0);
    assert.equal(
      (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId]))
        .rows[0]!.fulfillment_state,
      'DELIVERY_FAILED',
    );
    scenario = 'success';
    if (fault === 'zip_rate')
      await db.pool.query(
        "UPDATE worker_jobs SET next_run_at=now() WHERE kind='DELIVERY' AND aggregate_id=$1",
        [f.orderId],
      );
    else await new FulfillmentReadRepository(db.pool).retryDelivery(f.orderId, 'isolated-owner');
    await drain();
    assert.equal(sent.length, 1);
    assert.equal(documents.length, 1);
  }
  assert.equal(posts, 3);
});

test('P09 ZIP timeout, invalid ACK, lost lease, commit failure stop without resend', async () => {
  for (const fault of [
    'zip_timeout',
    'zip_missing_id',
    'zip_wrong_chat',
    'zip_lease',
    'zip_commit',
  ]) {
    scenario = fault;
    sends = 0;
    const f = await isolatedLivePaidFixture(db.pool, 1);
    await drain();
    if (fault === 'zip_commit')
      await db.pool.query(
        'DROP TRIGGER fail_zip_ack ON fulfillment_delivery_parts; DROP FUNCTION fail_zip_ack()',
      );
    await db.pool.query(
      "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE aggregate_id=$1 AND state='RUNNING'",
      [f.orderId],
    );
    await drain();
    assert.equal(sends, 2);
    assert.equal(
      (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId]))
        .rows[0]!.fulfillment_state,
      'DELIVERY_UNCERTAIN',
    );
    await assert.rejects(
      new FulfillmentReadRepository(db.pool).retryDelivery(f.orderId, 'isolated-owner'),
    );
  }
  assert.equal(posts, 5);
});

test('P09 ten workers race; dispatch CAS prevents duplicate info/ZIP and purchase', async (t) => {
  const runs = Number(process.env.P17D_STRESS_RUNS ?? 1);
  assert.ok(Number.isInteger(runs) && runs >= 1 && runs <= 100);
  const r = await runtime();
  const handlerErrors: string[] = [];
  const observedHandlers = Object.fromEntries(
    Object.entries(r.handlers).map(([kind, handler]) => [
      kind,
      async (...args: Parameters<typeof handler>) => {
        try {
          return await handler(args[0]);
        } catch (error) {
          const code = (error as { code?: string }).code;
          handlerErrors.push(
            typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code)
              ? code
              : 'UNCLASSIFIED_HANDLER_ERROR',
          );
          throw error;
        }
      },
    ]),
  );
  const workers = Array.from({ length: 10 }, (_, i) =>
    createWorkerRunner({
      pool: db.pool,
      workerId: `zip-${i}`,
      handlers: observedHandlers,
      liveFulfillmentOnly: true,
    }),
  );
  for (let run = 1; run <= runs; run++) {
    const f = await isolatedLivePaidFixture(db.pool, 3);
    for (let round = 0; round < 4; round++) await Promise.all(workers.map((w) => w.tick()));
    // Whitelisted state only: never print credentials, owner IDs or raw exceptions.
    const snapshot = {
      run,
      posts,
      sends,
      documents: documents.length,
      lockProbeError,
      handlerErrors: [...handlerErrors],
      order: (
        await db.pool.query(
          'SELECT payment_state,purchase_state,fulfillment_state,refund_state FROM orders WHERE id=$1',
          [f.orderId],
        )
      ).rows,
      jobs: (
        await db.pool.query(
          'SELECT kind,state,attempts,last_error_code,lease_token IS NOT NULL AS leased,lease_expires_at>now() AS lease_fresh FROM worker_jobs WHERE aggregate_id=$1 ORDER BY kind',
          [f.orderId],
        )
      ).rows,
      attempts: (
        await db.pool.query(
          'SELECT a.outcome,a.normalized_outcome,a.dispatch_started_at IS NOT NULL AS dispatched,a.evidence_ciphertext IS NOT NULL AS evidence FROM purchase_attempts a JOIN supplier_purchases s ON s.id=a.supplier_purchase_id WHERE s.order_id=$1',
          [f.orderId],
        )
      ).rows,
      parts: (
        await db.pool.query(
          'SELECT p.part_no,p.part_kind,p.state,p.attempts,p.message_id IS NOT NULL AS acknowledged FROM fulfillment_delivery_parts p JOIN fulfillments f ON f.id=p.fulfillment_id WHERE f.order_id=$1 ORDER BY p.part_no',
          [f.orderId],
        )
      ).rows,
    };
    if (runs > 1 || posts !== run || sends !== run * 2 || handlerErrors.length)
      t.diagnostic(JSON.stringify(snapshot));
    assert.equal(lockProbeError, null, 'supplier HTTP lock probe failed');
    assert.deepEqual(handlerErrors, []);
    assert.equal(posts, run);
    assert.equal(sends, run * 2);
    assert.equal(documents.length, run);
    assert.equal(snapshot.order[0]!.fulfillment_state, 'DELIVERED');
    assert.ok(
      snapshot.parts.length === 2 &&
        snapshot.parts.every((p) => p.state === 'SENT' && p.acknowledged),
    );
  }
});

test('P17D already leased purchase/delivery waits for row contention instead of losing dispatch', async (t) => {
  const f = await isolatedLivePaidFixture(db.pool, 3);
  const r = await runtime();
  const observations: Array<{ kind: string; waited: boolean; returnedWhileLocked: boolean }> = [];
  const handlers = Object.fromEntries(
    Object.entries(r.handlers).map(([kind, handler]) => [
      kind,
      async (...args: Parameters<typeof handler>) => {
        const blocker = await db.pool.connect();
        let work: Promise<void> | undefined;
        try {
          await blocker.query('BEGIN');
          const pid = (await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
          await blocker.query('SELECT id FROM worker_jobs WHERE id=$1 FOR UPDATE', [args[0].id]);
          let returned = false;
          work = handler(args[0]).then(() => {
            returned = true;
          });
          let waited = false;
          for (let probe = 0; probe < 100 && !returned && !waited; probe++) {
            waited = (
              await db.pool.query(
                'SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS waiting',
                [pid],
              )
            ).rows[0]!.waiting;
          }
          observations.push({ kind, waited, returnedWhileLocked: returned });
        } finally {
          await blocker.query('ROLLBACK');
          blocker.release();
        }
        await work;
      },
    ]),
  );
  const worker = createWorkerRunner({
    pool: db.pool,
    workerId: 'barrier',
    handlers,
    liveFulfillmentOnly: true,
  });
  for (let tick = 0; tick < 4; tick++) await worker.tick();
  t.diagnostic(JSON.stringify({ observations, posts, sends, documents: documents.length }));
  assert.equal(observations.length, 3);
  assert.ok(observations.every((o) => o.waited && !o.returnedWhileLocked));
  assert.equal(posts, 1);
  assert.equal(sends, 2);
  assert.equal(documents.length, 1);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId])).rows[0]!
      .fulfillment_state,
    'DELIVERED',
  );
});

test('P09 restart before dispatch reconstructs same ZIP and never marks DELIVERED before document', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 2);
  const r = await runtime();
  await r.engine.purchaseTick();
  await r.engine.deliveryTick();
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [f.orderId])).rows[0]!
      .fulfillment_state,
    'DELIVERING',
  );
  const restarted = await runtime();
  await restarted.engine.deliveryTick();
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 2);
});

test('P17D ten-worker ZIP crash/unknown boundaries restart without repurchase or resend', async (t) => {
  for (const fault of ['zip_timeout', 'zip_lease', 'zip_commit', 'partial']) {
    scenario = fault;
    const beforePosts = posts,
      beforeSends = sends;
    const f = await isolatedLivePaidFixture(db.pool, 3);
    const r = await runtime();
    const workers = Array.from({ length: 10 }, (_, i) =>
      createWorkerRunner({
        pool: db.pool,
        workerId: `fault-${i}`,
        handlers: r.handlers,
        liveFulfillmentOnly: true,
      }),
    );
    for (let round = 0; round < 4; round++) await Promise.all(workers.map((w) => w.tick()));
    if (fault === 'zip_commit')
      await db.pool.query(
        'DROP TRIGGER fail_zip_ack ON fulfillment_delivery_parts; DROP FUNCTION fail_zip_ack()',
      );
    await db.pool.query(
      "UPDATE worker_jobs SET lease_expires_at=now()-interval '1 second' WHERE aggregate_id=$1 AND state='RUNNING'",
      [f.orderId],
    );
    await r.engine.recover();
    scenario = 'success';
    const restarted = await runtime();
    const again = Array.from({ length: 10 }, (_, i) =>
      createWorkerRunner({
        pool: db.pool,
        workerId: `restart-${i}`,
        handlers: restarted.handlers,
        liveFulfillmentOnly: true,
      }),
    );
    for (let round = 0; round < 4; round++) await Promise.all(again.map((w) => w.tick()));
    const order = (
      await db.pool.query('SELECT purchase_state,fulfillment_state FROM orders WHERE id=$1', [
        f.orderId,
      ])
    ).rows[0]!;
    assert.equal(posts - beforePosts, 1);
    assert.equal(sends - beforeSends, fault === 'partial' ? 0 : 2);
    if (fault === 'partial') assert.equal(order.purchase_state, 'RECONCILING');
    else {
      assert.equal(order.fulfillment_state, 'DELIVERY_UNCERTAIN');
      await assert.rejects(
        new FulfillmentReadRepository(db.pool).retryDelivery(f.orderId, 'isolated-owner'),
      );
    }
    t.diagnostic(
      JSON.stringify({ fault, posts: posts - beforePosts, sends: sends - beforeSends, ...order }),
    );
  }
});

test('P09 failed info prevents ZIP; partial supplier never produces a ZIP', async () => {
  scenario = 'blocked';
  const f = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  assert.equal(documents.length, 0);
  scenario = 'success';
  await new FulfillmentReadRepository(db.pool).retryDelivery(f.orderId, 'isolated-owner');
  await drain();
  assert.equal(documents.length, 1);
  scenario = 'partial';
  await isolatedLivePaidFixture(db.pool, 2);
  await drain();
  assert.equal(documents.length, 1);
  assert.equal(posts, 2);
});

test('P09 metadata snapshot is immutable; catalog edits do not change delivered info', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1, true, {
    description: 'Mô tả đã duyệt',
    usageInstructions: 'Hướng dẫn đã duyệt',
    warrantyPolicy: 'Bảo hành đã duyệt',
  });
  await db.pool.query(
    "UPDATE store_products SET display_description='Changed',usage_instructions='Changed',warranty_policy='Changed'",
  );
  await assert.rejects(
    db.pool.query("UPDATE orders SET delivery_format='P08' WHERE id=$1", [f.orderId]),
    /DELIVERY_SNAPSHOT_IMMUTABLE/,
  );
  await assert.rejects(
    db.pool.query("UPDATE orders SET delivery_metadata_snapshot='{}' WHERE id=$1", [f.orderId]),
    /DELIVERY_SNAPSHOT_IMMUTABLE/,
  );
  await drain();
  assert.match(sent[0]!.text, /Mô tả đã duyệt/);
  assert.match(sent[0]!.text, /Hướng dẫn đã duyệt/);
  assert.match(sent[0]!.text, /Bảo hành đã duyệt/);
  assert.doesNotMatch(sent[0]!.text, /Changed/);
});

test('P09 invalid packaging is escrowed for review without a partial outbox or repurchase', async () => {
  const f = await isolatedLivePaidFixture(db.pool, 1, true, {
    description: 'invalid\u0001metadata',
  });
  await drain();
  await drain();
  assert.equal(posts, 1);
  assert.equal(sends, 0);
  const row = (
    await db.pool.query(
      'SELECT o.purchase_state,a.evidence_ciphertext,s.last_error_code FROM orders o JOIN supplier_purchases s ON s.order_id=o.id JOIN purchase_attempts a ON a.supplier_purchase_id=s.id WHERE o.id=$1',
      [f.orderId],
    )
  ).rows[0]!;
  assert.equal(row.purchase_state, 'RECONCILING');
  assert.equal(row.last_error_code, 'DELIVERY_PACKAGING_INVALID');
  assert.ok(row.evidence_ciphertext);
  const r = await runtime();
  await assert.rejects(
    r.engine.reconcilePurchaseEvidence(f.orderId, 'test:owner'),
    /INVALID_DELIVERY_TEXT/,
  );
  assert.equal(
    (await db.pool.query('SELECT count(*)::int n FROM fulfillment_delivery_parts')).rows[0]!.n,
    0,
  );
});

test('P09 forward migration preserves historical, active, SENT and SEND_UNKNOWN parts', async () => {
  await db.pool.query("ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'P08'");
  const completed = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  scenario = 'send_timeout';
  await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  scenario = 'success';
  const active = await isolatedLivePaidFixture(db.pool, 1);
  const r = await runtime();
  await r.engine.purchaseTick();
  const before = (
    await db.pool.query('SELECT * FROM fulfillment_delivery_parts ORDER BY fulfillment_id,part_no')
  ).rows;
  // Recreate the pre-0020 schema only inside this isolated test schema.
  await db.pool.query(
    'DROP TRIGGER orders_zip_snapshot ON orders; DROP FUNCTION snapshot_zip_delivery(); ALTER TABLE orders DROP COLUMN delivery_format, DROP COLUMN delivery_metadata_snapshot; ALTER TABLE store_products DROP COLUMN usage_instructions, DROP COLUMN warranty_policy; ALTER TABLE fulfillment_delivery_parts DROP COLUMN part_kind',
  );
  await db.pool.query(
    await readFile(
      new URL('../../../supabase/migrations/0020_zip_delivery.sql', import.meta.url),
      'utf8',
    ),
  );
  assert.deepEqual(
    (
      await db.pool.query(
        'SELECT * FROM fulfillment_delivery_parts ORDER BY fulfillment_id,part_no',
      )
    ).rows,
    before,
  );
  assert.ok(
    (await db.pool.query('SELECT delivery_format FROM orders')).rows.every(
      (o) => o.delivery_format === 'P08',
    ),
  );
  await drain();
  assert.equal(documents.length, 0);
  assert.equal(posts, 3);
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [completed.orderId]))
      .rows[0]!.fulfillment_state,
    'DELIVERED',
  );
  assert.equal(
    (await db.pool.query('SELECT fulfillment_state FROM orders WHERE id=$1', [active.orderId]))
      .rows[0]!.fulfillment_state,
    'DELIVERED',
  );
  const fresh = await isolatedLivePaidFixture(db.pool, 1);
  await drain();
  assert.equal(documents.length, 1);
  assert.equal(
    (await db.pool.query('SELECT delivery_format FROM orders WHERE id=$1', [fresh.orderId]))
      .rows[0]!.delivery_format,
    'ZIP_V1',
  );
});
