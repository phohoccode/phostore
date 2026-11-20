import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { isolatedTestDatabase, localDatabaseUrl } from '@sumistore/database';
import { createApiV2 } from '../dist/bootstrap.js';
import { parseApiV2Config } from '../dist/common/config/config.js';
import {
  CheckoutWriteDatabaseService,
  checkoutInsertColumns,
} from '../dist/common/database/checkout-write-database.service.js';
const env = { APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' };
const secret = 'phase5-local-fixture-quote-secret-only';
const headers = {
  authorization: 'Bearer phase5-local-fixture-customer-01',
  'content-type': 'application/json',
};
test('Phase 5 opt-in, configuration and HTTP mutation boundary fail closed', async (t) => {
  const { app } = await createApiV2(env);
  t.after(() => app.close());
  assert.equal(app.get(CheckoutWriteDatabaseService).pool, undefined);
  for (const input of [
    { API_V2_CHECKOUT_ENABLED: 'true' },
    { API_V2_CHECKOUT_ENABLED: 'invalid' },
    { API_V2_CHECKOUT_QUOTE_SECRET: 'short-secret' },
    { API_V2_CHECKOUT_DATABASE_URL: 'postgresql://u:p@remote.invalid/db' },
  ])
    assert.throws(() => parseApiV2Config({ ...env, ...input }), /API_V2_CONFIG_INVALID/);
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: '/api/v2/customer/checkout',
        headers,
        payload: '{invalid',
      })
    ).statusCode,
    405,
  );
  const path = '/api/v2/customer/checkout/quote';
  assert.equal((await app.inject({ method: 'POST', url: path, payload: {} })).statusCode, 401);
  for (const extra of [
    { origin: 'https://evil.test' },
    { cookie: 'secret=private' },
    { 'sec-fetch-site': 'same-origin' },
  ])
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: path,
          headers: { ...headers, ...extra },
          payload: {},
        })
      ).statusCode,
      403,
    );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: path + '?customerId=' + randomUUID(),
        headers,
        payload: {},
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: path,
        headers: { ...headers, 'content-type': 'text/plain' },
        payload: '{}',
      })
    ).statusCode,
    415,
  );
  assert.equal(
    (await app.inject({ method: 'POST', url: path, headers, payload: 'x'.repeat(65537) }))
      .statusCode,
    413,
  );
});

