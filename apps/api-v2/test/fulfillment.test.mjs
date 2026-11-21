import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, createHash, createDecipheriv, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase, localDatabaseUrl } from '@sumistore/database';
import { createApiV2 } from '../dist/bootstrap.js';
import { parseApiV2Config } from '../dist/common/config/config.js';
import { PurchaseCapabilities } from '../dist/modules/fulfillment/fulfillment-registry.js';
import { deliveryAad } from '../dist/modules/fulfillment/fulfillment-verifier.js';
import {
  fulfillmentInsertGrants,
  fulfillmentUpdateGrants,
} from '../dist/common/database/fulfillment-write-database.service.js';
import { checkoutInsertColumns } from '../dist/common/database/checkout-write-database.service.js';
import {
  paymentInsertGrants,
  paymentUpdateGrants,
} from '../dist/common/database/payment-write-database.service.js';

const env = { APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' };
const evidenceSecret = 'phase7-evidence-secret-fixture-never-live';
const key = Buffer.alloc(32, 7).toString('base64');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const headers = {
  authorization: 'Bearer phase7-customer-fixture-token-01',
  'content-type': 'application/json',
};
const sign = (body, timestamp) =>
  createHmac('sha256', evidenceSecret)
    .update('phostore:v2:fulfillment-evidence:v1\n' + timestamp + '\n')
    .update(body)
    .digest('hex');

test('Phase 7 capability registry is explicit and does not fallback for a fourth source', () => {
  const registry = new PurchaseCapabilities().register('fourth');
  assert.equal(registry.require('fourth').livePost, false);
  assert.equal(registry.require('fourth').automaticPostRetry, false);
  assert.equal(registry.require('fourth').providerIdempotency, 'UNVERIFIED');
  assert.throws(
    () => registry.require('sumistore'),
    (e) => e.safeCode === 'SUPPLIER_CAPABILITY_UNAVAILABLE',
  );
  assert.throws(() => registry.register('fourth'));
});

test('Phase 7 stays disabled and rejects live flags/config without V1 routes', async (t) => {
  const { app } = await createApiV2(env);
  t.after(() => app.close());
  for (const input of [
    { API_V2_FULFILLMENT_ENABLED: 'true' },
    { API_V2_FULFILLMENT_LIVE_ENABLED: 'true' },
    { API_V2_FULFILLMENT_EVIDENCE_SECRET: 'short' },
    { API_V2_FULFILLMENT_ENABLED: 'true', API_V2_FULFILLMENT_ENCRYPTION_KEY: key },
  ])
    assert.throws(() => parseApiV2Config({ ...env, ...input }), /API_V2_CONFIG_INVALID/);
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/v2/internal/fulfillment/evidence',
        payload: '{}',
      })
    ).statusCode,
    503,
  );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/v2/customer/payments/' + randomUUID() + '/purchase',
        headers,
        payload: '{}',
      })
    ).statusCode,
    405,
  );
  assert.equal(
    (await app.inject({ method: 'GET', url: '/api/v2/customer/purchases/' + randomUUID() }))
      .statusCode,
    401,
  );
  assert.equal(
    (await app.inject({ method: 'POST', url: '/fulfillment/evidence' })).statusCode,
    404,
  );
});

