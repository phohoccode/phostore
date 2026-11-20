import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { request as httpRequest } from 'node:http';
import { PayOS } from '@payos/node';
import { isolatedTestDatabase, localDatabaseUrl } from '@sumistore/database';
import { createApiV2 } from '../dist/bootstrap.js';
import { parseApiV2Config } from '../dist/common/config/config.js';
import {
  PaymentWriteDatabaseService,
  paymentInsertGrants,
  paymentUpdateGrants,
} from '../dist/common/database/payment-write-database.service.js';
import { checkoutInsertColumns } from '../dist/common/database/checkout-write-database.service.js';
import { PaymentWebhookVerifier } from '../dist/modules/payments/payment-verifier.js';
const env = { APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' };
const secret = 'phase6-fixture-checksum-key-never-live';
const hash = (s) => createHash('sha256').update(s).digest('hex');
const headers = {
  authorization: 'Bearer phase6-customer-fixture-token-01',
  'content-type': 'application/json',
};
const sdk = new PayOS({
  clientId: 'phase6-fixture-client',
  apiKey: 'NO_PROVIDER_HTTP',
  checksumKey: secret,
  fetch: async () => {
    throw new Error('PROVIDER_HTTP_FORBIDDEN');
  },
});
const webhookPath = '/api/v2/payment/webhooks/payos';

test('Phase 6 default OFF, explicit config, blocked live issuance and HTTP isolation', async (t) => {
  const { app } = await createApiV2(env);
  t.after(() => app.close());
  assert.equal(app.get(PaymentWriteDatabaseService).pool, undefined);
  for (const setting of [
    { API_V2_PAYMENT_ENABLED: 'true' },
    { API_V2_PAYMENT_LIVE_ENABLED: 'true' },
    { API_V2_PAYMENT_WEBHOOK_SECRET: 'short' },
    { API_V2_PAYMENT_ENABLED: 'yes' },
    { API_V2_PAYMENT_DATABASE_URL: 'postgresql://u:p@remote.example/db' },
  ])
    assert.throws(() => parseApiV2Config({ ...env, ...setting }), /API_V2_CONFIG_INVALID/);
  assert.equal(
    (await app.inject({ method: 'POST', url: webhookPath, headers, payload: '{bad' })).statusCode,
    503,
  );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/v2/customer/checkout/intents/' + randomUUID() + '/payment',
        headers,
        payload: '{bad',
      })
    ).statusCode,
    405,
  );
  assert.equal(
    (await app.inject({ url: '/api/v2/customer/payments/' + randomUUID() })).statusCode,
    401,
  );
  assert.equal(
    (await app.inject({ url: '/api/v2/admin/payments/' + randomUUID() })).statusCode,
    401,
  );
  assert.equal((await app.inject({ method: 'POST', url: '/webhooks/payos' })).statusCode, 404);
});

test('Phase 6 uses actual SDK signatures over original data, unsigned metadata never authorizes payment', async () => {
  const config = parseApiV2Config({
    ...env,
    DATABASE_URL: 'postgresql://reader:p@127.0.0.1:54329/sumistore',
    API_V2_PAYMENT_DATABASE_URL: 'postgresql://payment:p@127.0.0.1:54329/sumistore',
    API_V2_PAYMENT_ENABLED: 'true',
    API_V2_PAYMENT_WEBHOOK_SECRET: secret,
    API_V2_PAYOS_CLIENT_ID: 'phase6-fixture-client',
    API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
    API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
  });
  const verifier = new PaymentWebhookVerifier(config);
  const data = {
    orderCode: 2000000000011,
    amount: 5000,
    paymentLinkId: 'fixture-link',
    reference: 'receipt-fixture',
    currency: 'VND',
    description: 'V21234567890ABCDEF',
    code: '00',
    desc: 'success',
    accountNumber: 'PRIVATE_BANK',
    transactionDateTime: '2026-11-20 10:00:00',
    extension: 'signed-extension',
  };
  const body = {
    code: '01',
    success: false,
    desc: 'unsigned',
    data,
    signature: await sdk.crypto.createSignatureFromObj(data, secret),
  };
  const raw = Buffer.from(JSON.stringify(body, null, 2));
  const verified = await verifier.verify(raw);
  assert.equal(verified.status, 'PAID');
  assert.equal(verified.rawHash, hash(raw));
  assert.doesNotMatch(JSON.stringify(verified), /PRIVATE_BANK|receipt-fixture|signed-extension/);
  await assert.rejects(verifier.verify(Buffer.from([0xff, 0xfe, 0xfd])));
  await assert.rejects(verifier.verify(Buffer.from('x'.repeat(65537))));
  for (const changed of [{ amount: 1 }, { code: '01' }, { extension: 'tampered' }])
    await assert.rejects(
      verifier.verify(Buffer.from(JSON.stringify({ ...body, data: { ...data, ...changed } }))),
      (e) => e.safeCode === 'WEBHOOK_INVALID_SIGNATURE',
    );
  const review = { ...data, code: '01' };
  assert.equal(
    (
      await verifier.verify(
        Buffer.from(
          JSON.stringify({
            ...body,
            code: '00',
            success: true,
            data: review,
            signature: await sdk.crypto.createSignatureFromObj(review, secret),
          }),
        ),
      )
    ).status,
    'PAYMENT_REVIEW',
  );
});

