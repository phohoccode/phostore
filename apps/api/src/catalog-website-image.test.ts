import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  CatalogRepository,
  ProductWebsiteImages,
  type ProductImageStorage,
} from '@sumistore/catalog';
import { createApi, type AdminIdentity } from './server.js';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import pino from 'pino';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('website image API uploads/removes, checks versions, rejects unsupported types and anonymous callers', async () => {
  const supplier = (
    await db.pool.query(
      `INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
     VALUES($1,'api image source',1000,5,'IN_STOCK',true) RETURNING id`,
      [randomUUID()],
    )
  ).rows[0].id as string;
  const product = (
    await db.pool.query(
      `INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at)
     VALUES($1,'api image',2000,true,now()) RETURNING id`,
      [supplier],
    )
  ).rows[0].id as string;
  class Storage implements ProductImageStorage {
    objects = new Map<string, Buffer>();
    async upload(path: string, bytes: Buffer) {
      this.objects.set(path, bytes);
    }
    async remove(path: string) {
      this.objects.delete(path);
    }
  }
  const storage = new Storage();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVR4nGPojvn2H4QZYAwAYxYLceTQbAAAAAAASUVORK5CYII=',
    'base64',
  );
  const images = new ProductWebsiteImages(db.pool, storage, {
    SUPABASE_URL: 'https://api-image-test.supabase.co',
  });
  const identity: AdminIdentity = { subject: randomUUID(), role: 'admin' };
  const app = createApi({
    catalog: {
      repository: new CatalogRepository(db.pool, {
        minMarginBps: 100,
        maxAgeSeconds: 3600,
        lowBalanceVnd: 100,
      }),
      images,
    },
    verifyAdmin: async () => identity,
  });
  try {
    let response = await app.inject({
      method: 'PUT',
      url: `/admin/catalog/products/${product}/website-image`,
      payload: png,
      headers: { 'content-type': 'image/png', 'if-match': '"1"' },
    });
    assert.equal(response.statusCode, 200); // app-level auth is injected by verifyAdmin; BFF owns browser CSRF/origin.
    assert.equal(response.json().data.version, 2);
    assert.match(response.json().data.websiteImageUrl, /product-images/);
    response = await app.inject({
      method: 'PUT',
      url: `/admin/catalog/products/${product}/website-image`,
      payload: png,
      headers: { 'content-type': 'image/png', 'if-match': '"1"' },
    });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error.code, 'STALE_PRODUCT_VERSION');
    response = await app.inject({
      method: 'PUT',
      url: `/admin/catalog/products/${product}/website-image`,
      payload: Buffer.from('<svg/>'),
      headers: { 'content-type': 'image/svg+xml', 'if-match': '"2"' },
    });
    assert.equal(response.statusCode, 415);
    response = await app.inject({
      method: 'DELETE',
      url: `/admin/catalog/products/${product}/website-image`,
      headers: { 'if-match': '"2"' },
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.websiteImageUrl, null);
    const anonymous = createApi({
      catalog: {
        repository: new CatalogRepository(db.pool, {
          minMarginBps: 100,
          maxAgeSeconds: 3600,
          lowBalanceVnd: 100,
        }),
        images,
      },
    });
    try {
      response = await anonymous.inject({
        method: 'PUT',
        url: `/admin/catalog/products/${product}/website-image`,
        payload: png,
        headers: { 'content-type': 'image/png', 'if-match': '"3"' },
      });
      assert.equal(response.statusCode, 401);
    } finally {
      await anonymous.close();
    }
  } finally {
    await app.close();
  }
});

