import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { isolatedTestDatabase, localDatabaseUrl } from '@sumistore/database';
import { createApiV2 } from '../dist/bootstrap.js';
import { DatabaseService } from '../dist/common/database/database.service.js';
import { verifiedDeliverySql as v1Evidence } from '../../../packages/fulfillment/dist/channel-projection.js';
import { verifiedDeliverySql as v2Evidence } from '../dist/modules/orders/order-delivery.sql.js';
import { AdminReadRepository } from '../../api/dist/admin-read-model.js';

const headers = { authorization: 'Bearer phase4-admin-token-fixture-01' };
test('Phase 4 orders are read-only, bounded and fail closed without auth/DB', async (t) => {
  const { app } = await createApiV2({ APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' });
  t.after(() => app.close());
  for (const path of ['/api/v2/admin/orders', '/api/v2/customer/orders'])
    assert.equal((await app.inject({ url: path })).statusCode, 401);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
    assert.equal(
      (
        await app.inject({
          method,
          url: '/api/v2/admin/orders/' + randomUUID(),
          headers,
          payload: '{invalid',
        })
      ).statusCode,
      405,
    );
  for (const query of ['page=0', 'limit=101', 'page=102&limit=100', 'unknown=1', 'from=bad'])
    assert.equal(
      (await app.inject({ url: '/api/v2/admin/orders?' + query, headers })).statusCode,
      503,
      'auth is evaluated before query',
    );
  assert.equal(
    (await app.inject({ url: '/api/v2/admin/orders/not-a-uuid', headers })).statusCode,
    503,
  );
});

test('Phase 4 real DB ownership, Admin role, pagination, status and delivery redaction', async (t) => {
  const db = await isolatedTestDatabase();
  const role = 'v4_reader_' + randomUUID().replaceAll('-', '');
  let app;
  const adminSubject = randomUUID(),
    ownerSubject = randomUUID(),
    customerSubject = randomUUID(),
    otherSubject = randomUUID();
  t.after(async () => {
    await app?.close();
    await db.pool.query(`DROP OWNED BY ${role}`);
    await db.pool.query(`DROP ROLE ${role}`);
    await db.close();
  });
  await db.pool.query(
    `CREATE ROLE ${role} LOGIN PASSWORD 'v4_local_only' NOSUPERUSER NOBYPASSRLS NOINHERIT`,
  );
  await db.pool.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
  const tables = [
    'admin_users',
    'customers',
    'customer_identities',
    'orders',
    'store_products',
    'supplier_products',
    'suppliers',
    'payment_intents',
    'payments',
    'supplier_purchases',
    'synthetic_purchase_authorizations',
    'fulfillment_delivery_parts',
    'payment_events',
    'fulfillments',
    'delivery_attempts',
    'purchase_events',
    'reconciliation_cases',
    'audit_logs',
    'refund_requests',
  ];
  for (const table of tables) {
    await db.pool.query(`GRANT SELECT ON ${table} TO ${role}`);
    await db.pool.query(`CREATE POLICY v4_read ON ${table} FOR SELECT TO ${role} USING(true)`);
  }
  await db.pool.query(`GRANT SELECT ON catalog_supplier_projection TO ${role}`);
  const source = randomUUID(),
    product = randomUUID(),
    customer = randomUUID(),
    otherCustomer = randomUUID(),
    order = randomUUID(),
    otherOrder = randomUUID();
  await db.pool.query(
    `INSERT INTO admin_users(auth_subject,role) VALUES($1,'ADMIN'),($2,'OWNER')`,
    [adminSubject, ownerSubject],
  );
  await db.pool.query(
    `INSERT INTO customers(id,email) VALUES($1,'customer@example.test'),($2,'other@example.test')`,
    [customer, otherCustomer],
  );
  await db.pool.query(
    `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'SUPABASE',$2,now()),($3,'SUPABASE',$4,now())`,
    [customer, customerSubject, otherCustomer, otherSubject],
  );
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,name,stock_qty,stock_status,supplier_active,synced_at) VALUES($1,'v4-source','Private source',5,'IN_STOCK',true,now())`,
    [source],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,sale_price_vnd,sellable) VALUES($1,$2,'Order product',2500,true)`,
    [product, source],
  );
  await db.pool.query(
    `INSERT INTO orders(id,public_code,customer_id,store_product_id,quantity,sale_price_snapshot_vnd,payment_state,purchase_state,fulfillment_state,refund_state) VALUES($1,'V4-OWNED',$2,$3,1,2500,'PAID','PURCHASED','DELIVERED','NONE'),($4,'V4-OTHER',$5,$3,1,2500,'PENDING_PAYMENT','NOT_QUEUED','NOT_READY','NONE')`,
    [order, customer, product, otherOrder, otherCustomer],
  );
  await db.pool.query(
    `INSERT INTO fulfillments(order_id,state,ciphertext,nonce,auth_tag,key_version) VALUES($1,'DELIVERED',decode('cafe','hex'),decode('000000000000000000000000','hex'),decode('00000000000000000000000000000000','hex'),'v4-key')`,
    [order],
  );
  const fulfillment = (
    await db.pool.query('SELECT id FROM fulfillments WHERE order_id=$1', [order])
  ).rows[0].id;
  await db.pool.query(
    `INSERT INTO delivery_attempts(fulfillment_id,channel,attempt_no,outcome,telegram_message_id) VALUES($1,'WEBSITE',1,'SENT','PRIVATE_DELIVERY_MESSAGE')`,
    [fulfillment],
  );
  await db.pool.query(
    `INSERT INTO purchase_events(order_id,event_key,kind,previous_state,next_state,reason_code,reference_hash) VALUES($1,'v4-event','PURCHASE_CONFIRMED','PURCHASING','PURCHASED','PRIVATE_REASON','PRIVATE_HASH')`,
    [order],
  );
  const url = new URL(localDatabaseUrl());
  url.username = role;
  url.password = 'v4_local_only';
  url.searchParams.set('options', `-c search_path=${db.schema},public`);
  let logs = '';
  const destination = new Writable({
    write(chunk, _encoding, done) {
      logs += chunk;
      done();
    },
  });
  ({ app } = await createApiV2(
    {
      APP_ENV: 'test',
      API_V2_LOG_LEVEL: 'info',
      DATABASE_URL: url.toString(),
      API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
      API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
    },
    destination,
  ));
  const original = globalThis.fetch;
  let subject = adminSubject;
  let authMode = 'ok';
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://synthetic.supabase.co/auth/v1/user');
    assert.equal(init.method, 'GET');
    if (authMode === 'reject') return new Response('{}', { status: 401 });
    if (authMode === 'down') throw new Error('PRIVATE_AUTH_FAILURE');
    if (authMode === 'huge') return new Response('x'.repeat(65537));
    return Response.json({ id: subject });
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  const admin = (path) => app.inject({ url: '/api/v2/admin' + path, headers });
  const customerRequest = (path) => app.inject({ url: '/api/v2/customer' + path, headers });
  let response = await admin('/orders');
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.total, 2);
  assert.equal(response.json().data.items.length, 2);
  const owned = response.json().data.items.find((item) => item.id === order);
  assert.equal(owned.status, 'UNKNOWN');
  assert.equal(owned.deliveryEvidence, 'UNVERIFIED');
  assert.equal(owned.fulfillmentState, 'UNKNOWN');
  assert.equal(owned.amountVnd, 2500);
  assert.equal(
    owned.customerRef,
    `customer-${createHash('sha256').update(customer).digest('hex').slice(0, 12)}`,
  );
  assert.doesNotMatch(
    response.body,
    /PRIVATE|ciphertext|nonce|auth_tag|supplierCost|cost_price|telegram_message/,
  );
  assert.equal((await admin('/orders?status=DELIVERED')).json().data.total, 0);
  assert.equal((await admin('/orders?status=ATTENTION')).json().data.total, 1);
  assert.equal((await admin('/orders?search=V4-OWNED')).json().data.total, 1);
  assert.equal((await admin('/orders?page=2&limit=1')).json().data.total, 2);
  assert.equal((await admin('/orders?page=99&limit=1')).json().data.total, 2);
  assert.deepEqual((await admin('/orders?page=99&limit=1')).json().data.items, []);
  assert.equal((await admin('/orders?status=PENDING_PAYMENT')).json().data.total, 1);
  assert.equal(
    (await admin('/orders?search=%25')).json().data.total,
    0,
    'search wildcard stays literal',
  );
  assert.equal((await admin('/orders?channel=UNKNOWN')).json().data.total, 2);
  assert.equal((await admin('/orders?channel=WEBSITE')).json().data.total, 0);
  assert.equal(
    (await admin('/orders?from=2000-01-01T00:00:00Z&to=2000-01-02T00:00:00Z')).json().data.total,
    0,
  );
  const created = response.json().data.items[0].createdAt;
  const from = new Date(Date.parse(created) - 86400000).toISOString(),
    to = new Date(Date.parse(created) + 86400000).toISOString();
  assert.equal(
    (
      await admin('/orders?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to))
    ).json().data.total,
    2,
  );
  for (const query of [
    'page=0',
    'page=102&limit=100',
    'customerId=' + otherCustomer,
    'limit=1&limit=2',
    'from=2026-11-21T00:00:00Z&to=2026-11-20T00:00:00Z',
    'from=2024-01-01T00:00:00Z&to=2026-01-01T00:00:00Z',
  ])
    assert.equal((await admin('/orders?' + query)).statusCode, 400, query);
  response = await admin('/orders/' + order);
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().data.timeline.length, 2);
  assert.doesNotMatch(response.body, /PRIVATE|delivery_message|PRIVATE_HASH/);
  assert.equal((await admin('/orders/' + order + '?includeSecrets=true')).statusCode, 400);
  const legacy = new AdminReadRepository(db.pool, 60);
  const legacyDetail = await legacy.getOrder(order, 'admin');
  assert.equal(response.json().data.status, legacyDetail.orderState);
  assert.equal(response.json().data.paymentStatus, legacyDetail.paymentStatus);
  assert.equal(response.json().data.deliveryEvidence, legacyDetail.deliveryEvidence);
  assert.equal((await admin('/orders/' + randomUUID())).statusCode, 404);
  assert.equal((await admin('/orders/not-a-uuid')).statusCode, 400);
  assert.equal((await admin('/orders?limit=101')).statusCode, 400);
  assert.equal((await admin('/orders?from=bad')).statusCode, 400);
  subject = ownerSubject;
  response = await admin('/orders/' + order);
  assert.equal(response.statusCode, 200);
  assert.equal(
    response.json().data.customerRef,
    `customer-${createHash('sha256').update(customer).digest('hex').slice(0, 12)}`,
  );
  assert.doesNotMatch(response.body, /customer@example/);
  subject = customerSubject;
  response = await customerRequest('/orders');
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.total, 1);
  assert.equal(response.json().data.items[0].publicCode, 'V4-OWNED');
  assert.doesNotMatch(response.body, /V4-OTHER|PRIVATE|customer@example|supplier|cost|nonce/);
  response = await customerRequest('/orders/' + order);
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().data.publicCode, 'V4-OWNED');
  assert.equal(response.json().data.timeline.length, 2);
  response = await customerRequest('/orders/' + order + '/delivery');
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.publicCode, 'V4-OWNED');
  assert.equal(response.json().data.access, 'UNAVAILABLE');
  assert.equal(response.json().data.download, null);
  response = await app.inject({
    method: 'POST',
    url: '/api/v2/customer/orders/' + order + '/refund',
    headers: { ...headers, 'content-type': 'application/json' },
    payload: '{}',
  });
  assert.equal(response.statusCode, 503, response.body);
  assert.equal(response.json().error.code, 'REFUND_V1_OWNER_ACTIVE');
  assert.equal((await customerRequest('/orders/' + otherOrder)).statusCode, 404);
  assert.equal((await customerRequest('/orders/' + randomUUID())).statusCode, 404);
  assert.equal((await customerRequest('/orders?limit=51')).statusCode, 400);
  subject = otherSubject;
  assert.equal((await customerRequest('/orders')).json().data.total, 1);
  assert.equal((await customerRequest('/orders/' + order)).statusCode, 404);
  assert.equal((await customerRequest('/orders?status=DELIVERED')).json().data.total, 0);
  subject = customerSubject;
  assert.equal((await customerRequest('/orders?search=V4-OTHER')).json().data.total, 0);
  assert.equal((await customerRequest('/orders?customerId=' + otherCustomer)).statusCode, 400);
  assert.equal((await customerRequest('/orders?page=99&limit=1')).json().data.total, 1);
  assert.deepEqual((await customerRequest('/orders?page=99&limit=1')).json().data.items, []);

  // Raw DELIVERED/SENT is insufficient. Check persisted-evidence parity before/after
  // adding a properly acknowledged website ZIP part, then after a later uncertain attempt.
  const evidence = async () => {
    const value = (
      await db.pool.query(
        `SELECT (${v1Evidence()}) AS v1,(${v2Evidence}) AS v2 FROM orders o WHERE o.id=$1`,
        [order],
      )
    ).rows[0];
    assert.equal(value.v1, value.v2);
    return value.v2;
  };
  assert.equal(await evidence(), false);
  const webMessage = 'WEB:' + fulfillment + ':1';
  await db.pool.query(
    `UPDATE delivery_attempts SET telegram_message_id=$2,delivery_part=1 WHERE fulfillment_id=$1`,
    [fulfillment, webMessage],
  );
  await db.pool.query(
    `INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,state,message_id,part_kind)
    VALUES($1,1,'SENT',$2,'CREDENTIAL_ZIP_DOCUMENT')`,
    [fulfillment, webMessage],
  );
  assert.equal(await evidence(), true);
  response = await customerRequest('/orders/' + order);
  assert.equal(response.json().data.status, 'DELIVERED');
  assert.equal(response.json().data.deliveryEvidence, 'VERIFIED');
  assert.doesNotMatch(response.body, /WEB:|ciphertext|nonce|v4-key|telegram_message|PRIVATE/);
  await db.pool.query(
    `INSERT INTO delivery_attempts(fulfillment_id,channel,attempt_no,outcome,attempted_at)
    VALUES($1,'WEBSITE',2,'UNCERTAIN',clock_timestamp()+interval '1 second')`,
    [fulfillment],
  );
  assert.equal(await evidence(), false);
  assert.equal(
    (await customerRequest('/orders/' + order)).json().data.deliveryEvidence,
    'UNVERIFIED',
  );

  await db.pool.query(
    `INSERT INTO purchase_events(order_id,event_key,kind,next_state,reason_code,reference_hash)
    SELECT $1,'v4-many-'||n,'PRIVATE_KIND','PRIVATE_STATE','PRIVATE_REASON','PRIVATE_REFERENCE' FROM generate_series(1,120) n`,
    [order],
  );
  response = await customerRequest('/orders/' + order);
  assert.equal(response.json().data.timeline.length, 100);
  assert.equal(response.json().data.timelineHasMore, true);
  assert.doesNotMatch(
    response.body,
    /PRIVATE|referenceHash|reasonCode|ciphertext|auth_tag|customer@example/,
  );
  await db.pool.query('UPDATE customer_identities SET verified_at=NULL WHERE provider_subject=$1', [
    customerSubject,
  ]);
  assert.equal((await customerRequest('/orders')).statusCode, 401);
  await db.pool.query(
    'UPDATE customer_identities SET verified_at=now() WHERE provider_subject=$1',
    [customerSubject],
  );
  await db.pool.query('DELETE FROM customer_identities WHERE provider_subject=$1', [otherSubject]);
  subject = otherSubject;
  assert.equal((await customerRequest('/orders')).statusCode, 401);
  subject = randomUUID();
  assert.equal((await customerRequest('/orders')).statusCode, 401);
  subject = customerSubject;
  for (const [mode, status] of [
    ['reject', 401],
    ['down', 503],
    ['huge', 503],
  ]) {
    authMode = mode;
    assert.equal((await customerRequest('/orders')).statusCode, status, mode);
  }
  authMode = 'ok';
  subject = adminSubject;
  await db.pool.query('UPDATE admin_users SET active=false WHERE auth_subject=$1', [adminSubject]);
  assert.equal((await admin('/orders')).statusCode, 403);
  await db.pool.query("UPDATE admin_users SET active=true,role='SUPPORT' WHERE auth_subject=$1", [
    adminSubject,
  ]);
  assert.equal((await admin('/orders/' + order)).statusCode, 403);
  subject = ownerSubject;
  assert.equal((await admin('/orders')).statusCode, 200);
  const unsafeOrder = randomUUID();
  await db.pool.query(
    `INSERT INTO orders(id,public_code,customer_id,quantity,sale_price_snapshot_vnd)
    VALUES($1,'V4-UNSAFE',$2,2,9007199254740991)`,
    [unsafeOrder, customer],
  );
  response = await admin('/orders/' + unsafeOrder);
  assert.equal(response.statusCode, 503, 'unsafe integer amounts fail closed instead of rounding');
  assert.doesNotMatch(response.body, /9007199254740991|cost|postgres/);
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/v2/customer/orders', headers, payload: {} }))
      .statusCode,
    405,
  );
  const pool = app.get(DatabaseService).pool;
  await assert.rejects(
    pool.query('UPDATE orders SET quantity=2'),
    (error) => error.code === '25006',
  );
  assert.equal(app.get(DatabaseService).pool, pool, 'orders reuse the existing read pool');
  await app.close();
  await assert.rejects(
    app.get(DatabaseService).read((reader) => reader.query('UPDATE orders SET quantity=2')),
  );
  assert.doesNotMatch(logs, /PRIVATE|customer@example|delivery_message|postgres(?:ql)?:|Bearer/);
});

test('Admin CRUD opt-in cannot enable order writes or downloads', async (t) => {
  const { app } = await createApiV2({
    APP_ENV: 'test',
    API_V2_LOG_LEVEL: 'silent',
    API_V2_ADMIN_WRITES_ENABLED: 'true',
    DATABASE_URL: 'postgresql://v4_reader:fixture@127.0.0.1:54329/sumistore',
    API_V2_ADMIN_WRITE_DATABASE_URL: 'postgresql://v4_writer:fixture@127.0.0.1:54329/sumistore',
  });
  t.after(() => app.close());
  for (const namespace of ['admin', 'customer'])
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      const result = await app.inject({
        method,
        url: `/api/v2/${namespace}/orders/${randomUUID()}`,
        headers,
        payload: '{invalid',
      });
      assert.equal(result.statusCode, 405);
    }
  assert.equal(
    (await app.inject({ url: `/api/v2/customer/orders/${randomUUID()}/delivery`, headers }))
      .statusCode,
    503,
  );
  assert.equal((await app.inject({ url: '/api/v2/checkout' })).statusCode, 404);
});
