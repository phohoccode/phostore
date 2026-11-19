import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogError, CatalogRepository, CatalogSync } from '@sumistore/catalog';
import { createApi, LOG_REDACT_PATHS, type AdminIdentity } from './server.js';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import type { FastifyRequest } from 'fastify';
import type { CatalogHealthDto, CatalogProductPage, CatalogWalletDto } from '@sumistore/contracts';
let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});
const identity: AdminIdentity = { subject: randomUUID(), role: 'admin' };
const repository = () =>
  new CatalogRepository(db.pool, { minMarginBps: 1000, maxAgeSeconds: 3600, lowBalanceVnd: 10000 });

test('catalog guards and error handlers stay isolated from Admin and sibling routes', async (t) => {
  const repo = repository();
  const claim = t.mock.method(repo, 'claimPublicCatalogRequest', async () => null);
  const release = t.mock.method(repo, 'releasePublicCatalogRequest', async () => {});
  t.mock.method(repo, 'publicList', async () => {
    throw new CatalogError('INVALID_QUERY', 400);
  });
  const app = createApi({
    logger: pino({ level: 'silent' }),
    catalog: { repository: repo },
    verifyAdmin: async (request) => {
      if (request.headers.authorization === 'Bearer failure') throw new Error('PRIVATE_ERROR');
      return request.headers.authorization ? identity : null;
    },
  });
  app.get('/sibling-failure', async () => {
    throw new Error('PRIVATE_ERROR');
  });
  try {
    const limited = await app.inject({ url: '/catalog/products' });
    assert.equal(limited.statusCode, 429);
    assert.equal(limited.json().error.code, 'CATALOG_RATE_LIMITED');
    assert.equal(limited.headers['retry-after'], '60');
    assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
    const admin = await app.inject({
      url: '/admin/catalog/suppliers',
      headers: { authorization: 'Bearer admin' },
    });
    assert.equal(admin.statusCode, 200);
    assert.equal((await app.inject({ url: '/admin/catalog/suppliers' })).statusCode, 401);
    for (const options of [
      { url: '/sibling-failure' },
      { url: '/admin/status', headers: { authorization: 'Bearer failure' } },
    ]) {
      const failure = await app.inject(options);
      assert.equal(failure.statusCode, 500);
      assert.equal(failure.json().error, 'internal_error');
      assert.doesNotMatch(failure.body, /PRIVATE_ERROR|CATALOG_INTERNAL_ERROR/);
    }
    assert.equal(claim.mock.callCount(), 1);
    assert.equal(release.mock.callCount(), 0);

    claim.mock.mockImplementation(async () => {
      throw new Error('PRIVATE_DB_ERROR');
    });
    const unavailable = await app.inject({ url: '/catalog/products' });
    assert.equal(unavailable.statusCode, 503);
    assert.equal(unavailable.json().error.code, 'CATALOG_RATE_LIMIT_UNAVAILABLE');
    assert.doesNotMatch(unavailable.body, /PRIVATE_DB_ERROR/);
    assert.equal((await app.inject({ url: '/health' })).statusCode, 200);

    claim.mock.mockImplementation(async () => randomUUID());
    const invalid = await app.inject({ url: '/catalog/products' });
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.json().error.code, 'INVALID_QUERY');
    assert.equal(invalid.headers['cache-control'], 'no-store');
    assert.equal(release.mock.callCount(), 1);
  } finally {
    await app.close();
  }
});