test('Phase 6 PostgreSQL: reservation ownership, raw webhook inbox/outbox, duplicates, review and rollback', async (t) => {
  const db = await isolatedTestDatabase();
  const suffix = randomUUID().replaceAll('-', '');
  const reader = 'v6_reader_' + suffix,
    checkout = 'v6_checkout_' + suffix,
    payment = 'v6_payment_' + suffix;
  let app,
    subject = randomUUID(),
    logs = '';
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await app?.close();
    for (const role of [reader, checkout, payment]) {
      await db.pool.query(`DROP OWNED BY ${role}`);
      await db.pool.query(`DROP ROLE ${role}`);
    }
    await db.close();
  });
  for (const file of ['phase05-checkout.sql', 'phase06-payments.sql'])
    await db.pool.query(await readFile(new URL('../sql/' + file, import.meta.url), 'utf8'));
  const readTables = [
    'admin_users',
    'customer_identities',
    'store_products',
    'supplier_products',
    'supplier_offers',
    'suppliers',
    'categories',
    'settings',
    'audit_logs',
    'api_v2_checkout_intents',
    'api_v2_payment_runtime_control',
    'api_v2_payments',
    'api_v2_payment_inbox',
    'api_v2_payment_outbox',
    'api_v2_payment_reviews',
    'payment_intents',
    'payos_code_authority',
  ];
  for (const role of [reader, checkout, payment]) {
    await db.pool.query(
      `CREATE ROLE ${role} LOGIN PASSWORD 'v6_local_fixture_only' NOSUPERUSER NOBYPASSRLS NOINHERIT`,
    );
    await db.pool.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
    for (const table of readTables) {
      await db.pool.query(`GRANT SELECT ON ${table} TO ${role}`);
      await db.pool.query(
        `CREATE POLICY v6_read_${role} ON ${table} FOR SELECT TO ${role} USING(true)`,
      );
    }
    await db.pool.query(`GRANT SELECT ON catalog_supplier_projection TO ${role}`);
  }
  await db.pool.query(`GRANT UPDATE(version) ON store_products TO ${checkout}`);
  await db.pool.query(
    `GRANT INSERT(${checkoutInsertColumns.join(',')}) ON api_v2_checkout_intents TO ${checkout}`,
  );
  await db.pool.query(
    `GRANT INSERT(actor_subject,action,aggregate_type,aggregate_id,metadata) ON audit_logs TO ${checkout}`,
  );
  for (const table of ['api_v2_checkout_intents', 'audit_logs'])
    await db.pool.query(
      `CREATE POLICY v6_checkout_insert ON ${table} FOR INSERT TO ${checkout} WITH CHECK(true)`,
    );
  await db.pool.query(
    `CREATE POLICY v6_checkout_lock ON store_products FOR UPDATE TO ${checkout} USING(true) WITH CHECK(true)`,
  );
  for (const [table, columns] of Object.entries(paymentInsertGrants)) {
    await db.pool.query(`GRANT INSERT(${columns.join(',')}) ON ${table} TO ${payment}`);
    await db.pool.query(
      `CREATE POLICY v6_payment_insert ON ${table} FOR INSERT TO ${payment} WITH CHECK(true)`,
    );
  }
  for (const [table, columns] of Object.entries(paymentUpdateGrants)) {
    await db.pool.query(`GRANT UPDATE(${columns.join(',')}) ON ${table} TO ${payment}`);
    await db.pool.query(
      `CREATE POLICY v6_payment_update ON ${table} FOR UPDATE TO ${payment} USING(true) WITH CHECK(true)`,
    );
  }
  const ownerSubject = randomUUID(),
    adminSubject = randomUUID(),
    customer = randomUUID(),
    otherSubject = randomUUID(),
    otherCustomer = randomUUID(),
    source = randomUUID(),
    product = randomUUID();
  await db.pool.query(
    `INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER'),($2,'ADMIN')`,
    [ownerSubject, adminSubject],
  );
  await db.pool.query('INSERT INTO customers(id) VALUES($1),($2)', [customer, otherCustomer]);
  await db.pool.query(
    `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'SUPABASE',$2,now()),($3,'SUPABASE',$4,now())`,
    [customer, subject, otherCustomer, otherSubject],
  );
  const customerSubject = subject;
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at) VALUES($1,'v6-source','PRIVATE_SOURCE',1000,100,'IN_STOCK',true,now())`,
    [source],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,sale_price_vnd,sellable) VALUES($1,$2,'Public title',2500,true)`,
    [product, source],
  );
  await db.pool.query(
    `INSERT INTO audit_logs(action,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED',$1,'{"fields":["title"]}')`,
    [product],
  );
  const url = (role) => {
    const u = new URL(localDatabaseUrl());
    u.username = role;
    u.password = 'v6_local_fixture_only';
    u.searchParams.set('options', `-c search_path=${db.schema},public`);
    return u.toString();
  };
  const config = {
    ...env,
    DATABASE_URL: url(reader),
    API_V2_CHECKOUT_ENABLED: 'true',
    API_V2_CHECKOUT_DATABASE_URL: url(checkout),
    API_V2_CHECKOUT_QUOTE_SECRET: 'v6-checkout-fixture-signing-secret-only',
    API_V2_PAYMENT_ENABLED: 'true',
    API_V2_PAYMENT_DATABASE_URL: url(payment),
    API_V2_PAYMENT_WEBHOOK_SECRET: secret,
    API_V2_PAYOS_CLIENT_ID: 'phase6-fixture-client',
    API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
    API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
    API_V2_RATE_LIMIT_MAX: '600',
  };
  for (const change of [
    { API_V2_PAYMENT_DATABASE_URL: url(reader) },
    { API_V2_PAYMENT_DATABASE_URL: url(checkout) },
    { API_V2_ADMIN_WRITE_DATABASE_URL: url(payment) },
    { API_V2_PAYMENT_LIVE_ENABLED: 'true' },
  ])
    assert.throws(() => parseApiV2Config({ ...config, ...change }), /API_V2_CONFIG_INVALID/);
  globalThis.fetch = async (target, init) => {
    assert.equal(String(target), 'https://synthetic.supabase.co/auth/v1/user');
    assert.equal(init.method, 'GET');
    return Response.json({ id: subject });
  };
  ({ app } = await createApiV2(
    { ...config, API_V2_LOG_LEVEL: 'info' },
    new Writable({
      write(chunk, _enc, done) {
        logs += chunk;
        done();
      },
    }),
  ));
  const merchant = app.get(PaymentWebhookVerifier).merchant;
  const req = (method, path, payload, extra = {}) =>
    app.inject({
      method,
      url: '/api/v2' + path,
      headers: { ...headers, ...extra },
      ...(payload === undefined ? {} : { payload }),
    });
  const newIntent = async () => {
    const quote = await req('POST', '/customer/checkout/quote', {
      productId: product,
      quantity: 2,
    });
    assert.equal(quote.statusCode, 200, quote.body);
    const created = await req('POST', '/customer/checkout', {
      quoteToken: quote.json().data.quoteToken,
      idempotencyKey: randomUUID(),
    });
    assert.equal(created.statusCode, 201, created.body);
    return created.json().data.id;
  };
  const reserve = (id) => req('POST', '/customer/checkout/intents/' + id + '/payment', {});
  const count = async (table) =>
    Number((await db.pool.query(`SELECT count(*) n FROM ${table}`)).rows[0].n);
  const v1Counts = () =>
    Promise.all(
      [
        'orders',
        'payments',
        'payment_intents',
        'worker_jobs',
        'supplier_purchases',
        'checkout_stock_reservations',
        'payos_code_authority',
      ].map(count),
    );
  const baseline = await v1Counts();
  const intentId = await newIntent();
  assert.equal((await reserve(intentId)).statusCode, 503, 'durable approval OFF');
  await db.pool.query(
    `UPDATE api_v2_payment_runtime_control SET enabled=true,merchant_fingerprint=$1,approval_reference='LOCAL_TEST_ONLY'`,
    [merchant],
  );
  const reserved = await Promise.all([reserve(intentId), reserve(intentId)]);
  for (const r of reserved) assert.equal(r.statusCode, 202, r.body);
  const p = reserved[0].json().data;
  assert.equal(p.id, reserved[1].json().data.id);
  assert.equal(p.status, 'RESERVED');
  assert.equal(p.paymentInstructionsAvailable, false);
  assert.equal(await count('api_v2_payments'), 1);
  assert.equal(await count('api_v2_payment_outbox'), 1);
  assert.equal((await req('GET', '/customer/payments/' + p.id)).statusCode, 200);
  subject = otherSubject;
  assert.equal((await req('GET', '/customer/payments/' + p.id)).statusCode, 404);
  assert.equal((await reserve(intentId)).statusCode, 404);
  subject = customerSubject;
  for (const extra of [
    { origin: 'https://evil.test' },
    { cookie: 'private=x' },
    { 'sec-fetch-site': 'same-origin' },
  ])
    assert.equal((await req('POST', '/payment/webhooks/payos', {}, extra)).statusCode, 403);
  assert.equal((await req('POST', '/payment/webhooks/payos?token=private', {})).statusCode, 400);
  assert.equal((await req('POST', '/payment/webhooks/payos', 'x'.repeat(65537))).statusCode, 413);
  const paymentRow = async (id) =>
    (await db.pool.query('SELECT * FROM api_v2_payments WHERE id=$1', [id])).rows[0];
  const signed = async (row, overrides = {}) => {
    const data = {
      orderCode: Number(row.order_code),
      amount: Number(row.amount_vnd),
      currency: 'VND',
      paymentLinkId: row.provider_link_id ?? 'UNBOUND_LINK',
      reference: 'PRIVATE_RECEIPT_' + randomUUID(),
      description: row.description,
      code: '00',
      desc: 'success',
      accountNumber: 'PRIVATE_BANK_ACCOUNT',
      transactionDateTime: '2026-11-20 10:00:00',
      ...overrides,
    };
    return JSON.stringify({
      code: '00',
      desc: 'success',
      success: true,
      data,
      signature: await sdk.crypto.createSignatureFromObj(data, secret),
    });
  };
  const hook = (raw) => req('POST', '/payment/webhooks/payos', raw);
  const unbound = await signed(await paymentRow(p.id));
  assert.equal((await hook(unbound)).statusCode, 200);
  assert.equal(
    (await paymentRow(p.id)).status,
    'PAYMENT_REVIEW',
    'signed receipt cannot invent ownership of an undispatched link',
  );
  const makePending = async () => {
    const id = await newIntent(),
      r = await reserve(id);
    assert.equal(r.statusCode, 202, r.body);
    const row = await paymentRow(r.json().data.id);
    // Test-only DBA fixture simulates persisted provider ownership evidence.
    // Runtime role cannot assign provider_link_id or dispatch this operation.
    await db.pool.query(
      "UPDATE api_v2_payments SET status='PENDING',provider_link_id=$2 WHERE id=$1",
      [row.id, 'PRIVATE_LINK_' + row.id],
    );
    return paymentRow(row.id);
  };
  const pending = await makePending(),
    receipt = await signed(pending);
  const tampered = JSON.parse(receipt);
  tampered.data.amount = 1;
  const beforeInvalid = await count('api_v2_payment_inbox');
  assert.equal(
    (await hook(JSON.stringify(tampered))).json().error.code,
    'WEBHOOK_INVALID_SIGNATURE',
  );
  assert.equal(await count('api_v2_payment_inbox'), beforeInvalid);
  // Exercise a real chunked network stream: raw bytes are bounded and hashed before parsing.
  await app.listen(0, '127.0.0.1');
  const address = await app.getUrl();
  const chunked = await new Promise((resolve, reject) => {
    const r = httpRequest(
      address + webhookPath,
      { method: 'POST', headers: { 'content-type': 'application/json' } },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body: text }));
      },
    );
    r.on('error', reject);
    r.write(receipt.slice(0, 25));
    r.write(receipt.slice(25, 200));
    r.end(receipt.slice(200));
  });
  assert.equal(chunked.status, 200, chunked.body);
  const streamedOversize = await new Promise((resolve, reject) => {
    const r = httpRequest(
      address + webhookPath,
      { method: 'POST', headers: { 'content-type': 'application/json' } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      },
    );
    r.on('error', reject);
    r.write('{"data":"');
    r.write('x'.repeat(40000));
    r.end('x'.repeat(30000) + '"}');
  });
  assert.equal(streamedOversize, 413, 'chunked requests cannot bypass raw capture limit');
  const replays = await Promise.all([
    hook(receipt),
    hook(JSON.stringify(JSON.parse(receipt), null, 2)),
  ]);
  for (const r of replays) assert.equal(r.statusCode, 200, r.body);
  assert.equal((await paymentRow(pending.id)).status, 'PAID');
  const event = (
    await db.pool.query('SELECT * FROM api_v2_payment_inbox WHERE order_code=$1', [
      pending.order_code,
    ])
  ).rows;
  assert.equal(event.length, 1);
  assert.equal(event[0].raw_body_hash, hash(receipt));
  assert.equal(event[0].result, 'PAID');
  const concurrentPayment = await makePending();
  const concurrentReceipt = await signed(concurrentPayment);
  const concurrentHooks = await Promise.all([hook(concurrentReceipt), hook(concurrentReceipt)]);
  for (const r of concurrentHooks) assert.equal(r.statusCode, 200, r.body);
  assert.equal((await paymentRow(concurrentPayment.id)).status, 'PAID');
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int n FROM api_v2_payment_outbox WHERE payment_id=$1 AND kind='PAYMENT_CONFIRMED'",
        [concurrentPayment.id],
      )
    ).rows[0].n,
    1,
    'concurrent initial receipts confirm once',
  );
  assert.equal(
    Number(
      (
        await db.pool.query(
          "SELECT count(*) n FROM api_v2_payment_outbox WHERE payment_id=$1 AND kind='PAYMENT_CONFIRMED'",
          [pending.id],
        )
      ).rows[0].n,
    ),
    1,
  );
  await assert.rejects(
    db.pool.query('UPDATE api_v2_payments SET amount_vnd=amount_vnd+1 WHERE id=$1', [pending.id]),
    /API_V2_PAYMENT_IMMUTABLE/,
  );
  await assert.rejects(
    db.pool.query("UPDATE api_v2_payments SET status='PENDING' WHERE id=$1", [pending.id]),
    /API_V2_PAYMENT_ILLEGAL_TRANSITION/,
  );
  const paidReference = JSON.parse(receipt).data.reference;
  await hook(await signed(pending, { reference: 'ADDITIONAL_PRIVATE_RECEIPT' }));
  assert.equal((await paymentRow(pending.id)).status, 'PAID');
  assert.equal((await paymentRow(pending.id)).needs_review, true);
  const reused = await makePending();
  await hook(await signed(reused, { reference: paidReference }));
  assert.equal((await paymentRow(reused.id)).status, 'PAYMENT_REVIEW');
  const wrong = await makePending();
  await hook(await signed(wrong, { amount: 1 }));
  assert.equal((await paymentRow(wrong.id)).status, 'PAYMENT_REVIEW');
  const staleId = randomUUID(),
    staleIntent = await newIntent();
  await db.pool.query(
    `INSERT INTO api_v2_payments(id,checkout_intent_id,customer_id,amount_vnd,merchant_fingerprint,order_code,description,
    status,provider_link_id,created_at,expires_at) VALUES($1,$2,$3,5000,$4,2000000000012,'V21111111111111111','PENDING','EXPIRED_FIXTURE',now()-interval '16 minutes',now()-interval '1 minute')`,
    [staleId, staleIntent, customer, merchant],
  );
  const late = await signed(await paymentRow(staleId));
  assert.equal((await hook(late)).statusCode, 200);
  assert.equal((await paymentRow(staleId)).status, 'PAYMENT_REVIEW');
  const unknown = await signed(pending, {
    orderCode: 999123456789,
    reference: 'UNKNOWN_PRIVATE_RECEIPT',
  });
  assert.equal((await hook(unknown)).statusCode, 200);
  assert.equal(
    (await db.pool.query('SELECT result FROM api_v2_payment_inbox WHERE order_code=999123456789'))
      .rows[0].result,
    'UNKNOWN_ORDER',
  );
  for (const overrides of [
    { currency: 'USD' },
    { paymentLinkId: 'DIFFERENT_LINK' },
    { description: 'PRIVATE_OTHER_ORDER' },
    { code: '01' },
  ]) {
    const changed = await makePending();
    const r = await hook(await signed(changed, overrides));
    assert.equal(r.statusCode, 200, r.body);
    assert.equal((await paymentRow(changed.id)).status, 'PAYMENT_REVIEW');
  }
  const rollback = await makePending(),
    rollbackReceipt = await signed(rollback);
  await db.pool.query(`CREATE FUNCTION v6_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.action='API_V2_PAYMENT_PAID' THEN RAISE EXCEPTION 'PRIVATE_AUDIT_FAILURE'; END IF;RETURN NEW;END $$`);
  await db.pool.query(
    'CREATE TRIGGER v6_fail_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION v6_fail_audit()',
  );
  const failed = await hook(rollbackReceipt);
  assert.equal(failed.statusCode, 503, failed.body);
  assert.equal((await paymentRow(rollback.id)).status, 'PENDING');
  const durable = (
    await db.pool.query('SELECT * FROM api_v2_payment_inbox WHERE order_code=$1', [
      rollback.order_code,
    ])
  ).rows[0];
  assert.equal(durable.processed_at, null, 'verified inbox survives failed processing');
  await db.pool.query('DROP TRIGGER v6_fail_audit ON audit_logs');
  const outboxFailure = await makePending(),
    outboxReceipt = await signed(outboxFailure);
  await db.pool.query(`CREATE FUNCTION v6_fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.kind='PAYMENT_CONFIRMED' THEN RAISE EXCEPTION 'PRIVATE_OUTBOX_FAILURE'; END IF;RETURN NEW;END $$`);
  await db.pool.query(
    'CREATE TRIGGER v6_fail_outbox BEFORE INSERT ON api_v2_payment_outbox FOR EACH ROW EXECUTE FUNCTION v6_fail_outbox()',
  );
  assert.equal((await hook(outboxReceipt)).statusCode, 503);
  assert.equal((await paymentRow(outboxFailure.id)).status, 'PENDING');
  await db.pool.query('DROP TRIGGER v6_fail_outbox ON api_v2_payment_outbox');
  assert.equal((await hook(outboxReceipt)).statusCode, 200);
  assert.equal((await paymentRow(outboxFailure.id)).status, 'PAID');
  subject = adminSubject;
  assert.equal(
    (await req('POST', '/admin/payments/' + rollback.id + '/reconcile', {})).statusCode,
    403,
  );
  subject = ownerSubject;
  const reconciled = await req('POST', '/admin/payments/' + rollback.id + '/reconcile', {});
  assert.equal(reconciled.statusCode, 200, reconciled.body);
  assert.equal(reconciled.json().data.processed, 1);
  assert.equal((await paymentRow(rollback.id)).status, 'PAID');
  subject = customerSubject;
  assert.equal((await hook(rollbackReceipt)).statusCode, 200);
  assert.equal((await hook(late)).statusCode, 200);
  await db.pool.query('UPDATE api_v2_payment_runtime_control SET enabled=false');
  assert.equal((await hook(receipt)).statusCode, 503);
  await db.pool.query('UPDATE api_v2_payment_runtime_control SET enabled=true');
  await db.pool.query(`GRANT UPDATE(payment_state) ON orders TO ${payment}`);
  assert.equal((await hook(receipt)).statusCode, 503, 'overprivileged role rejected');
  await db.pool.query(`REVOKE UPDATE(payment_state) ON orders FROM ${payment}`);
  await db.pool.query(
    "INSERT INTO payos_code_authority(mode,merchant_fingerprint) VALUES('LIVE',$1)",
    [merchant],
  );
  assert.equal((await hook(receipt)).statusCode, 503, 'V1 merchant ownership cannot be adopted');
  assert.equal((await reserve(intentId)).statusCode, 503);
  await db.pool.query('DELETE FROM payos_code_authority WHERE merchant_fingerprint=$1', [merchant]);
  assert.deepEqual(await v1Counts(), baseline, 'no V1 writes or shared allocator claim');
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int n FROM api_v2_payment_outbox WHERE dispatch_state<>'BLOCKED'",
      )
    ).rows[0].n,
    0,
  );
  assert.doesNotMatch(
    logs,
    /PRIVATE_BANK|PRIVATE_RECEIPT|PRIVATE_LINK|PRIVATE_AUDIT_FAILURE|PRIVATE_OUTBOX_FAILURE|Bearer/,
  );
  assert(!logs.includes(secret));
  assert.doesNotMatch(
    JSON.stringify(p),
    /merchant|reference|provider_link|order_code|description|customer_id|checksum|qrCode|checkoutUrl/,
  );
});
