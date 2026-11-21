import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { isolatedTestDatabase } from '@sumistore/database';
import { localDatabaseUrl } from '@sumistore/database/pool';
import { createApiV2 } from '../dist/bootstrap.js';
import { DatabaseService } from '../dist/common/database/database.service.js';
import { reconcileStock } from '../../../packages/catalog/dist/stock-reconciliation.js';

const token = 'Bearer synthetic-access-token-for-testing';
const headers = { authorization: token };
const env = { APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' };

test('Phase 2 validation, read-only methods and auth fail closed before DB access', async (t) => {
  const { app } = await createApiV2(env);
  t.after(() => app.close());
  for (const url of ['/api/v2/catalog/products', '/api/v2/catalog/categories'])
    assert.equal((await app.inject({ url })).statusCode, 503);
  for (const suffix of [
    'limit=101',
    'page=0',
    'limit=1&limit=2',
    'page=102&limit=100',
    'includeHidden=true',
    'category=invalid',
    'availability=IN_STOCK',
  ]) {
    assert.equal(
      (await app.inject({ url: '/api/v2/catalog/products?' + suffix })).statusCode,
      400,
      suffix,
    );
  }
  assert.equal((await app.inject({ url: '/api/v2/catalog/categories?unknown=1' })).statusCode, 400);
  assert.equal((await app.inject({ url: '/api/v2/catalog/products/not-a-uuid' })).statusCode, 404);
  assert.equal(
    (await app.inject({ url: `/api/v2/catalog/products/${randomUUID()}?secret=1` })).statusCode,
    400,
  );
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal(
      (
        await app.inject({
          method,
          url: '/api/v2/admin/suppliers/vuavia/wallet',
          payload: '{invalid',
          headers: { 'content-type': 'application/json' },
        })
      ).statusCode,
      405,
    );
  }
  for (const url of ['/api/v2/admin/suppliers', '/api/v2/admin/suppliers/vuavia/wallet']) {
    assert.equal((await app.inject({ url, headers: { 'x-admin-role': 'OWNER' } })).statusCode, 401);
    assert.equal((await app.inject({ url, headers })).statusCode, 503);
  }
  assert.equal((await app.inject({ url: '/api/v2/catalog/suppliers' })).statusCode, 404);
});