test('image authorization uses verified identity plus active OWNER/ADMIN membership, never caller role claims', async () => {
  const admin: string = randomUUID(),
    owner: string = randomUUID(),
    customer: string = randomUUID(),
    inactive: string = randomUUID();
  await db.pool.query(
    `INSERT INTO admin_users(auth_subject,role,active) VALUES($1,'ADMIN',true),($2,'OWNER',true),($3,'ADMIN',false)`,
    [admin, owner, inactive],
  );
  const members = new Map([
    [admin, admin],
    [owner, owner],
    [customer, customer],
    [inactive, inactive],
  ]);
  const verifyAdmin = createSupabaseAdminVerifier({
    supabaseUrl: 'https://image-auth-test.supabase.co',
    serviceKey: 'synthetic-secret',
    pool: db.pool,
    distinguishForbidden: true,
    fetchImpl: async (_input, init) => {
      const token = new Headers(init?.headers).get('authorization')?.slice(7) ?? '';
      return members.has(token)
        ? Response.json({ id: members.get(token) })
        : new Response('', { status: 401 });
    },
  });
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 100,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 100,
  });
  const app = createApi({
    catalog: { repository },
    verifyAdmin,
    logger: pino({ level: 'silent' }),
  });
  try {
    for (const [token, status] of [
      [customer, 403],
      [inactive, 403],
      ['forged-token-not-a-real-member', 401],
      [admin, 503],
      [owner, 503],
    ] as const) {
      const r = await app.inject({
        method: 'DELETE',
        url: `/admin/catalog/products/${randomUUID()}/website-image`,
        headers: { authorization: `Bearer ${token}`, 'if-match': '"1"', 'x-admin-role': 'OWNER' },
      });
      // Authorized requests reach the unconfigured image service; all others stop at auth.
      assert.equal(r.statusCode, status);
      if (status === 503) assert.equal(r.json().error.code, 'PRODUCT_IMAGE_STORAGE_UNCONFIGURED');
    }
  } finally {
    await app.close();
  }
});

test('image API keeps bounded binary parsing, validates IDs/body/version and rate limits mutations', async () => {
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 100,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 100,
  });
  const storage: ProductImageStorage = { async upload() {}, async remove() {} };
  const images = new ProductWebsiteImages(db.pool, storage, {
    SUPABASE_URL: 'https://api-image-test.supabase.co',
  });
  const app = createApi({
    catalog: { repository, images },
    verifyAdmin: async () => ({ subject: randomUUID(), role: 'admin' }),
    logger: pino({ level: 'silent' }),
  });
  const url = `/admin/catalog/products/${randomUUID()}/website-image`;
  const headers = { 'if-match': '"1"', 'content-type': 'image/png' };
  try {
    assert.equal(
      (await app.inject({ method: 'PUT', url, headers, payload: Buffer.from('fake png') }))
        .statusCode,
      404,
    );
    assert.equal(
      (
        await app.inject({
          method: 'PUT',
          url: url.replace(/products\/[^/]+/, 'products/not-a-uuid'),
          headers,
          payload: Buffer.from('x'),
        })
      ).statusCode,
      400,
    );
    for (const version of ['', '1', '"0"', '"2147483647"', '*', 'W/"1"']) {
      const r = await app.inject({ method: 'DELETE', url, headers: { 'if-match': version } });
      assert.equal(r.statusCode, 400);
      assert.equal(r.json().error.code, 'PRODUCT_IMAGE_VERSION_REQUIRED');
    }
    const aboveJsonLimit = await app.inject({
      method: 'PUT',
      url,
      headers,
      payload: Buffer.alloc(70_000),
    });
    assert.equal(aboveJsonLimit.statusCode, 404, 'binary bytes >64 KiB reach the image service');
    const tooLarge = await app.inject({
      method: 'PUT',
      url,
      headers,
      payload: Buffer.alloc(5 * 1024 * 1024 + 1),
    });
    assert.equal(tooLarge.statusCode, 413);
    assert.equal(tooLarge.json().error.code, 'PRODUCT_IMAGE_TOO_LARGE');
    const body = await app.inject({
      method: 'DELETE',
      url,
      headers: { ...headers, 'content-type': 'application/json' },
      payload: {},
    });
    assert.equal(body.statusCode, 400);
    assert.equal(body.json().error.code, 'PRODUCT_IMAGE_BODY_PROHIBITED');
  } finally {
    await app.close();
  }
  const limited = createApi({
    catalog: { repository, images },
    verifyAdmin: async () => ({ subject: 'same-admin', role: 'admin' }),
    logger: pino({ level: 'silent' }),
  });
  try {
    const deleteHeaders = { 'if-match': '"1"' };
    for (let n = 0; n < 12; n++)
      assert.equal(
        (await limited.inject({ method: 'DELETE', url, headers: deleteHeaders })).statusCode,
        404,
      );
    const r = await limited.inject({ method: 'DELETE', url, headers: deleteHeaders });
    assert.equal(r.statusCode, 429);
    assert.equal(r.json().error.code, 'PRODUCT_IMAGE_RATE_LIMITED');
  } finally {
    await limited.close();
  }
});