test('Phase 5 real PostgreSQL ownership, idempotency, locking, immutable snapshots and rollback', async (t) => {
  const db = await isolatedTestDatabase();
  const reader = 'v5_reader_' + randomUUID().replaceAll('-', ''),
    writer = 'v5_writer_' + randomUUID().replaceAll('-', '');
  let app,
    quoteOnly,
    logs = '',
    subject = randomUUID();
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await app?.close();
    await quoteOnly?.close();
    for (const role of [reader, writer]) {
      await db.pool.query(`DROP OWNED BY ${role}`);
      await db.pool.query(`DROP ROLE ${role}`);
    }
    await db.close();
  });
  await db.pool.query(
    await readFile(new URL('../sql/phase05-checkout.sql', import.meta.url), 'utf8'),
  );
  for (const role of [reader, writer]) {
    await db.pool.query(
      `CREATE ROLE ${role} LOGIN PASSWORD 'phase5_local_only' NOSUPERUSER NOBYPASSRLS NOINHERIT`,
    );
    await db.pool.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
    for (const table of [
      'store_products',
      'supplier_products',
      'supplier_offers',
      'suppliers',
      'categories',
      'settings',
      'customer_identities',
      'api_v2_checkout_intents',
      'audit_logs',
    ]) {
      await db.pool.query(`GRANT SELECT ON ${table} TO ${role}`);
      await db.pool.query(
        `CREATE POLICY v5_read_${role} ON ${table} FOR SELECT TO ${role} USING(true)`,
      );
    }
    await db.pool.query(`GRANT SELECT ON catalog_supplier_projection TO ${role}`);
  }
  await db.pool.query(`GRANT UPDATE(version) ON store_products TO ${writer}`);
  await db.pool.query(
    `CREATE POLICY v5_lock ON store_products FOR UPDATE TO ${writer} USING(true) WITH CHECK(true)`,
  );
  await db.pool.query(
    `GRANT INSERT(${checkoutInsertColumns.join(',')}) ON api_v2_checkout_intents TO ${writer}`,
  );
  await db.pool.query(
    `GRANT INSERT(actor_subject,action,aggregate_type,aggregate_id,metadata) ON audit_logs TO ${writer}`,
  );
  for (const table of ['api_v2_checkout_intents', 'audit_logs'])
    await db.pool.query(
      `CREATE POLICY v5_insert ON ${table} FOR INSERT TO ${writer} WITH CHECK(true)`,
    );
  const customer = randomUUID(),
    otherCustomer = randomUUID(),
    otherSubject = randomUUID(),
    source = randomUUID(),
    product = randomUUID();
  await db.pool.query('INSERT INTO customers(id) VALUES($1),($2)', [customer, otherCustomer]);
  await db.pool.query(
    `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at)
    VALUES($1,'SUPABASE',$2,now()),($3,'SUPABASE',$4,now())`,
    [customer, subject, otherCustomer, otherSubject],
  );
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at)
    VALUES($1,'phase5-local-product','Private supplier title',1000,10,'IN_STOCK',true,now())`,
    [source],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,sale_price_vnd,sellable)
    VALUES($1,$2,'Approved public title',2500,true)`,
    [product, source],
  );
  await db.pool.query(
    `INSERT INTO audit_logs(action,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED',$1,'{"fields":["title"]}')`,
    [product],
  );
  const url = (role) => {
    const value = new URL(localDatabaseUrl());
    value.username = role;
    value.password = 'phase5_local_only';
    value.searchParams.set('options', `-c search_path=${db.schema},public`);
    return value.toString();
  };
  const base = {
    ...env,
    DATABASE_URL: url(reader),
    API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
    API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
    API_V2_CHECKOUT_QUOTE_SECRET: secret,
  };
  const enabled = {
    ...base,
    API_V2_CHECKOUT_ENABLED: 'true',
    API_V2_CHECKOUT_DATABASE_URL: url(writer),
    API_V2_RATE_LIMIT_MAX: '600',
  };
  for (const extra of [
    { API_V2_CHECKOUT_DATABASE_URL: url(reader) },
    { API_V2_CHECKOUT_DATABASE_URL: url(writer).replace('/sumistore', '/different') },
    { API_V2_ADMIN_WRITE_DATABASE_URL: url(writer) },
  ])
    assert.throws(() => parseApiV2Config({ ...enabled, ...extra }), /API_V2_CONFIG_INVALID/);
  globalThis.fetch = async (target, init) => {
    assert.equal(String(target), 'https://synthetic.supabase.co/auth/v1/user');
    assert.equal(init.method, 'GET');
    return Response.json({ id: subject });
  };
  ({ app: quoteOnly } = await createApiV2(base));
  const request = (app, method, path, payload) =>
    app.inject({
      method,
      url: '/api/v2/customer/checkout' + path,
      headers,
      ...(payload ? { payload } : {}),
    });
  const post = (path, payload) => request(app, 'POST', path, payload);
  const quote = async (quantity = 2) => {
    const r = await post('/quote', { productId: product, quantity });
    assert.equal(r.statusCode, 200, r.body);
    return r.json().data;
  };
  const onlyQuote = await request(quoteOnly, 'POST', '/quote', { productId: product, quantity: 2 });
  assert.equal(onlyQuote.statusCode, 200, onlyQuote.body);
  assert.equal(
    (
      await request(quoteOnly, 'POST', '', {
        quoteToken: onlyQuote.json().data.quoteToken,
        idempotencyKey: randomUUID(),
      })
    ).statusCode,
    405,
  );
  ({ app } = await createApiV2(
    { ...enabled, API_V2_LOG_LEVEL: 'info' },
    new Writable({
      write(chunk, _enc, done) {
        logs += chunk;
        done();
      },
    }),
  ));
  const count = async (table) =>
    Number((await db.pool.query(`SELECT count(*) n FROM ${table}`)).rows[0].n);
  const counts = async () =>
    Promise.all(
      [
        'orders',
        'payment_intents',
        'payments',
        'worker_jobs',
        'supplier_purchases',
        'checkout_stock_reservations',
        'checkout_request_keys',
      ].map(count),
    );
  const baseline = await counts();
  for (const body of [
    { productId: product, quantity: 0 },
    { productId: product, quantity: 101 },
    { productId: product, quantity: 1, priceVnd: 1 },
    { productId: product, quantity: 1, customerId: customer },
  ])
    assert.equal((await post('/quote', body)).statusCode, 400);
  const q = await quote();
  assert.equal(q.totalVnd, 5000);
  assert.equal(q.paymentEnabled, false);
  assert.equal(q.stockReserved, false);
  const key = randomUUID(),
    payload = { quoteToken: q.quoteToken, idempotencyKey: key };
  const concurrent = await Promise.all([post('', payload), post('', payload)]);
  for (const result of concurrent) assert.equal(result.statusCode, 201, result.body);
  const intent = concurrent[0].json().data;
  assert.equal(concurrent[1].json().data.id, intent.id);
  assert.equal(await count('api_v2_checkout_intents'), 1);
  assert.equal(intent.owner, 'API_V2');
  assert.equal(intent.payment.enabled, false);
  assert.equal(intent.totalVnd, 5000);
  assert.equal(
    Number(
      (
        await db.pool.query(
          `SELECT count(*) n FROM audit_logs WHERE action='API_V2_CHECKOUT_INTENT_CREATED'`,
        )
      ).rows[0].n,
    ),
    1,
  );
  assert.equal((await request(app, 'GET', '/intents/' + intent.id)).statusCode, 200);
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 180000;
    assert.equal(
      (await post('', payload)).json().data.id,
      intent.id,
      'committed replay works after quote expiry',
    );
  } finally {
    Date.now = realNow;
  }
  const ownerSubject = subject;
  subject = otherSubject;
  assert.equal((await request(app, 'GET', '/intents/' + intent.id)).statusCode, 404);
  assert.equal(
    (await post('', { ...payload, idempotencyKey: randomUUID() })).json().error.code,
    'QUOTE_INVALID',
  );
  subject = randomUUID();
  assert.equal((await post('/quote', { productId: product, quantity: 1 })).statusCode, 401);
  subject = ownerSubject;
  const different = await quote(1);
  assert.equal(
    (await post('', { quoteToken: different.quoteToken, idempotencyKey: key })).json().error.code,
    'IDEMPOTENCY_CONFLICT',
  );
  assert.equal(
    (
      await post('', {
        quoteToken: q.quoteToken.slice(0, -1) + (q.quoteToken.endsWith('A') ? 'B' : 'A'),
        idempotencyKey: randomUUID(),
      })
    ).json().error.code,
    'QUOTE_INVALID',
  );
  const claim = JSON.parse(Buffer.from(q.quoteToken.split('.')[0], 'base64url'));
  claim.iat -= 180;
  claim.exp -= 180;
  const encoded = Buffer.from(JSON.stringify(claim)).toString('base64url');
  const expired =
    encoded +
    '.' +
    createHmac('sha256', secret)
      .update('phostore:checkout:v1:' + encoded)
      .digest('base64url');
  assert.equal(
    (await post('', { quoteToken: expired, idempotencyKey: randomUUID() })).json().error.code,
    'QUOTE_EXPIRED',
  );
  // A V1-style concurrent price update holds the same product lock. No stale write commits.
  const client = await db.pool.connect();
  await client.query('BEGIN');
  await client.query(
    'UPDATE store_products SET sale_price_vnd=3000,version=version+1 WHERE id=$1',
    [product],
  );
  const waiting = post('', { quoteToken: different.quoteToken, idempotencyKey: randomUUID() });
  await new Promise((resolve) => setTimeout(resolve, 100));
  await client.query('COMMIT');
  client.release();
  assert.equal((await waiting).json().error.code, 'QUOTE_STALE');
  assert.equal(
    (await post('', payload)).json().data.totalVnd,
    5000,
    'replay retains immutable original price',
  );
  const beforeConstraint = await count('api_v2_checkout_intents');
  const three = await quote(3),
    constraintRequest = { quoteToken: three.quoteToken, idempotencyKey: randomUUID() };
  await db.pool.query(
    'ALTER TABLE api_v2_checkout_intents ADD CONSTRAINT v5_failure CHECK(quantity<>3)',
  );
  assert.equal((await post('', constraintRequest)).statusCode, 503);
  assert.equal(
    await count('api_v2_checkout_intents'),
    beforeConstraint,
    'constraint failure rolls back',
  );
  await db.pool.query('ALTER TABLE api_v2_checkout_intents DROP CONSTRAINT v5_failure');
  assert.equal(
    (await post('', constraintRequest)).statusCode,
    201,
    'constraint failure did not consume key',
  );
  assert.equal(
    (await request(app, 'GET', '/intents/' + intent.id)).json().data.product.title,
    'Approved public title',
  );
  await assert.rejects(
    db.pool.query(
      'UPDATE api_v2_checkout_intents SET total_vnd=6000,unit_price_vnd=3000 WHERE id=$1',
      [intent.id],
    ),
    /API_V2_INTENT_IMMUTABLE/,
  );
  await assert.rejects(
    db.pool.query('DELETE FROM api_v2_checkout_intents WHERE id=$1', [intent.id]),
    /API_V2_INTENT_IMMUTABLE/,
  );
  const fresh = await quote();
  await db.pool.query(`CREATE FUNCTION v5_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.action='API_V2_CHECKOUT_INTENT_CREATED' THEN RAISE EXCEPTION 'PRIVATE_AUDIT_FAILURE'; END IF; RETURN NEW;END $$`);
  await db.pool.query(
    'CREATE TRIGGER v5_fail_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION v5_fail_audit()',
  );
  const retry = { quoteToken: fresh.quoteToken, idempotencyKey: randomUUID() };
  const failure = await post('', retry);
  assert.equal(failure.statusCode, 503, failure.body);
  assert.doesNotMatch(failure.body, /PRIVATE_AUDIT_FAILURE/);
  assert.equal(await count('api_v2_checkout_intents'), 2);
  await db.pool.query('DROP TRIGGER v5_fail_audit ON audit_logs');
  assert.equal((await post('', retry)).statusCode, 201, 'failed transaction did not consume key');
  await db.pool.query(
    "UPDATE supplier_products SET synced_at=now()-interval '2 minutes' WHERE id=$1",
    [source],
  );
  assert.equal(
    (await post('', { quoteToken: fresh.quoteToken, idempotencyKey: randomUUID() })).json().error
      .code,
    'PRODUCT_UNAVAILABLE',
  );
  await db.pool.query('UPDATE supplier_products SET synced_at=now() WHERE id=$1', [source]);
  await db.pool.query("UPDATE suppliers SET status='DISABLED' WHERE id='sumistore'");
  assert.equal(
    (await post('/quote', { productId: product, quantity: 1 })).json().error.code,
    'PRODUCT_UNAVAILABLE',
  );
  await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='sumistore'");
  await db.pool.query(
    `INSERT INTO settings(key,value) VALUES('sales_maintenance','{"enabled":true}')`,
  );
  assert.equal(
    (await post('/quote', { productId: product, quantity: 1 })).json().error.code,
    'PRODUCT_UNAVAILABLE',
  );
  await db.pool.query("DELETE FROM settings WHERE key='sales_maintenance'");
  for (const supplier of ['canboso', 'vuavia']) {
    await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id=$1", [supplier]);
    if (supplier === 'vuavia')
      await db.pool.query(`UPDATE vuavia_purchase_control SET enabled=true,currency_verified=true,
      approved_by='LOCAL_TEST_ONLY',approved_at=now(),verification_reference='LOCAL_TEST_ONLY'`);
    else await db.pool.query('UPDATE canboso_purchase_control SET enabled=true');
    const offer = randomUUID(),
      nativeProduct = randomUUID();
    await db.pool.query(
      `INSERT INTO supplier_offers(id,supplier_id,external_product_id,title,product_type,
      price_currency,price_amount,stock_count,stock_status,last_synced_at,metadata,enabled)
      VALUES($1,$2,$3,'Private native title','account','VND',1000,5,'IN_STOCK',now(),'{"deliveryType":"AUTO"}',true)`,
      [offer, supplier, 'local-' + supplier],
    );
    await db.pool.query(
      `INSERT INTO store_products(id,supplier_offer_id,display_name,sale_price_vnd,sellable)
      VALUES($1,$2,'Public native title',2000,true)`,
      [nativeProduct, offer],
    );
    await db.pool.query(
      `INSERT INTO audit_logs(action,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED',$1,'{"fields":["title"]}')`,
      [nativeProduct],
    );
    const native = await post('/quote', { productId: nativeProduct, quantity: 2 });
    assert.equal(native.statusCode, 200, native.body);
    const nativePayload = {
      quoteToken: native.json().data.quoteToken,
      idempotencyKey: randomUUID(),
    };
    assert.equal((await post('', nativePayload)).statusCode, 201);
    await db.pool.query(`UPDATE ${supplier}_purchase_control SET enabled=false`);
    assert.equal(
      (await post('', { ...nativePayload, idempotencyKey: randomUUID() })).json().error.code,
      'PRODUCT_UNAVAILABLE',
      'gate is rechecked at creation',
    );
    assert.equal(
      (await post('/quote', { productId: nativeProduct, quantity: 1 })).json().error.code,
      'PRODUCT_UNAVAILABLE',
    );
  }
  const beforeOverflow = await quote(1);
  await db.pool.query(
    'UPDATE store_products SET sale_price_vnd=9007199254740991,version=version+1 WHERE id=$1',
    [product],
  );
  assert.equal(
    (await post('/quote', { productId: product, quantity: 2 })).json().error.code,
    'PRODUCT_UNAVAILABLE',
    'reject unsafe VND multiplication',
  );
  await db.pool.query(
    'UPDATE store_products SET sale_price_vnd=3000,version=version+1 WHERE id=$1',
    [product],
  );
  assert.equal(
    (
      await post('', {
        quoteToken: beforeOverflow.quoteToken,
        idempotencyKey: randomUUID(),
        totalVnd: 1,
      })
    ).statusCode,
    400,
    'client amount is not accepted',
  );
  await db.pool.query(`GRANT UPDATE(payment_state) ON orders TO ${writer}`);
  assert.equal(
    (await post('', { quoteToken: fresh.quoteToken, idempotencyKey: randomUUID() })).statusCode,
    503,
    'V1 order grants rejected',
  );
  await db.pool.query(`REVOKE UPDATE(payment_state) ON orders FROM ${writer}`);
  await db.pool.query(`GRANT UPDATE(total_vnd) ON api_v2_checkout_intents TO ${writer}`);
  assert.equal(
    (await post('', { quoteToken: fresh.quoteToken, idempotencyKey: randomUUID() })).statusCode,
    503,
    'overprivileged writer rejected',
  );
  await db.pool.query(`REVOKE UPDATE(total_vnd) ON api_v2_checkout_intents FROM ${writer}`);
  assert.deepEqual(await counts(), baseline, 'no V1 order/payment/queue/reservation side effect');
  assert.doesNotMatch(
    logs,
    new RegExp(
      secret +
        '|' +
        key +
        '|' +
        q.quoteToken.replaceAll('.', '\\.') +
        '|PRIVATE_AUDIT_FAILURE|Private supplier title|Bearer',
    ),
  );
  assert.doesNotMatch(
    JSON.stringify(intent),
    /supplier|request_hash|payload_hash|costPrice|fingerprint|customer_id|secret/,
  );
});