test('real DB catalog, stock parity, Admin membership and VND wallet snapshots', async (t) => {
  const db = await isolatedTestDatabase();
  const role = 'v2_reader_' + randomUUID().replaceAll('-', '');
  // All grants/policies are local test fixtures in an isolated schema, never a migration.
  await db.pool.query(
    `CREATE ROLE ${role} LOGIN PASSWORD 'fixture_local_only' NOSUPERUSER NOBYPASSRLS NOINHERIT`,
  );
  let app;
  t.after(async () => {
    await app?.close();
    await db.pool.query(`DROP OWNED BY ${role}`);
    await db.pool.query(`DROP ROLE ${role}`);
    await db.close();
  });
  await db.pool.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
  const tables = [
    'store_products',
    'supplier_products',
    'supplier_offers',
    'categories',
    'suppliers',
    'audit_logs',
    'admin_users',
    'supplier_read_state',
    'supplier_balance_snapshots',
    'catalog_sync_runs',
    'canboso_purchase_control',
    'vuavia_purchase_control',
  ];
  for (const table of tables) {
    await db.pool.query(`GRANT SELECT ON ${table} TO ${role}`);
    await db.pool.query(
      `CREATE POLICY v2_fixture_read ON ${table} FOR SELECT TO ${role} USING (true)`,
    );
  }
  await db.pool.query(`GRANT SELECT ON catalog_supplier_projection TO ${role}`);
  const category = randomUUID(),
    product = randomUUID(),
    supplierProduct = randomUUID();
  const subject = randomUUID();
  await db.pool.query(
    `INSERT INTO categories(id,supplier_category_id,name) VALUES($1,'v2-fixture','Public category')`,
    [category],
  );
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,category_id,name,description,
    cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at)
    VALUES($1,'v2-fixture',$2,'PRIVATE_SUPPLIER_TITLE','PRIVATE_SUPPLIER_DESCRIPTION',1000,5,'IN_STOCK',true,now())`,
    [supplierProduct, category],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,display_description,sale_price_vnd,sellable)
    VALUES($1,$2,'Approved V2 title','PRIVATE_UNAPPROVED_DESCRIPTION',2000,true)`,
    [product, supplierProduct],
  );
  await db.pool.query(
    `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    VALUES('STORE_PRODUCT_UPDATED','store_product',$1,'{"fields":["title"]}')`,
    [product],
  );
  await db.pool.query(`INSERT INTO admin_users(auth_subject,role) VALUES($1,'ADMIN')`, [subject]);
  await db.pool.query(
    `INSERT INTO suppliers(id,display_name,status) VALUES('fourth','Fourth supplier','ENABLED')`,
  );
  const url = new URL(localDatabaseUrl());
  url.username = role;
  url.password = 'fixture_local_only';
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
      ...env,
      DATABASE_URL: url.toString(),
      API_V2_LOG_LEVEL: 'info',
      API_V2_RATE_LIMIT_MAX: '600',
      API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
      API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
    },
    destination,
  ));
  const original = globalThis.fetch;
  let authMode = 'ok',
    calls = 0;
  globalThis.fetch = async (target, init) => {
    calls++;
    assert.equal(String(target), 'https://synthetic.supabase.co/auth/v1/user');
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.authorization, token);
    if (authMode === 'reject') return new Response('{}', { status: 401 });
    if (authMode === 'down') throw new Error('PRIVATE_AUTH_FAILURE');
    if (authMode === 'huge') return new Response('x'.repeat(65537));
    return Response.json({ id: subject, private: 'PRIVATE_AUTH_DATA' });
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  const get = (path) => app.inject({ url: '/api/v2' + path });
  const admin = (path) => app.inject({ url: '/api/v2/admin' + path, headers });
  let response = await get('/catalog/products');
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.total, 1);
  const item = response.json().data.items[0];
  assert.equal(item.priceVnd, 2000);
  assert.equal(item.currency, 'VND');
  assert.equal(item.description, null);
  assert.equal(item.availability, 'AVAILABLE');
  assert.equal(item.stockQuantity, 5);
  assert.doesNotMatch(response.body, /PRIVATE|supplierCost|cost_price|margin|purchaseRequirements/);
  assert.equal(calls, 0, 'public catalog never calls supplier or auth services');
  response = await get('/catalog/products?page=2');
  assert.equal(response.json().data.total, 1, 'total remains exact for an empty page');
  assert.equal(response.json().data.items.length, 0);
  assert.equal((await get('/catalog/products?q=PRIVATE')).json().data.total, 0);
  assert.equal(
    (await get('/catalog/products?q=%25')).json().data.total,
    0,
    'LIKE wildcard is literal',
  );
  assert.equal((await get('/catalog/products?q=Approved&sort=price_asc')).json().data.total, 1);
  response = await get('/catalog/categories');
  assert.deepEqual(response.json().data, [
    { id: category, slug: `category-${category}`, name: 'Public category', productCount: 1 },
  ]);
  assert.equal((await get(`/catalog/products?category=category-${category}`)).json().data.total, 1);
  assert.equal((await get(`/catalog/products/product-${product}`)).statusCode, 200);

  // Exercise the actual SQL and compare with the protected V1 pure stock policy.
  for (const observation of [
    { age: 0, status: 'IN_STOCK', qty: 5 },
    { age: 120, status: 'IN_STOCK', qty: 5 },
    { age: -120, status: 'IN_STOCK', qty: 5 },
    { age: 120, status: 'OUT_OF_STOCK', qty: 0 },
    { age: 0, status: 'IN_STOCK', qty: null },
    { age: 0, status: 'UNKNOWN', qty: null },
    { age: 60, status: 'IN_STOCK', qty: 5, checkAge: 0, checkStatus: 'OUT_OF_STOCK', checkQty: 0 },
    { age: 120, status: 'IN_STOCK', qty: 5, checkAge: 60, checkStatus: 'AVAILABLE', checkQty: 4 },
    { age: 60, status: 'IN_STOCK', qty: 5, checkAge: -60, checkStatus: 'AVAILABLE', checkQty: 4 },
    { age: 60, status: 'IN_STOCK', qty: 5, checkAge: 0, checkStatus: 'AVAILABLE', checkQty: 4 },
    { age: 60, status: 'IN_STOCK', qty: 5, checkAge: 0, checkStatus: 'UNKNOWN', checkQty: null },
  ]) {
    // PostgreSQL and the Windows host can have slightly different wall clocks.
    const now = new Date(
        (await db.pool.query('SELECT clock_timestamp() AS clock')).rows[0].clock,
      ).getTime(),
      syncedAt = new Date(now - observation.age * 1000);
    const checkedAt =
      observation.checkAge === undefined ? null : new Date(now - observation.checkAge * 1000);
    await db.pool.query(
      `UPDATE supplier_products SET synced_at=$2,stock_status=$3,stock_qty=$4,
      availability_checked_at=$5,availability_status=$6,availability_stock_qty=$7 WHERE id=$1`,
      [
        supplierProduct,
        syncedAt,
        observation.status,
        observation.qty,
        checkedAt,
        observation.checkStatus ?? null,
        observation.checkQty ?? null,
      ],
    );
    const expected = reconcileStock({
      evaluatedAt: (await db.pool.query('SELECT clock_timestamp() AS clock')).rows[0].clock,
      syncedAt,
      stockStatus: observation.status,
      stockQty: observation.qty,
      availabilityCheckedAt: checkedAt,
      availabilityStatus: observation.checkStatus,
      availabilityStockQty: observation.checkQty,
      maxAgeSeconds: 60,
    });
    const actual = (await get(`/catalog/products/${product}`)).json().data;
    assert.equal(actual.availability, expected.availability, JSON.stringify(observation));
    assert.equal(actual.stockFreshness, expected.stockFreshness, JSON.stringify(observation));
    assert.equal(actual.stockQuantity, expected.stockQuantity, JSON.stringify(observation));
    assert.equal(
      (await get(`/catalog/products?availability=${expected.availability}`)).json().data.total,
      1,
    );
  }
  await db.pool.query('UPDATE store_products SET sellable=false WHERE id=$1', [product]);
  assert.equal((await get('/catalog/products')).json().data.total, 0);
  assert.equal((await get(`/catalog/products/${product}`)).statusCode, 404);
  assert.deepEqual((await get('/catalog/categories')).json().data, []);
  await db.pool.query('UPDATE store_products SET sellable=true WHERE id=$1', [product]);
  await db.pool.query("UPDATE suppliers SET status='DISABLED' WHERE id='sumistore'");
  assert.equal((await get('/catalog/products')).json().data.total, 0);
  await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='sumistore'");
  await db.pool.query('UPDATE categories SET active=false WHERE id=$1', [category]);
  assert.equal((await get(`/catalog/products/${product}`)).statusCode, 404);
  await db.pool.query('UPDATE categories SET active=true WHERE id=$1', [category]);
  await db.pool.query('DELETE FROM audit_logs WHERE aggregate_id=$1', [product]);
  assert.deepEqual((await get('/catalog/categories')).json().data, []);
  assert.equal((await get('/catalog/products')).json().data.total, 0);

  // Native offers retain the exact same database gates as the legacy source.
  for (const id of ['canboso', 'vuavia']) {
    await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id=$1", [id]);
    if (id === 'canboso') await db.pool.query('UPDATE canboso_purchase_control SET enabled=true');
    else
      await db.pool.query(`UPDATE vuavia_purchase_control SET enabled=true,currency_verified=true,
      approved_by='fixture-owner',approved_at=now(),verification_reference='local test fixture'`);
    const offer = (
      await db.pool.query(
        `INSERT INTO supplier_offers(supplier_id,external_product_id,title,
      product_type,price_amount,price_currency,stock_count,stock_status,last_synced_at,metadata,enabled)
      VALUES($1,'v2-native','PRIVATE_SOURCE','opaque',1000,'VND',4,'IN_STOCK',now(),'{"deliveryType":"AUTO"}',true)
      RETURNING id`,
        [id],
      )
    ).rows[0].id;
    const nativeProduct = (
      await db.pool.query(
        `INSERT INTO store_products(supplier_offer_id,display_name,sale_price_vnd,sellable)
      VALUES($1,'Approved native title',2000,true) RETURNING id`,
        [offer],
      )
    ).rows[0].id;
    await db.pool.query(
      `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
      VALUES('STORE_PRODUCT_UPDATED','store_product',$1,'{"fields":["title"]}')`,
      [nativeProduct],
    );
    assert.equal((await get(`/catalog/products/${nativeProduct}`)).statusCode, 200);
    await db.pool.query(
      `UPDATE ${id === 'canboso' ? 'canboso_purchase_control' : 'vuavia_purchase_control'} SET enabled=false`,
    );
    assert.equal(
      (await get(`/catalog/products/${nativeProduct}`)).statusCode,
      404,
      id + ' sales gate',
    );
  }

  response = await admin('/suppliers');
  assert.equal(response.statusCode, 200, response.body);
  assert(response.json().data.items.some((row) => row.id === 'fourth' && !row.walletReadSupported));
  assert.equal((await admin('/suppliers/fourth/wallet')).statusCode, 409);
  assert.equal((await admin('/suppliers/unknown/wallet')).statusCode, 404);
  assert.equal((await admin('/suppliers?limit=101')).statusCode, 400);
  assert.equal((await admin('/suppliers/vuavia/wallet?raw=1')).statusCode, 400);
  assert.equal((await admin('/suppliers/sumistore/wallet')).json().data.balanceVnd, null);
  const run = (
    await db.pool.query(
      `INSERT INTO catalog_sync_runs(kind,status,actor_subject,completed_at) VALUES('BALANCE','SUCCEEDED',$1,now()) RETURNING id`,
      [subject],
    )
  ).rows[0].id;
  response = await admin('/suppliers/sumistore/wallet');
  assert.equal(response.json().data.balanceVnd, null);
  assert(
    response.json().data.lastAttemptAt,
    'attempt metadata survives a missing balance snapshot',
  );
  await db.pool.query(
    `INSERT INTO supplier_balance_snapshots(amount_vnd,threshold_vnd,sync_run_id) VALUES(250000,100000,$1)`,
    [run],
  );
  for (const id of ['canboso', 'vuavia']) {
    await db.pool.query(
      `INSERT INTO supplier_read_state(supplier_id,endpoint,data,fetched_at,last_attempt_at)
      VALUES($1,'balance',$2,now(),now())`,
      [id, { money: { currency: 'VND', amount: '250000' }, secret: 'PRIVATE_WALLET' }],
    );
  }
  for (const id of ['sumistore', 'canboso', 'vuavia']) {
    response = await admin(`/suppliers/${id}/wallet`);
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().data.balanceVnd, 250000);
    assert.equal(response.json().data.currency, 'VND');
    assert.equal(response.json().data.freshness, 'FRESH');
    assert.equal(response.json().data.isLowBalance, false);
    assert.doesNotMatch(response.body, /PRIVATE|USD|USDT|secret|money|token/);
    assert.equal(response.headers['cache-control'], 'no-store');
  }
  response = await app.inject({ url: '/api/v2/admin/session', headers });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.subject, subject);
  assert.equal(response.json().data.role, 'ADMIN');
  assert.equal(response.json().data.capabilities.auditRead, true);
  response = await admin('/audit?limit=5');
  assert.equal(response.statusCode, 200, response.body);
  assert(Array.isArray(response.json().data.items));
  assert.equal(response.json().data.limit, 5);
  response = await admin('/suppliers/canboso/health');
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.supplierId, 'canboso');
  assert.equal(response.json().data.operations.sync, false);
  assert.equal(response.json().data.operations.reason, 'V1_OWNER_ACTIVE');
  response = await admin('/catalog/products/operational?search=Approved');
  assert.equal(response.statusCode, 200, response.body);
  assert(response.json().data.items.length >= 1);
  assert.equal(typeof response.json().data.items[0].supplierCostVnd, 'number');
  assert.equal(typeof response.json().data.items[0].websiteImageUrl, 'object');
  response = await admin('/catalog/products/stats?search=Approved');
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(typeof response.json().data.total, 'number');
  response = await admin('/catalog/categories');
  assert.equal(response.statusCode, 200, response.body);
  assert(Array.isArray(response.json().data));
  response = await admin('/catalog/health');
  assert.equal(response.statusCode, 200, response.body);
  assert('supplierHealth' in response.json().data);
  response = await admin('/catalog/sync-runs');
  assert.equal(response.statusCode, 200, response.body);
  assert(Array.isArray(response.json().data));
  await db.pool.query(
    `UPDATE supplier_read_state SET data='{"money":{"currency":"USD","amount":"10"}}' WHERE supplier_id='vuavia'`,
  );
  response = await admin('/suppliers/vuavia/wallet');
  assert.equal(response.json().data.balanceVnd, null);
  assert.equal(response.json().data.freshness, 'UNKNOWN');
  await db.pool.query(
    `UPDATE supplier_read_state SET data='{"money":{"currency":"VND","amount":"1.5"}}' WHERE supplier_id='vuavia'`,
  );
  assert.equal((await admin('/suppliers/vuavia/wallet')).json().data.balanceVnd, null);
  await db.pool.query(
    `UPDATE supplier_read_state SET fetched_at=now()-interval '2 minutes',error_code='PRIVATE_PROVIDER_ERROR' WHERE supplier_id='canboso'`,
  );
  response = await admin('/suppliers/canboso/wallet');
  assert.equal(response.json().data.freshness, 'STALE');
  assert.doesNotMatch(response.body, /PRIVATE_PROVIDER/);
  await db.pool.query(`UPDATE admin_users SET active=false WHERE auth_subject=$1`, [subject]);
  assert.equal(
    (await admin('/suppliers/vuavia/wallet')).statusCode,
    403,
    'revocation takes effect without auth cache',
  );
  await db.pool.query(`UPDATE admin_users SET active=true,role='SUPPORT' WHERE auth_subject=$1`, [
    subject,
  ]);
  assert.equal((await admin('/suppliers')).statusCode, 403);
  for (const [mode, status] of [
    ['reject', 401],
    ['down', 503],
    ['huge', 503],
  ]) {
    authMode = mode;
    assert.equal((await admin('/suppliers')).statusCode, status);
  }
  authMode = 'ok';
  const restricted = await createApiV2({
    ...env,
    DATABASE_URL: url.toString(),
    API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
    API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
    API_V2_ADMIN_SUBJECT_ALLOWLIST: randomUUID(),
  });
  try {
    assert.equal(
      (await restricted.app.inject({ url: '/api/v2/admin/suppliers', headers })).statusCode,
      403,
    );
  } finally {
    await restricted.app.close();
  }
  await assert.rejects(
    app.get(DatabaseService).read((reader) => reader.query('DELETE FROM store_products')),
  );
  const database = app.get(DatabaseService);
  const reads = Array.from({ length: 6 }, () =>
    database.read((reader) => reader.query('SELECT pg_sleep(0.05)')),
  );
  await assert.rejects(database.read((reader) => reader.query('SELECT 1')));
  await Promise.all(reads);
  await db.pool.query(`GRANT UPDATE(display_name) ON store_products TO ${role}`);
  assert.equal(
    (await get('/catalog/products')).statusCode,
    503,
    'even a column-level write grant rejects the business DB role',
  );
  await db.pool.query(`REVOKE UPDATE(display_name) ON store_products FROM ${role}`);
  assert.equal((await get('/catalog/products')).statusCode, 200);
  await app.close();
  assert.doesNotMatch(
    logs,
    /PRIVATE_|synthetic-access|synthetic-publishable|fixture_local_only|Bearer|postgres(?:ql)?:/,
  );
});

test('business reads reject a writable/superuser DB role while health remains available', async (t) => {
  const { app } = await createApiV2({ ...env, DATABASE_URL: localDatabaseUrl() });
  t.after(() => app.close());
  assert.equal((await app.inject({ url: '/api/v2/ready' })).statusCode, 200);
  assert.equal((await app.inject({ url: '/api/v2/catalog/products' })).statusCode, 503);
  assert.equal((await app.inject({ url: '/api/v2/health' })).statusCode, 200);
});
