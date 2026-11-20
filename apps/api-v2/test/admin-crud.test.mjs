import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { isolatedTestDatabase } from '@sumistore/database';
import { localDatabaseUrl } from '@sumistore/database/pool';
import { createApiV2 } from '../dist/bootstrap.js';
import { DatabaseService } from '../dist/common/database/database.service.js';
import { AdminWriteDatabaseService } from '../dist/common/database/admin-write-database.service.js';
import { CatalogRepository } from '../../../packages/catalog/dist/repository.js';
import { DiscountService } from '../../../packages/payments/dist/discount-admin.js';
import { discountInputSchema } from '../../../packages/payments/dist/discounts.js';
import { promotionInput } from '../dist/modules/admin-promotions/admin-promotions.model.js';

const env = { APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent', API_V2_RATE_LIMIT_MAX: '600' };
const headers = {
  authorization: 'Bearer synthetic-admin-crud-fixture-token',
  'content-type': 'application/json',
};
test('Phase 3 stays closed by default and preserves the read-only Phase 2 boundary', async (t) => {
  const { app } = await createApiV2(env);
  t.after(() => app.close());
  for (const [method, path] of [
    ['PATCH', '/admin/catalog/products/' + randomUUID()],
    ['PATCH', '/admin/settings'],
    ['POST', '/admin/discount-codes'],
    ['PUT', '/admin/discount-codes/' + randomUUID()],
    ['DELETE', '/admin/discount-codes/' + randomUUID()],
  ]) {
    assert.equal(
      (await app.inject({ method, url: '/api/v2' + path, headers, payload: '{invalid' }))
        .statusCode,
      405,
    );
  }
  for (const path of ['/admin/settings', '/admin/catalog/products', '/admin/discount-codes'])
    assert.equal((await app.inject({ url: '/api/v2' + path })).statusCode, 401);
  const writer = app.get(AdminWriteDatabaseService);
  assert.equal(writer.pool, undefined, 'no writer pool without explicit opt-in');
});

test('Admin CRUD real PostgreSQL: permissions, CAS across V1/V2, atomic audits and three domains', async (t) => {
  const db = await isolatedTestDatabase();
  const reader = 'v3_reader_' + randomUUID().replaceAll('-', ''),
    writer = 'v3_writer_' + randomUUID().replaceAll('-', '');
  let app;
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await app?.close();
    for (const role of [writer, reader]) {
      await db.pool.query(`DROP OWNED BY ${role}`);
      await db.pool.query(`DROP ROLE ${role}`);
    }
    await db.close();
  });
  for (const role of [reader, writer]) {
    await db.pool.query(
      `CREATE ROLE ${role} LOGIN PASSWORD 'local_fixture_only' NOSUPERUSER NOBYPASSRLS NOINHERIT`,
    );
    await db.pool.query(`GRANT USAGE ON SCHEMA ${db.schema} TO ${role}`);
    for (const table of [
      'admin_users',
      'store_products',
      'supplier_products',
      'supplier_offers',
      'audit_logs',
      'suppliers',
      'categories',
      'settings',
      'discount_codes',
      'discount_code_scopes',
      'discount_reservations',
    ]) {
      await db.pool.query(`GRANT SELECT ON ${table} TO ${role}`);
      await db.pool.query(
        `CREATE POLICY v3_read_${role} ON ${table} FOR SELECT TO ${role} USING(true)`,
      );
    }
    await db.pool.query(`GRANT SELECT ON catalog_supplier_projection TO ${role}`);
  }
  await db.pool.query(
    `GRANT UPDATE(display_name,display_description,sale_price_vnd,version,overrides_updated_at,updated_at) ON store_products TO ${writer}`,
  );
  await db.pool.query(
    `GRANT INSERT(admin_user_id,actor_subject,action,aggregate_type,aggregate_id,metadata) ON audit_logs TO ${writer}`,
  );
  await db.pool.query(
    `GRANT INSERT(key,value,updated_by,updated_at),UPDATE(value,updated_by,updated_at) ON settings TO ${writer}`,
  );
  await db.pool
    .query(`GRANT INSERT(id,code,discount_type,discount_value,max_discount_vnd,min_order_vnd,starts_at,expires_at,is_active,visibility,scope,total_usage_limit,per_customer_limit,created_by,updated_by),
    UPDATE(code,discount_type,discount_value,max_discount_vnd,min_order_vnd,starts_at,expires_at,is_active,visibility,scope,total_usage_limit,per_customer_limit,revision,updated_by,updated_at) ON discount_codes TO ${writer}`);
  await db.pool.query(
    `GRANT INSERT(code_id,product_id,category_id),DELETE ON discount_code_scopes TO ${writer}`,
  );
  for (const table of ['store_products', 'settings', 'discount_codes'])
    await db.pool.query(
      `CREATE POLICY v3_update ON ${table} FOR UPDATE TO ${writer} USING(true) WITH CHECK(true)`,
    );
  for (const table of ['settings', 'discount_codes', 'discount_code_scopes', 'audit_logs'])
    await db.pool.query(
      `CREATE POLICY v3_insert ON ${table} FOR INSERT TO ${writer} WITH CHECK(true)`,
    );
  await db.pool.query(
    `CREATE POLICY v3_delete ON discount_code_scopes FOR DELETE TO ${writer} USING(true)`,
  );
  const owner = randomUUID(),
    admin = randomUUID(),
    product = randomUUID(),
    source = randomUUID();
  await db.pool.query(
    `INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER'),($2,'ADMIN')`,
    [owner, admin],
  );
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at)
    VALUES($1,'v3-fixture','PRIVATE_SOURCE','PRIVATE_SOURCE_DESCRIPTION',1000,5,'IN_STOCK',true,now())`,
    [source],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,sale_price_vnd,sellable) VALUES($1,$2,'Draft title',2000,false)`,
    [product, source],
  );
  const url = (role) => {
    const connection = new URL(localDatabaseUrl());
    connection.username = role;
    connection.password = 'local_fixture_only';
    connection.searchParams.set('options', `-c search_path=${db.schema},public`);
    return connection.toString();
  };
  let logs = '',
    subject = owner;
  const destination = new Writable({
    write(chunk, _encoding, done) {
      logs += chunk;
      done();
    },
  });
  ({ app } = await createApiV2(
    {
      ...env,
      DATABASE_URL: url(reader),
      API_V2_ADMIN_WRITE_DATABASE_URL: url(writer),
      API_V2_ADMIN_WRITES_ENABLED: 'true',
      API_V2_LOG_LEVEL: 'info',
      API_V2_SUPABASE_URL: 'https://synthetic.supabase.co',
      API_V2_SUPABASE_ANON_KEY: 'synthetic-publishable-key',
    },
    destination,
  ));
  globalThis.fetch = async (target, init) => {
    assert.equal(String(target), 'https://synthetic.supabase.co/auth/v1/user');
    assert.equal(init.method, 'GET');
    return Response.json({ id: subject });
  };
  const request = (method, path, payload, extra = {}) =>
    app.inject({
      method,
      url: '/api/v2/admin' + path,
      headers: { ...headers, ...extra },
      ...(payload === undefined ? {} : { payload }),
    });
  const get = (path) => request('GET', path);
  const patch = (path, payload, extra) => request('PATCH', path, payload, extra);
  const catalogPath = '/catalog/products/' + product;
  const countAudit = async () =>
    Number(
      (
        await db.pool.query(
          "SELECT count(*)::int n FROM audit_logs WHERE metadata->>'source'='api-v2'",
        )
      ).rows[0].n,
    );
  assert.equal((await get('/catalog/products')).json().data.total, 1);
  assert.equal((await get('/catalog/products?page=2')).json().data.total, 1);
  assert.equal((await get('/catalog/products?includeCost=true')).statusCode, 400);
  for (const extra of [
    { origin: 'https://evil.test' },
    { cookie: 'admin_session=PRIVATE' },
    { 'sec-fetch-site': 'same-origin' },
  ])
    assert.equal(
      (await patch(catalogPath, { version: 1, title: 'Rejected' }, extra)).statusCode,
      403,
    );
  assert.equal(
    (await patch(catalogPath + '?q=secret', { version: 1, title: 'Rejected' })).statusCode,
    400,
  );
  assert.equal(
    (await patch(catalogPath, { version: 1, title: 'Rejected' }, { 'content-type': 'text/plain' }))
      .statusCode,
    415,
  );
  for (const value of [
    { version: 1, supplierCostVnd: 0 },
    { version: 1, isPublished: true },
    { version: 1, salePriceVnd: 1.5 },
    { version: 1, title: '' },
  ])
    assert.equal((await patch(catalogPath, value)).statusCode, 400);
  subject = admin;
  assert.equal((await get(catalogPath)).statusCode, 200);
  assert.equal((await patch(catalogPath, { version: 1, title: 'Rejected' })).statusCode, 403);
  subject = owner;
  let response = await patch(catalogPath, {
    version: 1,
    title: 'Approved draft title',
    description: 'Approved description',
    salePriceVnd: 2500,
  });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.version, 2);
  assert.equal(await countAudit(), 1);
  assert.equal(response.json().data.salePriceVnd, 2500);
  assert.doesNotMatch(response.body, /PRIVATE|supplierCost|cost_price|reviewed_cost/);
  assert.equal(
    (await patch(catalogPath, { version: 1, title: 'Stale' })).json().error.code,
    'STALE_PRODUCT_VERSION',
  );
  const v1Catalog = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 60,
    lowBalanceVnd: 100000,
  });
  await v1Catalog.update(product, { version: 2, title: 'V1 wins' }, owner);
  assert.equal((await patch(catalogPath, { version: 2, title: 'Lost update' })).statusCode, 409);
  const race = await Promise.all([
    patch(catalogPath, { version: 3, title: 'V2 winner' }),
    v1Catalog.update(product, { version: 3, title: 'V1 winner' }, owner).then(
      () => 200,
      (e) => e.httpStatus,
    ),
  ]);
  assert.equal(
    race.filter((result) => (typeof result === 'number' ? result : result.statusCode) === 200)
      .length,
    1,
  );
  let version = (await get(catalogPath)).json().data.version;
  await db.pool.query('UPDATE store_products SET sellable=true WHERE id=$1', [product]);
  assert.equal(
    (await patch(catalogPath, { version, title: 'Published edit' })).json().error.code,
    'PUBLISHED_PRODUCT_READ_ONLY',
  );
  await db.pool.query('UPDATE store_products SET sellable=false WHERE id=$1', [product]);

  let settings = (await get('/settings')).json().data;
  response = await patch('/settings', {
    revision: settings.revision,
    values: {
      salesMaintenance: true,
      catalogSyncIntervalSeconds: 600,
      paymentEnabled: false,
      purchaseEnabled: false,
      botPollingEnabled: false,
    },
  });
  assert.equal(response.statusCode, 200, response.body);
  assert.notEqual(response.json().data.revision, settings.revision);
  assert.equal(
    (await patch('/settings', { revision: settings.revision, values: { salesMaintenance: false } }))
      .statusCode,
    409,
  );
  settings = response.json().data;
  await db.pool.query(
    `UPDATE settings SET value='{"enabled":false}',updated_at=clock_timestamp() WHERE key='sales_maintenance'`,
  );
  assert.equal(
    (await patch('/settings', { revision: settings.revision, values: { salesMaintenance: true } }))
      .statusCode,
    409,
    'V1 settings changes invalidate V2 token',
  );
  assert.equal(
    (await patch('/settings', { revision: settings.revision, values: { botToken: 'PRIVATE' } }))
      .statusCode,
    400,
  );
  await db.pool.query(
    `INSERT INTO settings(key,value) VALUES('api_secret','"PRIVATE_UNRELATED_SETTING"')`,
  );
  assert.doesNotMatch((await get('/settings')).body, /PRIVATE_UNRELATED/);

  const promotionId = randomUUID();
  const rules = {
    code: 'phase3_test',
    discountType: 'FIXED_VND',
    discountValue: 500,
    startsAt: new Date(Date.now() - 10000).toISOString(),
    scope: 'PRODUCTS',
    scopeIds: [product],
  };
  response = await request('POST', '/discount-codes', { id: promotionId, rules });
  assert.equal(response.statusCode, 201, response.body);
  assert.equal(response.json().data.code, 'PHASE3_TEST');
  assert.deepEqual(response.json().data.scopeIds, [product]);
  assert.equal(
    (await request('POST', '/discount-codes', { id: promotionId, rules })).statusCode,
    409,
    'retry cannot create a duplicate resource',
  );
  response = await request('PUT', '/discount-codes/' + promotionId, {
    revision: 1,
    rules: { ...rules, discountValue: 700 },
  });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.revision, 2);
  const v1Discounts = new DiscountService(db.pool);
  await v1Discounts.patch(promotionId, { revision: 2, isActive: true }, owner);
  assert.equal(
    (await patch('/discount-codes/' + promotionId, { revision: 2, visibility: 'PUBLIC' }))
      .statusCode,
    409,
  );
  response = await patch('/discount-codes/' + promotionId, { revision: 3, visibility: 'PUBLIC' });
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json().data.scopeIds, [product]);
  assert.equal((await get('/discount-codes?active=true')).json().data.total, 1);
  assert.equal((await get('/discount-codes?page=2')).json().data.total, 1);
  response = await request('DELETE', '/discount-codes/' + promotionId, { revision: 4 });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().data.isActive, false);
  assert.equal(
    (await db.pool.query('SELECT count(*)::int n FROM discount_codes WHERE id=$1', [promotionId]))
      .rows[0].n,
    1,
  );
  assert.equal(
    (
      await request('PUT', '/discount-codes/' + promotionId, {
        revision: 5,
        rules: { ...rules, scopeIds: [randomUUID()] },
      })
    ).statusCode,
    400,
    'foreign scopes roll back atomically',
  );
  assert.equal((await get('/discount-codes/' + promotionId)).json().data.revision, 5);

  // A real local reservation freezes rules, while archive/status edits remain legal.
  const customer = (await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id'))
    .rows[0].id;
  const order = (
    await db.pool.query(
      `INSERT INTO orders(public_code,customer_id,store_product_id,supplier_product_snapshot,
    quantity,sale_price_snapshot_vnd,sales_channel,total_snapshot_vnd,discount_snapshot)
    VALUES($1,$2,$3,'v3-fixture',1,2500,'WEBSITE',1800,$4::jsonb) RETURNING id`,
      [
        'V3-' + randomUUID(),
        customer,
        product,
        JSON.stringify({
          codeId: promotionId,
          code: 'PHASE3_TEST',
          type: 'FIXED_VND',
          value: 700,
          revision: 5,
          subtotalVnd: 2500,
          discountVnd: 700,
          totalVnd: 1800,
        }),
      ],
    )
  ).rows[0].id;
  await db.pool.query(
    'INSERT INTO discount_reservations(order_id,code_id,customer_id) VALUES($1,$2,$3)',
    [order, promotionId, customer],
  );
  response = await request('PUT', '/discount-codes/' + promotionId, {
    revision: 5,
    rules: { ...rules, discountValue: 800 },
  });
  assert.equal(response.statusCode, 409, response.body);
  assert.equal(response.json().error.code, 'DISCOUNT_RULES_LOCKED');

  // Audit failure must roll back catalog, settings, promotion and revision together.
  await db.pool.query(
    `CREATE FUNCTION v3_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.metadata->>'source'='api-v2' THEN RAISE EXCEPTION 'PRIVATE_AUDIT_FAILURE'; END IF; RETURN NEW; END $$`,
  );
  await db.pool.query(
    `CREATE TRIGGER v3_audit_failure BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION v3_reject_audit()`,
  );
  const before = await countAudit();
  version = (await get(catalogPath)).json().data.version;
  assert.equal((await patch(catalogPath, { version, title: 'Rollback title' })).statusCode, 503);
  assert.equal((await get(catalogPath)).json().data.version, version);
  settings = (await get('/settings')).json().data;
  assert.equal(
    (await patch('/settings', { revision: settings.revision, values: { salesMaintenance: true } }))
      .statusCode,
    503,
  );
  assert.equal((await get('/settings')).json().data.revision, settings.revision);
  assert.equal(
    (await patch('/discount-codes/' + promotionId, { revision: 5, isActive: true })).statusCode,
    503,
  );
  assert.equal((await get('/discount-codes/' + promotionId)).json().data.revision, 5);
  assert.equal(await countAudit(), before);
  await db.pool.query('DROP TRIGGER v3_audit_failure ON audit_logs');
  response = await request('DELETE', '/discount-codes/' + promotionId, { revision: 5 });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(
    (await db.pool.query('SELECT state FROM discount_reservations WHERE order_id=$1', [order]))
      .rows[0].state,
    'RESERVED',
  );
  const lockClient = await db.pool.connect();
  try {
    await lockClient.query('BEGIN');
    await lockClient.query('SELECT id FROM store_products WHERE id=$1 FOR UPDATE', [product]);
    response = await patch(catalogPath, { version, title: 'Timeout edit' });
    assert.equal(response.statusCode, 503, response.body);
  } finally {
    await lockClient.query('ROLLBACK');
    lockClient.release();
  }
  assert.equal((await get(catalogPath)).json().data.version, version);
  await db.pool.query(`UPDATE admin_users SET active=false WHERE auth_subject=$1`, [owner]);
  assert.equal((await patch(catalogPath, { version, title: 'Revoked' })).statusCode, 403);
  assert.equal((await get('/settings')).statusCode, 403);
  await db.pool.query(`UPDATE admin_users SET active=true WHERE auth_subject=$1`, [owner]);
  await db.pool.query(`GRANT UPDATE(sellable) ON store_products TO ${writer}`);
  assert.equal(
    (await patch(catalogPath, { version, title: 'Broad role' })).statusCode,
    503,
    'broad writer grants rejected',
  );
  await db.pool.query(`REVOKE UPDATE(sellable) ON store_products FROM ${writer}`);
  const readPool = app.get(DatabaseService).pool;
  assert.equal(
    (await readPool.query('SHOW default_transaction_read_only')).rows[0]
      .default_transaction_read_only,
    'on',
  );
  await assert.rejects(readPool.query('UPDATE store_products SET sellable=true'));
  await app.close();
  assert.doesNotMatch(
    logs,
    /PRIVATE_|synthetic-admin|synthetic-publishable|local_fixture_only|postgres(?:ql)?:|Bearer/,
  );
});

test('promotion rules preserve V1 validation semantics', () => {
  const base = {
    code: 'promo_test',
    discountType: 'FIXED_VND',
    discountValue: 500,
    startsAt: '2026-11-20T00:00:00Z',
  };
  for (const patch of [
    {},
    { discountValue: 0 },
    { discountValue: 1.5 },
    { discountValue: Number.MAX_SAFE_INTEGER + 1 },
    { discountType: 'PERCENT', discountValue: 101 },
    { maxDiscountVnd: 50 },
    { expiresAt: '2026-11-19T00:00:00Z' },
    { scope: 'PRODUCTS', scopeIds: [] },
    { code: 'éCODE' },
    { scopeIds: [randomUUID()] },
    { unknown: 'PRIVATE' },
  ]) {
    const input = { ...base, ...patch };
    assert.equal(
      promotionInput.safeParse(input).success,
      discountInputSchema.safeParse(input).success,
      JSON.stringify(patch),
    );
  }
});