test(
  'public catalog reserves capacity before awaiting DB and releases it after failures',
  { timeout: 10000 },
  async (t) => {
    const repo = repository();
    let unblock!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      unblock = resolve;
    });
    const full = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let count = 0;
    const claim = t.mock.method(repo, 'claimPublicCatalogRequest', async () => {
      if (++count === 16) entered();
      await gate;
      return randomUUID();
    });
    const release = t.mock.method(repo, 'releasePublicCatalogRequest', async () => {
      throw new Error('release unavailable');
    });
    t.mock.method(repo, 'publicList', async () => {
      throw new CatalogError('INVALID_QUERY', 400);
    });
    const app = createApi({ logger: pino({ level: 'silent' }), catalog: { repository: repo } });
    await app.ready();
    const pending = Array.from({ length: 16 }, () =>
      Promise.resolve(app.inject({ url: '/catalog/products' })),
    );
    try {
      await full;
      const overflow = await app.inject({ url: '/catalog/products' });
      assert.equal(overflow.statusCode, 429);
      assert.equal(claim.mock.callCount(), 16);
      assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
      unblock();
      for (const response of await Promise.all(pending)) assert.equal(response.statusCode, 400);
      assert.equal(release.mock.callCount(), 16);
      // Failed DB acquisition must also return local capacity; failed releases must not leak it.
      claim.mock.mockImplementation(async () => {
        throw new Error('DB unavailable');
      });
      for (let i = 0; i < 20; i++)
        assert.equal((await app.inject({ url: '/catalog/products' })).statusCode, 503);
      claim.mock.mockImplementation(async () => randomUUID());
      assert.equal((await app.inject({ url: '/catalog/products' })).statusCode, 400);
      assert.equal(release.mock.callCount(), 17);
    } finally {
      unblock();
      await Promise.all(pending);
      await app.close();
    }
  },
);
test('admin catalog read and write endpoints deny anonymous/spoofed access; public paths reveal no private values', async () => {
  const app = createApi({ catalog: { repository: repository() } });
  try {
    for (const [method, url, payload] of [
      ['GET', '/admin/catalog/products', undefined],
      ['GET', '/admin/supplier/wallet', undefined],
      ['POST', '/admin/catalog/sync-runs', { kind: 'FULL' }],
      ['PATCH', `/admin/catalog/products/${randomUUID()}`, { version: 1, salePriceVnd: 100 }],
    ] as const) {
      const response = await app.inject({
        method,
        url,
        headers: { 'x-admin-role': 'owner', 'x-admin-user': identity.subject },
        ...(payload ? { payload } : {}),
      });
      assert.equal(response.statusCode, 401);
      assert.doesNotMatch(response.body, /supplierCostVnd|supplierBalanceVnd|apiKey/);
    }
    const response = await app.inject({ url: '/catalog/products' });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().data, {
      items: [],
      page: 1,
      limit: 24,
      total: 0,
      hasNext: false,
    });
    assert.doesNotMatch(response.body, /supplierCostVnd|supplierBalanceVnd/);
  } finally {
    await app.close();
  }
});
test('authenticated API validates inputs, returns envelopes, protects versions and records actor audit', async () => {
  const sync = new CatalogSync(
    db.pool,
    {
      async categories() {
        return [{ externalId: 'api-category', name: 'API category' }];
      },
      async products(q) {
        return {
          page: q.page ?? 1,
          limit: q.limit ?? 2,
          total: 1,
          products: [
            {
              externalId: 'api-product',
              title: 'source',
              description: null,
              categoryId: 'api-category',
              categoryName: 'API category',
              costVnd: 10000,
              stockCount: 3,
              stockStatus: 'IN_STOCK',
              active: true,
            },
          ],
        };
      },
      async product() {
        throw new Error('unused');
      },
      async balance() {
        return 1;
      },
    },
    { batchSize: 2, maxPages: 3, timeoutMs: 5000, lowBalanceVnd: 10000, maxMissingBps: 2000 },
  );
  const app = createApi({
    catalog: { repository: repository(), sync },
    verifyAdmin: async () => identity,
  });
  try {
    let response = await app.inject({
      method: 'POST',
      url: '/admin/catalog/sync-runs',
      payload: { kind: 'FULL' },
    });
    assert.equal(response.statusCode, 202);
    const runId = response.json().data.id;
    await sync.drain();
    response = await app.inject({ url: `/admin/catalog/sync-runs/${runId}` });
    assert.equal(response.json().data.status, 'SUCCEEDED');
    response = await app.inject({ url: '/admin/catalog/products?limit=10&page=1' });
    assert.equal(response.statusCode, 200);
    assert.ok(response.json().requestId);
    const productPage: CatalogProductPage = response.json().data;
    const product = productPage.items[0];
    assert.ok(product);
    assert.equal(productPage.page, 1);
    assert.equal(productPage.limit, 10);
    assert.equal(product.salePriceVnd, null);
    response = await app.inject({ url: '/admin/catalog/products?page=1&limit=25' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.page, 1);
    assert.equal(response.json().data.limit, 25);
    response = await app.inject({ url: '/admin/catalog/products/stats' });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().data, {
      total: 1,
      active: 0,
      disabled: 1,
      inStock: 1,
      outOfStock: 0,
      unpriced: 1,
      attention: 1,
    });
    response = await app.inject({ url: '/admin/catalog/products?status=IN_STOCK' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.total, 1);
    response = await app.inject({ url: '/admin/catalog/products?status=UNPRICED&sort=price_desc' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.total, 1);
    response = await app.inject({
      method: 'PATCH',
      url: `/admin/catalog/products/${product.id}`,
      payload: { version: 1, title: 'shop', salePriceVnd: 15000, isPublished: true },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.version, 2);
    assert.equal(response.json().data.isPublished, true);
    response = await app.inject({
      method: 'PATCH',
      url: `/admin/catalog/products/${product.id}`,
      payload: { version: 2, isPublished: false },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.version, 3);
    await db.pool.query(
      "UPDATE supplier_products SET synced_at=now()-interval '2 hours' WHERE id=(SELECT supplier_product_id FROM store_products WHERE id=$1)",
      [product.id],
    );
    response = await app.inject({
      method: 'PATCH',
      url: `/admin/catalog/products/${product.id}`,
      payload: { version: 3, isPublished: true },
    });
    assert.equal(response.statusCode, 422);
    assert.equal(response.json().error.code, 'PUBLISH_VALIDATION_FAILED');
    assert.deepEqual(response.json().error.reasonCodes, ['SUPPLIER_DATA_STALE']);
    response = await app.inject({
      method: 'PATCH',
      url: `/admin/catalog/products/${product.id}`,
      payload: { version: 1, salePriceVnd: 18000 },
    });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error.code, 'STALE_PRODUCT_VERSION');
    for (const url of ['/admin/catalog/products?limit=101', '/admin/catalog/products/not-a-uuid']) {
      response = await app.inject({ url });
      assert.equal(response.statusCode, 400);
    }
    response = await app.inject({
      method: 'POST',
      url: '/admin/catalog/sync-runs',
      payload: { kind: 'FULL', search: 'bad' },
    });
    assert.equal(response.statusCode, 400);
    response = await app.inject({
      method: 'PATCH',
      url: `/admin/catalog/products/${product.id}`,
      payload: { version: 2, supplierCostVnd: 1 },
    });
    assert.equal(response.statusCode, 400);
    response = await app.inject({ url: '/admin/supplier/wallet' });
    const wallet: CatalogWalletDto = response.json().data;
    assert.equal(wallet.supplierBalanceVnd, null);
    response = await app.inject({ url: '/admin/catalog/health' });
    const health: CatalogHealthDto = response.json().data;
    assert.equal(health.botHealth, 'UNKNOWN');
    assert.equal(
      (
        await db.pool.query(
          "SELECT actor_subject FROM audit_logs WHERE action='STORE_PRODUCT_UPDATED'",
        )
      ).rows[0].actor_subject,
      identity.subject,
    );
  } finally {
    await sync.close();
    await app.close();
  }
});
test('missing supplier consent keeps manual sync disabled even for authenticated admins', async () => {
  const app = createApi({
    catalog: { repository: repository() },
    verifyAdmin: async () => identity,
  });
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/admin/catalog/sync-runs',
      payload: { kind: 'BALANCE' },
    });
    assert.equal(response.statusCode, 503);
    assert.equal(response.json().error.code, 'SUPPLIER_CONFIG_OR_CONSENT_MISSING');
  } finally {
    await app.close();
  }
});
test('publish rejection logs the locked-row gates with a hash and never returns diagnostics or secrets', async () => {
  const supplier = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at) VALUES($1,'PRIVATE_SUPPLIER_TITLE',30000,13,'IN_STOCK',true,now()-interval '2 hours') RETURNING id",
      [randomUUID()],
    )
  ).rows[0].id;
  const shop = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'PRIVATE_SHOP_TITLE') RETURNING id",
      [supplier],
    )
  ).rows[0].id as string;
  let output = '';
  const logger = pino(
    { level: 'info', redact: LOG_REDACT_PATHS },
    new Writable({
      write(chunk, _encoding, callback) {
        output += String(chunk);
        callback();
      },
    }),
  );
  const app = createApi({
    logger,
    verifyAdmin: async () => identity,
    catalog: { repository: repository() },
  });
  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/admin/catalog/products/${shop}`,
      headers: {
        'x-request-id': 'publish-gates-request-id',
        authorization: 'Bearer PRIVATE_ACCESS_TOKEN',
      },
      payload: {
        version: 1,
        title: 'PRIVATE_EDIT',
        description: '',
        salePriceVnd: 38000,
        isPublished: true,
      },
    });
    assert.equal(response.statusCode, 422);
    assert.deepEqual(response.json(), {
      error: { code: 'PUBLISH_VALIDATION_FAILED', reasonCodes: ['SUPPLIER_DATA_STALE'] },
      requestId: 'publish-gates-request-id',
    });
    const entry = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .find((value) => value.event === 'catalog_publish_rejected');
    assert.ok(entry);
    assert.equal(entry.requestId, response.json().requestId);
    assert.match(entry.productRef, /^[a-f0-9]{16}$/);
    assert.equal(entry.persistedPublished, false);
    assert.equal(entry.requestedPublish, true);
    assert.equal(entry.version, 1);
    assert.equal(entry.supplierActive, true);
    assert.equal(entry.availableStock, 13);
    assert.equal(entry.stockStatus, 'IN_STOCK');
    assert.equal(entry.salePriceVnd, 38000);
    assert.equal(entry.supplierCostVnd, 30000);
    assert.equal(entry.marginBps, 2105);
    assert.equal(entry.minimumMarginBps, 1000);
    assert.ok(
      Date.parse(entry.evaluatedAt) - Date.parse(entry.lastSyncedAt) > entry.maxAgeSeconds * 1000,
    );
    assert.doesNotMatch(output, /PRIVATE|authorization|supplier_product_id/);
    assert.equal(output.includes(shop), false);
    assert.equal((await repository().detail(shop)).version, 1);
  } finally {
    await app.close();
  }
});
test('Supabase verifier requires a verified token AND active admin DB role, never user-supplied roles', async () => {
  const subject = randomUUID();
  const token = 'Bearer synthetic.session.token_for_tests';
  let calls = 0;
  await db.pool.query("INSERT INTO admin_users(auth_subject,role) VALUES($1,'ADMIN')", [subject]);
  const transport: typeof fetch = async (_input, init) => {
    calls++;
    assert.equal(init?.method, 'GET');
    return Response.json({ id: subject, user_metadata: { role: 'owner' } });
  };
  const verify = createSupabaseAdminVerifier({
    supabaseUrl: 'https://synthetic.supabase.co',
    serviceKey: 'synthetic-service',
    pool: db.pool,
    fetchImpl: transport,
  });
  const request = (authorization?: string) =>
    ({ headers: { ...(authorization ? { authorization } : {}) } }) as FastifyRequest;
  assert.equal(await verify(request()), null);
  assert.equal(calls, 0);
  assert.deepEqual(await verify(request(token)), { subject, role: 'admin' });
  await db.pool.query("UPDATE admin_users SET role='SUPPORT' WHERE auth_subject=$1", [subject]);
  assert.equal(await verify(request(token)), null);
  await db.pool.query("UPDATE admin_users SET role='OWNER',active=false WHERE auth_subject=$1", [
    subject,
  ]);
  assert.equal(await verify(request(token)), null);
  const rejected = createSupabaseAdminVerifier({
    supabaseUrl: 'https://synthetic.supabase.co',
    serviceKey: 'synthetic',
    pool: db.pool,
    fetchImpl: async () => new Response('PRIVATE', { status: 401 }),
  });
  assert.equal(await rejected(request(token)), null);
  const noConfig = createSupabaseAdminVerifier({ pool: db.pool, fetchImpl: transport });
  assert.equal(await noConfig(request(token)), null);
  const foreign = createSupabaseAdminVerifier({
    supabaseUrl: 'https://evil.test',
    serviceKey: 'synthetic',
    pool: db.pool,
    fetchImpl: transport,
  });
  assert.equal(await foreign(request(token)), null);
});

test('public catalog exposes only approved sellable products and a customer-safe DTO', async () => {
  const category = randomUUID();
  await db.pool.query(
    "INSERT INTO categories(id,supplier_category_id,name) VALUES($1,$2,'Games')",
    [category, `cat-${randomUUID()}`],
  );
  const visibleSupplier = randomUUID();
  const hiddenSupplier = randomUUID();
  await db.pool.query(
    "INSERT INTO supplier_products(id,supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at) VALUES($1,$2,$3,'Visible source',1000,5,'IN_STOCK',true,now()),($4,$5,$3,'Hidden source',1000,5,'IN_STOCK',true,now())",
    [visibleSupplier, `sp-${randomUUID()}`, category, hiddenSupplier, `sp-${randomUUID()}`],
  );
  const visible = randomUUID();
  const hidden = randomUUID();
  await db.pool.query(
    "INSERT INTO store_products(id,supplier_product_id,display_name,display_description,sale_price_vnd,sellable,overrides_updated_at) VALUES($1,$2,'Visible title','Public description',1500,true,now()),($3,$4,'Hidden title','Private description',1800,false,now())",
    [visible, visibleSupplier, hidden, hiddenSupplier],
  );
  await db.pool.query(
    "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED','store_product',$1,$2),('STORE_PRODUCT_UPDATED','store_product',$3,$2)",
    [visible, JSON.stringify({ fields: ['title'] }), hidden],
  );
  const app = createApi({ catalog: { repository: repository() } });
  try {
    let response = await app.inject({ url: '/catalog/products?sort=price_asc&limit=10' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['cache-control'], 'no-store');
    const body = response.json().data;
    assert.equal(body.total, 1);
    assert.equal(body.items[0].slug, `product-${visible}`);
    assert.equal(body.items[0].priceVnd, 1500);
    assert.equal(body.items[0].currency, 'VND');
    assert.equal(body.items[0].availability, 'AVAILABLE');
    response = await app.inject({ url: '/catalog/categories' });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().data[0], {
      id: category,
      slug: `category-${category}`,
      name: 'Games',
      productCount: 1,
    });
    response = await app.inject({ url: '/catalog/home' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.products.total, 1);
    response = await app.inject({ url: '/catalog/products?availability=OUT_OF_STOCK' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.total, 0);
    response = await app.inject({ url: `/catalog/products?category=category-${category}` });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.total, 1);
    assert.equal('supplierCostVnd' in body.items[0], false);
    assert.equal('supplier' in body.items[0], false);
    assert.equal('isPublished' in body.items[0], false);
    response = await app.inject({ url: `/catalog/products/product-${hidden}` });
    assert.equal(response.statusCode, 404);
    response = await app.inject({ url: '/catalog/products?limit=101' });
    assert.equal(response.statusCode, 400);
    response = await app.inject({ url: `/catalog/products/product-${visible}?includeHidden=true` });
    assert.equal(response.statusCode, 200);
    assert.doesNotMatch(response.body, /cost_price|supplierCost|raw_metadata|PRIVATE/);
  } finally {
    await app.close();
  }
});

test('public catalog never searches or returns unapproved supplier text and follows fresh preflight stock', async () => {
  const category = randomUUID();
  const supplier = randomUUID();
  const product = randomUUID();
  await db.pool.query('INSERT INTO categories(id,supplier_category_id,name) VALUES($1,$2,$3)', [
    category,
    `p03-${randomUUID()}`,
    'P03 audit',
  ]);
  await db.pool.query(
    `INSERT INTO supplier_products(id,supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at)
     VALUES($1,$2,$3,$4,$5,1000,5,'IN_STOCK',true,now())`,
    [
      supplier,
      `p03-${randomUUID()}`,
      category,
      'PRIVATE_SUPPLIER_NAME',
      'PRIVATE_SUPPLIER_DESCRIPTION',
    ],
  );
  await db.pool.query(
    `INSERT INTO store_products(id,supplier_product_id,display_name,display_description,sale_price_vnd,sellable,overrides_updated_at)
     VALUES($1,$2,'Public P03 title','PRIVATE_SUPPLIER_DESCRIPTION',2000,true,now())`,
    [product, supplier],
  );
  await db.pool.query(
    "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED','store_product',$1,$2)",
    [product, JSON.stringify({ fields: ['title'] })],
  );
  const app = createApi({ catalog: { repository: repository() } });
  try {
    let response = await app.inject({ url: `/catalog/products/product-${product}` });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.description, null);
    response = await app.inject({ url: '/catalog/products?q=PRIVATE_SUPPLIER_DESCRIPTION' });
    assert.equal(response.json().data.total, 0);
    response = await app.inject({ url: '/catalog/products?q=PRIVATE_SUPPLIER_NAME' });
    assert.equal(response.json().data.total, 0);
    response = await app.inject({ url: '/catalog/products?q=Public%20P03%20title' });
    assert.equal(response.json().data.items[0].id, product);
    assert.equal(response.json().data.items[0].description, null);
    await db.pool.query(
      "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('STORE_PRODUCT_UPDATED','store_product',$1,$2)",
      [product, JSON.stringify({ fields: ['description'] })],
    );
    response = await app.inject({ url: `/catalog/products/product-${product}` });
    assert.equal(response.json().data.description, 'PRIVATE_SUPPLIER_DESCRIPTION');
    response = await app.inject({ url: '/catalog/products?q=PRIVATE_SUPPLIER_DESCRIPTION' });
    assert.equal(response.json().data.items[0].id, product);
    await db.pool.query(
      "UPDATE supplier_products SET availability_checked_at=clock_timestamp(),availability_status='OUT_OF_STOCK',availability_stock_qty=0 WHERE id=$1",
      [supplier],
    );
    response = await app.inject({ url: `/catalog/products/product-${product}` });
    assert.equal(response.json().data.availability, 'OUT_OF_STOCK');
    response = await app.inject({
      url: `/catalog/products?category=category-${category}&availability=OUT_OF_STOCK`,
    });
    assert.equal(response.json().data.total, 1);
    assert.equal(response.json().data.items[0].availability, 'OUT_OF_STOCK');
    response = await app.inject({
      url: `/catalog/products?category=category-${category}&availability=AVAILABLE`,
    });
    assert.equal(response.json().data.total, 0);
    await db.pool.query('UPDATE categories SET active=false WHERE id=$1', [category]);
    response = await app.inject({ url: `/catalog/products/product-${product}` });
    assert.equal(response.statusCode, 404);
    assert.equal(response.headers['cache-control'], 'no-store');
    response = await app.inject({ url: `/catalog/products?category=category-${category}` });
    assert.equal(response.json().data.total, 0);
    // Intentionally uncategorized products remain visible in the complete catalog.
    await db.pool.query('UPDATE supplier_products SET category_id=NULL WHERE id=$1', [supplier]);
    response = await app.inject({ url: `/catalog/products/product-${product}` });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.category, null);
    response = await app.inject({ url: '/catalog/products?page=102&limit=100' });
    assert.equal(response.statusCode, 400);
    assert.equal(response.headers['cache-control'], 'no-store');
  } finally {
    await app.close();
  }
});