test('Phase 7 real PostgreSQL: paid gate, capability registry, dispatch fence, signed evidence, encryption, dedupe and review', async (t) => {
  const db = await isolatedTestDatabase();
  const suffix = randomUUID().replaceAll('-', '');
  const reader = 'v7_reader_' + suffix,
    checkout = 'v7_checkout_' + suffix,
    payment = 'v7_payment_' + suffix,
    fulfillment = 'v7_fulfillment_' + suffix;
  let app;
  let subject = randomUUID();
  const originalFetch = globalThis.fetch;
  const customerSubject = subject,
    ownerSubject = randomUUID();
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await app?.close();
    for (const role of [reader, checkout, payment, fulfillment]) {
      await db.pool.query(`DROP OWNED BY ${role}`);
      await db.pool.query(`DROP ROLE ${role}`);
    }
    await db.close();
  });
  await db.pool.query(
    await readFile(new URL('../sql/phase05-checkout.sql', import.meta.url), 'utf8'),
  );
  await db.pool.query(
    await readFile(new URL('../sql/phase06-payments.sql', import.meta.url), 'utf8'),
  );
  await db.pool.query(
    await readFile(new URL('../sql/phase07-fulfillment.sql', import.meta.url), 'utf8'),
  );
  await db.pool.query(
    await readFile(new URL('../sql/phase09-supplier-funding.sql', import.meta.url), 'utf8'),
  );
  const tables = [
    'api_v2_supplier_funding_reservations',
    'api_v2_delivery_retry_requests',
    'admin_users',
    'customers',
    'customer_identities',
    'store_products',
    'supplier_products',
    'supplier_offers',
    'suppliers',
    'categories',
    'settings',
    'audit_logs',
    'payment_intents',
    'payos_code_authority',
    'api_v2_checkout_intents',
    'api_v2_payment_runtime_control',
    'api_v2_payments',
    'api_v2_payment_inbox',
    'api_v2_payment_outbox',
    'api_v2_payment_reviews',
    'api_v2_fulfillment_runtime_control',
    'api_v2_fulfillment_supplier_control',
    'api_v2_supplier_purchases',
    'api_v2_purchase_dispatch_fences',
    'api_v2_fulfillment_inbox',
    'api_v2_fulfillment_reviews',
    'api_v2_fulfillment_outbox',
    'api_v2_delivery_records',
  ];
  for (const role of [reader, checkout, payment, fulfillment]) {
    await db.pool.query(
      `CREATE ROLE ${role} LOGIN PASSWORD 'v7_local_fixture_only' NOSUPERUSER NOBYPASSRLS NOINHERIT`,
    );
    await db.pool.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
    for (const table of tables) {
      await db.pool.query(`GRANT SELECT ON ${table} TO ${role}`);
      await db.pool.query(
        `CREATE POLICY v7_read_${role} ON ${table} FOR SELECT TO ${role} USING(true)`,
      );
    }
    await db.pool.query(`GRANT SELECT ON catalog_supplier_projection TO ${role}`);
  }
  await db.pool.query(
    `GRANT INSERT(${checkoutInsertColumns.join(',')}) ON api_v2_checkout_intents TO ${checkout}`,
  );
  await db.pool.query(`GRANT UPDATE(version) ON store_products TO ${checkout}`);
  await db.pool.query(
    `GRANT INSERT(actor_subject,action,aggregate_type,aggregate_id,metadata) ON audit_logs TO ${checkout}`,
  );
  await db.pool.query(
    `CREATE POLICY v7_checkout_update ON store_products FOR UPDATE TO ${checkout} USING(true) WITH CHECK(true)`,
  );
  await db.pool.query(
    `CREATE POLICY v7_checkout_insert ON api_v2_checkout_intents FOR INSERT TO ${checkout} WITH CHECK(true)`,
  );
  await db.pool.query(
    `CREATE POLICY v7_audit_insert ON audit_logs FOR INSERT TO ${checkout} WITH CHECK(true)`,
  );
  for (const [table, columns] of Object.entries(paymentInsertGrants)) {
    await db.pool.query(`GRANT INSERT(${columns.join(',')}) ON ${table} TO ${payment}`);
    await db.pool.query(
      `CREATE POLICY v7_pay_insert ON ${table} FOR INSERT TO ${payment} WITH CHECK(true)`,
    );
  }
  for (const [table, columns] of Object.entries(paymentUpdateGrants)) {
    await db.pool.query(`GRANT UPDATE(${columns.join(',')}) ON ${table} TO ${payment}`);
    await db.pool.query(
      `CREATE POLICY v7_pay_update ON ${table} FOR UPDATE TO ${payment} USING(true) WITH CHECK(true)`,
    );
  }
  for (const [table, columns] of Object.entries(fulfillmentInsertGrants)) {
    await db.pool.query(`GRANT INSERT(${columns.join(',')}) ON ${table} TO ${fulfillment}`);
    await db.pool.query(
      `CREATE POLICY v7_ful_insert ON ${table} FOR INSERT TO ${fulfillment} WITH CHECK(true)`,
    );
  }
  for (const [table, columns] of Object.entries(fulfillmentUpdateGrants)) {
    await db.pool.query(`GRANT UPDATE(${columns.join(',')}) ON ${table} TO ${fulfillment}`);
    await db.pool.query(
      `CREATE POLICY v7_ful_update ON ${table} FOR UPDATE TO ${fulfillment} USING(true) WITH CHECK(true)`,
    );
  }
  const customer = randomUUID(),
    source = randomUUID(),
    product = randomUUID(),
    intent = randomUUID(),
    paymentId = randomUUID(),
    dispatchToken = randomUUID();
  await db.pool.query(`INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER')`, [
    ownerSubject,
  ]);
  await db.pool.query(`INSERT INTO customers(id) VALUES($1)`, [customer]);
  await db.pool.query(
    `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'SUPABASE',$2,now())`,
    [customer, subject],
  );
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at) VALUES($1,'v7-product','V7 source',1000,4,'IN_STOCK',true,now())`,
    [source],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,sale_price_vnd,sellable) VALUES($1,$2,'V7 public',2500,true)`,
    [product, source],
  );
  await db.pool.query(
    `INSERT INTO audit_logs(action,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED',$1,'{"fields":["title"]}')`,
    [product],
  );
  const merchant = createHmac('sha256', 'merchant-fixture').update('v7').digest('hex');
  const intentBinding = {
    supplierId: 'sumistore',
    sourceId: source,
    offerId: null,
    externalProductId: 'v7-product',
    costPriceVnd: 1000,
    productType: 'account',
    purchaseRequirements: {},
    metadata: { deliveryType: null },
  };
  await db.pool.query(
    `INSERT INTO api_v2_checkout_intents(id,customer_id,request_hash,payload_hash,store_product_id,product_title_snapshot,product_version_snapshot,quantity,unit_price_vnd,total_vnd,supplier_binding_snapshot,quote_expires_at) VALUES($1,$2,$3,$4,$5,'V7 public',1,2,2500,5000,$6,now()+interval '10 minutes')`,
    [intent, customer, 'a'.repeat(64), 'b'.repeat(64), product, JSON.stringify(intentBinding)],
  );
  await db.pool.query(
    `UPDATE api_v2_payment_runtime_control SET enabled=true,merchant_fingerprint=$1,approval_reference='V7_LOCAL_ONLY'`,
    [merchant],
  );
  await db.pool.query(
    `INSERT INTO api_v2_payments(id,checkout_intent_id,customer_id,amount_vnd,merchant_fingerprint,order_code,description,status,provider_link_id,receipt_hash,expires_at) VALUES($1,$2,$3,5000,$4,2000000000013,'V2AAAAAAAAAAAAAAAA','PAID','V7_LINK',$5,now()+interval '10 minutes')`,
    [paymentId, intent, customer, merchant, 'c'.repeat(64)],
  );
  await db.pool.query(
    `INSERT INTO api_v2_payment_inbox(event_key,merchant_fingerprint,raw_body_hash,order_code,link_id,receipt_hash,amount_vnd,currency,remote_status,description,processed_at,payment_id,result) VALUES($1,$2,$3,2000000000013,'V7_LINK',$4,5000,'VND','PAID','V2AAAAAAAAAAAAAAAA',now(),$5,'PAID')`,
    ['d'.repeat(64), merchant, 'e'.repeat(64), 'c'.repeat(64), paymentId],
  );
  await db.pool.query(
    `INSERT INTO api_v2_payment_outbox(id,payment_id,dedupe_key,kind) VALUES(gen_random_uuid(),$1,$2,'PAYMENT_CONFIRMED')`,
    [paymentId, 'PAYMENT_CONFIRMED:' + paymentId],
  );
  const url = (role) => {
    const u = new URL(localDatabaseUrl());
    u.username = role;
    u.password = 'v7_local_fixture_only';
    u.searchParams.set('options', `-c search_path=${db.schema},public`);
    return u.toString();
  };
  const config = {
    ...env,
    DATABASE_URL: url(reader),
    API_V2_CHECKOUT_ENABLED: 'true',
    API_V2_CHECKOUT_DATABASE_URL: url(checkout),
    API_V2_CHECKOUT_QUOTE_SECRET: 'v7-checkout-fixture-signing-secret-never-live',
    API_V2_PAYMENT_ENABLED: 'true',
    API_V2_PAYMENT_DATABASE_URL: url(payment),
    API_V2_PAYMENT_WEBHOOK_SECRET: 'v7-payment-fixture-signing-secret-never-live',
    API_V2_PAYOS_CLIENT_ID: 'v7-client',
    API_V2_FULFILLMENT_ENABLED: 'true',
    API_V2_FULFILLMENT_SANDBOX_ENABLED: 'true',
    API_V2_FULFILLMENT_DATABASE_URL: url(fulfillment),
    API_V2_FULFILLMENT_EVIDENCE_SECRET: evidenceSecret,
    API_V2_FULFILLMENT_ENCRYPTION_KEY: key,
    API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
    API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
    API_V2_RATE_LIMIT_MAX: '600',
  };
  for (const overrides of [
    { API_V2_FULFILLMENT_DATABASE_URL: url(reader) },
    { API_V2_FULFILLMENT_DATABASE_URL: url(payment) },
    { API_V2_FULFILLMENT_EVIDENCE_SECRET: config.API_V2_PAYMENT_WEBHOOK_SECRET },
    { API_V2_FULFILLMENT_LIVE_ENABLED: 'true' },
    { APP_ENV: 'production' },
  ])
    assert.throws(() => parseApiV2Config({ ...config, ...overrides }), /API_V2_CONFIG_INVALID/);
  globalThis.fetch = async (target, init) => {
    assert.equal(String(target), 'https://synthetic.supabase.co/auth/v1/user');
    assert.equal(init.method, 'GET');
    return Response.json({ id: subject });
  };
  let logs = '';
  ({ app } = await createApiV2(
    { ...config, API_V2_LOG_LEVEL: 'info' },
    new Writable({
      write(chunk, _enc, done) {
        logs += chunk;
        done();
      },
    }),
  ));
  const req = (method, path, payload, extra = {}) =>
    app.inject({
      method,
      url: '/api/v2' + path,
      headers: { ...headers, ...extra },
      ...(payload === undefined ? {} : { payload }),
    });
  const reserve = (id) => req('POST', '/customer/payments/' + id + '/purchase', {});
  assert.equal((await reserve(paymentId)).statusCode, 503);
  await db.pool.query(
    "UPDATE api_v2_fulfillment_runtime_control SET enabled=true,approval_reference='V7_LOCAL_ONLY'",
  );
  assert.equal((await reserve(paymentId)).json().error.code, 'SUPPLIER_CAPABILITY_UNAVAILABLE');
  await db.pool.query(
    "UPDATE api_v2_fulfillment_supplier_control SET enabled=true,approval_reference='V7_LOCAL_ONLY' WHERE supplier_id='sumistore'",
  );
  const reserved = await Promise.all([reserve(paymentId), reserve(paymentId)]);
  for (const r of reserved) assert.equal(r.statusCode, 202, r.body);
  assert.equal(reserved[0].json().data.id, reserved[1].json().data.id);
  const purchase = (await db.pool.query('SELECT * FROM api_v2_supplier_purchases')).rows[0];
  assert.equal(purchase.state, 'READY');
  assert.equal(Number(purchase.total_cost_vnd), 2000, 'supplier cost is distinct from sale amount');
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int n FROM api_v2_fulfillment_outbox WHERE kind='DISPATCH'",
      )
    ).rows[0].n,
    1,
  );
  assert.equal(purchase.dispatch_token, null);
  const other = randomUUID(),
    otherCustomer = randomUUID();
  assert.equal((await req('GET', '/customer/purchases/' + purchase.id)).statusCode, 200);
  await db.pool.query('INSERT INTO customers(id) VALUES($1)', [otherCustomer]);
  await db.pool.query(
    `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'SUPABASE',$2,now())`,
    [otherCustomer, other],
  );
  subject = other;
  assert.equal((await req('GET', '/customer/purchases/' + purchase.id)).statusCode, 404);
  assert.equal((await reserve(paymentId)).statusCode, 404);
  subject = customerSubject;
  const earlyBody = JSON.stringify({
    eventId: randomUUID(),
    operationKey: purchase.operation_key,
    supplierId: 'sumistore',
    dispatchToken,
    result: 'UNKNOWN',
  });
  const now = String(Math.floor(Date.now() / 1000));
  const evidenceRequest = (body, extra = {}) =>
    req('POST', '/internal/fulfillment/evidence', body, {
      'x-v2-evidence-timestamp': now,
      'x-v2-evidence-signature': sign(body, now),
      ...extra,
    });
  assert.equal((await evidenceRequest(earlyBody)).json().error.code, 'EVIDENCE_OWNERSHIP_UNPROVEN');
  for (const extra of [
    { 'x-v2-evidence-signature': '0'.repeat(64) },
    { 'x-v2-evidence-timestamp': '1000000000' },
  ])
    assert.equal(
      (await evidenceRequest(earlyBody, extra)).json().error.code,
      'EVIDENCE_INVALID_SIGNATURE',
    );
  assert.equal((await evidenceRequest(earlyBody, { origin: 'https://evil.test' })).statusCode, 403);
  assert.equal((await evidenceRequest('x'.repeat(65537))).statusCode, 413);
  await assert.rejects(
    db.pool.query(`UPDATE api_v2_supplier_purchases SET state='CONFIRMED' WHERE id=$1`, [
      purchase.id,
    ]),
    /API_V2_PURCHASE_ILLEGAL_TRANSITION/,
  );
  await db.pool.query(
    `UPDATE api_v2_supplier_purchases SET dispatch_token=$2,dispatched_at=now(),state='DISPATCHING' WHERE id=$1`,
    [purchase.id, dispatchToken],
  );
  await db.pool.query(
    `INSERT INTO api_v2_purchase_dispatch_fences(purchase_id,dispatch_token) VALUES($1,$2)`,
    [purchase.id, dispatchToken],
  );
  const sendEvidence = async (
    result,
    items = ['encrypted-item-1', 'encrypted-item-2'],
    overrides = {},
  ) => {
    const unsigned = {
      eventId: randomUUID(),
      operationKey: purchase.operation_key,
      supplierId: purchase.supplier_id,
      dispatchToken,
      result,
      quantity: 2,
      unitCostVnd: 1000,
      providerReference: 'v7-private-provider-ref',
      currency: 'VND',
      deliveryItems: items,
      ...overrides,
    };
    const body = JSON.stringify(unsigned),
      timestamp = String(Math.floor(Date.now() / 1000));
    return req('POST', '/internal/fulfillment/evidence', body, {
      'content-type': 'application/json',
      'x-v2-evidence-timestamp': timestamp,
      'x-v2-evidence-signature': sign(body, timestamp),
    });
  };
  const confirmationId = randomUUID();
  const confirms = await Promise.all([
    sendEvidence('CONFIRMED', undefined, { eventId: confirmationId }),
    sendEvidence('CONFIRMED', undefined, { eventId: confirmationId }),
  ]);
  for (const r of confirms) assert.equal(r.statusCode, 200, r.body);
  assert.equal(
    (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [purchase.id]))
      .rows[0].state,
    'CONFIRMED',
  );
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int n FROM api_v2_delivery_records WHERE purchase_id=$1',
        [purchase.id],
      )
    ).rows[0].n,
    1,
  );
  const replay = await sendEvidence('CONFIRMED');
  assert.equal(replay.statusCode, 200);
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int n FROM api_v2_delivery_records WHERE purchase_id=$1',
        [purchase.id],
      )
    ).rows[0].n,
    1,
  );
  const encrypted = (
    await db.pool.query('SELECT * FROM api_v2_delivery_records WHERE purchase_id=$1', [purchase.id])
  ).rows[0];
  const decode = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), encrypted.nonce);
  decode.setAAD(Buffer.from(deliveryAad({ ...purchase, dispatch_token: dispatchToken })));
  decode.setAuthTag(encrypted.auth_tag);
  assert.deepEqual(
    JSON.parse(Buffer.concat([decode.update(encrypted.ciphertext), decode.final()]).toString()),
    ['encrypted-item-1', 'encrypted-item-2'],
  );
  assert(!encrypted.ciphertext.toString().includes('encrypted-item'));
  const download = await req('GET', '/customer/purchases/' + purchase.id + '/download');
  assert.equal(download.statusCode, 200, download.body);
  assert.equal(download.headers['content-type'], 'application/zip');
  assert.match(download.headers['content-disposition'], /delivery-/);
  assert(download.rawPayload.length > 30);
  const deliveryStatus = await req('GET', '/customer/purchases/' + purchase.id + '/delivery');
  assert.equal(deliveryStatus.statusCode, 200, deliveryStatus.body);
  assert.equal(deliveryStatus.json().data.access, 'AVAILABLE');
  assert.match(deliveryStatus.json().data.download, /\/customer\/purchases\/.*\/download$/);
  assert.equal(
    (await req('GET', '/customer/purchases/' + purchase.id)).json().data.deliveryAvailable,
    true,
  );
  subject = ownerSubject;
  const retry = await req(
    'POST',
    '/admin/purchases/' + purchase.id + '/delivery-retry',
    { channel: 'TELEGRAM' },
    {
      authorization: 'Bearer phase7-owner-fixture-token-01',
    },
  );
  assert.equal(retry.statusCode, 202, retry.body);
  assert.equal(retry.json().data.dispatchState, 'SANDBOX_SENT');
  assert.equal(retry.json().data.telegramSent, true);
  const retryAgain = await req(
    'POST',
    '/admin/purchases/' + purchase.id + '/delivery-retry',
    { channel: 'TELEGRAM' },
    {
      authorization: 'Bearer phase7-owner-fixture-token-01',
    },
  );
  assert.equal(retryAgain.statusCode, 202, retryAgain.body);
  assert.equal(retryAgain.json().data.accepted, false);
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int n FROM api_v2_delivery_retry_requests WHERE purchase_id=$1',
        [purchase.id],
      )
    ).rows[0].n,
    1,
  );
  subject = customerSubject;
  const badDecode = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), encrypted.nonce);
  badDecode.setAAD(
    Buffer.from(
      deliveryAad({ ...purchase, dispatch_token: dispatchToken, customer_id: otherCustomer }),
    ),
  );
  badDecode.setAuthTag(encrypted.auth_tag);
  badDecode.update(encrypted.ciphertext);
  assert.throws(() => badDecode.final(), 'delivery cannot be rebound to another customer');
  assert.equal(
    (await sendEvidence('CONFIRMED', ['tampered'], { eventId: confirmationId })).json().error.code,
    'EVIDENCE_CONFLICT',
  );
  assert.equal((await sendEvidence('CONFIRMED', ['wrong'], { quantity: 1 })).statusCode, 200);
  assert.equal(
    (
      await db.pool.query('SELECT needs_review,state FROM api_v2_supplier_purchases WHERE id=$1', [
        purchase.id,
      ])
    ).rows[0].needs_review,
    true,
  );
  assert.equal((await sendEvidence('PENDING')).statusCode, 200);
  assert.equal(
    (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [purchase.id]))
      .rows[0].state,
    'CONFIRMED',
  );
  assert.equal(
    (await sendEvidence('FAILED', undefined, { dispatchToken: randomUUID() })).json().error.code,
    'EVIDENCE_OWNERSHIP_UNPROVEN',
  );
  assert.equal((await req('GET', '/admin/purchases/' + purchase.id)).statusCode, 403);
  subject = ownerSubject;
  assert.equal((await req('GET', '/admin/purchases/' + purchase.id)).statusCode, 200);
  subject = customerSubject;
  let nextCode = 2000000000100;
  const newPaid = async (sourceConfig = {}) => {
    const intentId = randomUUID(),
      payId = randomUUID(),
      code = nextCode++;
    const reference = digest('payment:' + payId),
      description = 'V2' + payId.replaceAll('-', '').slice(0, 16).toUpperCase();
    await db.pool.query(
      `INSERT INTO api_v2_checkout_intents(id,customer_id,request_hash,payload_hash,store_product_id,product_title_snapshot,
      product_version_snapshot,quantity,unit_price_vnd,total_vnd,supplier_binding_snapshot,quote_expires_at)
      SELECT $1,customer_id,$2,$3,COALESCE($5::uuid,store_product_id),product_title_snapshot,product_version_snapshot,quantity,unit_price_vnd,total_vnd,COALESCE($6::jsonb,supplier_binding_snapshot),
      now()+interval '10 minutes' FROM api_v2_checkout_intents WHERE id=$4`,
      [
        intentId,
        digest(intentId),
        digest(payId),
        intent,
        sourceConfig.productId ?? null,
        sourceConfig.binding ? JSON.stringify(sourceConfig.binding) : null,
      ],
    );
    await db.pool.query(
      `INSERT INTO api_v2_payments(id,checkout_intent_id,customer_id,amount_vnd,merchant_fingerprint,order_code,description,status,provider_link_id,receipt_hash,expires_at)
      VALUES($1,$2,$3,5000,$4,$5,$6,'PAID',$7,$8,now()+interval '10 minutes')`,
      [payId, intentId, customer, merchant, code, description, 'LINK_' + payId, reference],
    );
    await db.pool.query(
      `INSERT INTO api_v2_payment_inbox(event_key,merchant_fingerprint,raw_body_hash,order_code,link_id,receipt_hash,amount_vnd,currency,remote_status,description,processed_at,payment_id,result)
      VALUES($1,$2,$3,$4,$5,$6,5000,'VND','PAID',$7,now(),$8,'PAID')`,
      [
        digest('event:' + payId),
        merchant,
        digest('raw:' + payId),
        code,
        'LINK_' + payId,
        reference,
        description,
        payId,
      ],
    );
    await db.pool.query(
      `INSERT INTO api_v2_payment_outbox(id,payment_id,dedupe_key,kind) VALUES(gen_random_uuid(),$1,$2,'PAYMENT_CONFIRMED')`,
      [payId, 'paid:' + payId],
    );
    return payId;
  };
  const newDispatched = async (sourceConfig = {}) => {
    const payId = await newPaid(sourceConfig),
      r = await reserve(payId);
    assert.equal(r.statusCode, 202, r.body);
    const p = (
      await db.pool.query('SELECT * FROM api_v2_supplier_purchases WHERE payment_id=$1', [payId])
    ).rows[0];
    const token = randomUUID();
    await db.pool.query(
      "UPDATE api_v2_supplier_purchases SET dispatch_token=$2,dispatched_at=now(),state='DISPATCHING' WHERE id=$1",
      [p.id, token],
    );
    await db.pool.query(
      'INSERT INTO api_v2_purchase_dispatch_fences(purchase_id,dispatch_token) VALUES($1,$2)',
      [p.id, token],
    );
    return { ...p, dispatch_token: token };
  };
  const evidenceFor = (p, result, extra = {}) =>
    sendEvidence(result, undefined, {
      operationKey: p.operation_key,
      dispatchToken: p.dispatch_token,
      providerReference: 'ref:' + p.id,
      supplierId: p.supplier_id,
      ...extra,
    });
  const transitioning = await newDispatched();
  assert.equal(
    (await evidenceFor(transitioning, 'PENDING', { deliveryItems: undefined })).statusCode,
    200,
  );
  assert.equal(
    (
      await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [
        transitioning.id,
      ])
    ).rows[0].state,
    'PENDING',
  );
  assert.equal((await evidenceFor(transitioning, 'CONFIRMED')).statusCode, 200);
  assert.equal(
    (
      await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [
        transitioning.id,
      ])
    ).rows[0].state,
    'CONFIRMED',
  );
  const ambiguous = await newDispatched();
  assert.equal(
    (await evidenceFor(ambiguous, 'UNKNOWN', { deliveryItems: undefined })).statusCode,
    200,
  );
  assert.equal((await evidenceFor(ambiguous, 'CONFIRMED')).statusCode, 200);
  assert.equal(
    (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [ambiguous.id]))
      .rows[0].state,
    'REVIEW',
    'ambiguous outcome never redispatches',
  );
  const failed = await newDispatched();
  await evidenceFor(failed, 'FAILED', { deliveryItems: undefined });
  assert.equal(
    (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [failed.id]))
      .rows[0].state,
    'FAILED',
  );
  const drift = await newDispatched();
  await evidenceFor(drift, 'CONFIRMED', { unitCostVnd: 1001 });
  assert.equal(
    (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [drift.id]))
      .rows[0].state,
    'REVIEW',
  );
  const manual = await newDispatched();
  await evidenceFor(manual, 'CONFIRMED', { deliveryItems: undefined });
  assert.equal(
    (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [manual.id]))
      .rows[0].state,
    'REVIEW',
  );
  const reused = await newDispatched();
  await evidenceFor(reused, 'CONFIRMED', { providerReference: 'v7-private-provider-ref' });
  assert.equal(
    (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [reused.id]))
      .rows[0].state,
    'REVIEW',
  );
  const rolledBack = await newDispatched();
  await db.pool
    .query(`CREATE FUNCTION v7_fail_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.action='API_V2_PURCHASE_CONFIRMED' THEN RAISE EXCEPTION 'PRIVATE_AUDIT_FAILURE'; END IF;RETURN NEW;END $$`);
  await db.pool.query(
    'CREATE TRIGGER v7_fail_confirmation BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION v7_fail_confirmation()',
  );
  assert.equal((await evidenceFor(rolledBack, 'CONFIRMED')).statusCode, 503);
  assert.equal(
    (
      await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [
        rolledBack.id,
      ])
    ).rows[0].state,
    'DISPATCHING',
  );
  assert.equal(
    (
      await db.pool.query(
        'SELECT count(*)::int n FROM api_v2_delivery_records WHERE purchase_id=$1',
        [rolledBack.id],
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await db.pool.query(
        'SELECT processed_at FROM api_v2_fulfillment_inbox WHERE purchase_id=$1',
        [rolledBack.id],
      )
    ).rows[0].processed_at,
    null,
  );
  await db.pool.query('DROP TRIGGER v7_fail_confirmation ON audit_logs');
  assert.equal(
    (await req('POST', '/admin/purchases/' + rolledBack.id + '/reconcile', {})).statusCode,
    403,
  );
  subject = ownerSubject;
  const reconciled = await req('POST', '/admin/purchases/' + rolledBack.id + '/reconcile', {});
  assert.equal(reconciled.statusCode, 200, reconciled.body);
  assert.equal(reconciled.json().data.processed, 1);
  subject = customerSubject;
  assert.equal(
    (
      await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [
        rolledBack.id,
      ])
    ).rows[0].state,
    'CONFIRMED',
  );
  const paymentReview = await newPaid();
  await db.pool.query('UPDATE api_v2_payments SET needs_review=true WHERE id=$1', [paymentReview]);
  assert.equal((await reserve(paymentReview)).json().error.code, 'PURCHASE_REVIEW_REQUIRED');
  for (const supplier of ['canboso', 'vuavia']) {
    await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id=$1", [supplier]);
    if (supplier === 'vuavia')
      await db.pool.query(`UPDATE vuavia_purchase_control SET enabled=true,currency_verified=true,
      approved_by='V7_LOCAL_ONLY',approved_at=now(),verification_reference='V7_LOCAL_ONLY'`);
    else await db.pool.query('UPDATE canboso_purchase_control SET enabled=true');
    const offer = randomUUID(),
      nativeProduct = randomUUID();
    await db.pool.query(
      `INSERT INTO supplier_offers(id,supplier_id,external_product_id,title,product_type,price_currency,price_amount,
      stock_count,stock_status,last_synced_at,metadata,enabled) VALUES($1,$2,$3,'V7 native','account','VND',1000,4,'IN_STOCK',now(),'{"deliveryType":"AUTO"}',true)`,
      [offer, supplier, 'v7-' + supplier],
    );
    await db.pool.query(
      `INSERT INTO store_products(id,supplier_offer_id,display_name,sale_price_vnd,sellable) VALUES($1,$2,'V7 native',2500,true)`,
      [nativeProduct, offer],
    );
    await db.pool.query(
      `INSERT INTO audit_logs(action,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED',$1,'{"fields":["title"]}')`,
      [nativeProduct],
    );
    const nativeConfig = {
      productId: nativeProduct,
      binding: {
        ...intentBinding,
        supplierId: supplier,
        sourceId: offer,
        offerId: offer,
        externalProductId: 'v7-' + supplier,
        metadata: { deliveryType: 'AUTO' },
      },
    };
    const beforeApproval = await newPaid(nativeConfig);
    assert.equal(
      (await reserve(beforeApproval)).json().error.code,
      'SUPPLIER_CAPABILITY_UNAVAILABLE',
    );
    await db.pool.query(
      "UPDATE api_v2_fulfillment_supplier_control SET enabled=true,approval_reference='V7_LOCAL_ONLY' WHERE supplier_id=$1",
      [supplier],
    );
    const native = await newDispatched(nativeConfig);
    assert.equal(Number(native.total_cost_vnd), 2000);
    const evidenceResult = await evidenceFor(native, 'CONFIRMED');
    assert.equal(evidenceResult.statusCode, 200, evidenceResult.body);
    assert.equal(
      (await db.pool.query('SELECT state FROM api_v2_supplier_purchases WHERE id=$1', [native.id]))
        .rows[0].state,
      'CONFIRMED',
    );
    await db.pool.query(
      'UPDATE api_v2_fulfillment_supplier_control SET enabled=false WHERE supplier_id=$1',
      [supplier],
    );
    assert.equal(
      (await evidenceFor(native, 'PENDING')).json().error.code,
      'SUPPLIER_CAPABILITY_UNAVAILABLE',
    );
  }
  await db.pool.query(
    `GRANT UPDATE(dispatch_token) ON api_v2_supplier_purchases TO ${fulfillment}`,
  );
  assert.equal((await reserve(paymentId)).statusCode, 503, 'writer cannot have dispatch grants');
  await db.pool.query(
    `REVOKE UPDATE(dispatch_token) ON api_v2_supplier_purchases FROM ${fulfillment}`,
  );
  await db.pool.query('UPDATE api_v2_fulfillment_runtime_control SET enabled=false');
  assert.equal((await reserve(paymentId)).statusCode, 503);
  assert.equal((await evidenceFor(transitioning, 'PENDING')).statusCode, 503);
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int n FROM api_v2_fulfillment_outbox WHERE dispatch_state<>'BLOCKED'",
      )
    ).rows[0].n,
    0,
  );
  const safe = await req('GET', '/customer/purchases/' + purchase.id);
  assert.doesNotMatch(
    safe.body,
    /encrypted-item|v7-private-provider-ref|ciphertext|nonce|auth_tag|source_snapshot|operation_key|dispatch_token|unit_cost/,
  );
  assert.doesNotMatch(logs, /encrypted-item|v7-private-provider-ref|PRIVATE_AUDIT_FAILURE|Bearer/);
  assert(!logs.includes(evidenceSecret));
  assert(!logs.includes(key));
  const counts = await Promise.all(
    [
      'orders',
      'payments',
      'payment_intents',
      'worker_jobs',
      'supplier_purchases',
      'fulfillments',
    ].map(async (t) => Number((await db.pool.query(`SELECT count(*) n FROM ${t}`)).rows[0].n)),
  );
  assert.deepEqual(counts, [0, 0, 0, 0, 0, 0]);
});
