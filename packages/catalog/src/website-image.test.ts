import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { isolatedTestDatabase } from '@sumistore/database';
import {
  CatalogRepository,
  CatalogSync,
  CatalogError,
  ProductWebsiteImages,
  normalizeProductImage,
} from './index.js';
import { readFile } from 'node:fs/promises';
import type { Pool, PoolClient } from 'pg';
import type { ProductImageStorage } from './website-image-storage.js';

const png = () =>
  sharp({ create: { width: 4, height: 3, channels: 4, background: '#149eca' } })
    .png()
    .toBuffer();

test('public list/detail/home and Admin pages expose image URLs or null with bounded query counts', async (t) => {
  const db = await isolatedTestDatabase();
  t.after(() => db.close());
  const previous = process.env.SUPABASE_URL;
  process.env.SUPABASE_URL = 'https://catalog-image-test.supabase.co';
  t.after(() => {
    if (previous === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previous;
  });
  const ids: string[] = [];
  for (let n = 0; n < 2; n++) {
    const supplier = (
      await db.pool.query(
        `INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
      VALUES($1,'public image source',1000,5,'IN_STOCK',true) RETURNING id`,
        [randomUUID()],
      )
    ).rows[0].id;
    const id = (
      await db.pool.query(
        `INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at)
      VALUES($1,$2,2000,true,now()) RETURNING id`,
        [supplier, `public image ${n}`],
      )
    ).rows[0].id as string;
    ids.push(id);
    await db.pool.query(
      `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
      VALUES('STORE_PRODUCT_UPDATED','store_product',$1,'test-admin','{"fields":["title"]}')`,
      [id],
    );
  }
  const path = `${ids[0]}/${randomUUID()}.webp`;
  await db.pool.query('UPDATE store_products SET website_image_path=$2 WHERE id=$1', [
    ids[0],
    path,
  ]);
  let queries = 0;
  const countedPool = {
    async query(sql: string, values?: unknown[]) {
      queries++;
      return db.pool.query(sql, values);
    },
    async connect() {
      const client = await db.pool.connect();
      return {
        async query(sql: string, values?: unknown[]) {
          queries++;
          return client.query(sql, values);
        },
        release() {
          client.release();
        },
      };
    },
  } as unknown as Pool;
  const repo = new CatalogRepository(countedPool, {
    minMarginBps: 100,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 100,
  });
  const expected = `https://catalog-image-test.supabase.co/storage/v1/object/public/product-images/${path}`;
  const list = await repo.publicList({});
  assert.equal(queries, 1, 'list and count share one statement regardless of product count');
  assert.equal(list.items.find((p) => p.id === ids[0])?.imageUrl, expected);
  assert.equal(list.items.find((p) => p.id === ids[1])?.imageUrl, null);
  queries = 0;
  for (const p of list.items) assert.equal((await repo.publicDetail(p.slug)).imageUrl, p.imageUrl);
  assert.equal(queries, 2);
  queries = 0;
  const home = await repo.publicHome();
  assert.equal(queries, 4, 'home uses a read-only repeatable snapshot, categories and list/count');
  assert.equal(home.products.items.find((p) => p.id === ids[0])?.imageUrl, expected);
  const admin = await repo.list({});
  assert.equal(admin.items.find((p) => p.id === ids[0])?.websiteImageUrl, expected);
  assert.equal(admin.items.find((p) => p.id === ids[1])?.websiteImageUrl, null);
  assert.equal((await repo.detail(ids[0]!)).websiteImageUrl, expected);
  assert.doesNotMatch(JSON.stringify(list), /website_image_path|supplier|cost|secret|token/);
});

test('product image normalization accepts real JPEG/PNG/WebP and rejects fake, animated, oversized and polyglot input', async () => {
  const source = await png();
  const jpeg = await sharp(source).jpeg().toBuffer();
  const webp = await sharp(source).webp().toBuffer();
  for (const bytes of [source, jpeg, webp]) {
    const output = await normalizeProductImage(bytes);
    assert.equal(output.toString('ascii', 0, 4), 'RIFF');
    assert.equal(output.toString('ascii', 8, 12), 'WEBP');
  }
  const oriented = await sharp({
    create: { width: 1600, height: 800, channels: 3, background: '#e0e7ff' },
  })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  const metadata = await sharp(await normalizeProductImage(oriented)).metadata();
  assert.equal(metadata.width, 600);
  assert.equal(metadata.height, 1200);
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.icc, undefined);
  assert.equal(metadata.orientation, undefined);
  for (const bytes of [
    Buffer.concat([jpeg, Buffer.from('<html>'), Buffer.from([0xff, 0xd9])]),
    Buffer.concat([webp, Buffer.from('<html>')]),
    Buffer.from('GIF89a'),
    Buffer.from('<html>fake.jpg</html>'),
    Buffer.from('ffd8ff0000ffd9', 'hex'),
    source.subarray(0, source.length - 15),
  ])
    await assert.rejects(normalizeProductImage(bytes));
  const animated = await sharp(Buffer.from([255, 0, 0, 0, 255, 0]), {
    raw: { width: 1, height: 2, channels: 3, pageHeight: 1 },
  })
    .webp({ loop: 0, delay: [100, 100] })
    .toBuffer();
  await assert.rejects(normalizeProductImage(animated));
  const huge = await sharp({
    create: { width: 5000, height: 5000, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  await assert.rejects(normalizeProductImage(huge), /PRODUCT_IMAGE_INVALID/);
  const wide = await sharp({ create: { width: 8193, height: 1, channels: 3, background: 'white' } })
    .png()
    .toBuffer();
  await assert.rejects(normalizeProductImage(wide), /PRODUCT_IMAGE_INVALID/);
  await assert.rejects(
    normalizeProductImage(Buffer.from('<svg><script>x</script></svg>')),
    /PRODUCT_IMAGE_INVALID_TYPE/,
  );
  await assert.rejects(normalizeProductImage(Buffer.concat([source, Buffer.from('<script>')])));
  await assert.rejects(
    normalizeProductImage(Buffer.alloc(5 * 1024 * 1024 + 1)),
    /PRODUCT_IMAGE_TOO_LARGE/,
  );
});

test('replace/remove are versioned, isolated by product, preserve old image on failure, and never lose supplier sync state', async (t) => {
  const db = await isolatedTestDatabase();
  t.after(() => db.close());
  const sourceId = randomUUID();
  const supplier = (
    await db.pool.query(
      `INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
     VALUES($1,'image supplier',1000,5,'IN_STOCK',true) RETURNING id`,
      [sourceId],
    )
  ).rows[0].id as string;
  const product = (
    await db.pool.query(
      `INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at)
     VALUES($1,'image product',2000,true,now()) RETURNING id,version`,
      [supplier],
    )
  ).rows[0] as { id: string; version: number };
  const other = (
    await db.pool.query(
      `INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
     VALUES($1,'other supplier',1000,5,'IN_STOCK',true) RETURNING id`,
      [randomUUID()],
    )
  ).rows[0].id as string;
  const otherProduct = (
    await db.pool.query(
      `INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,sellable,overrides_updated_at)
     VALUES($1,'other image product',2000,true,now()) RETURNING id`,
      [other],
    )
  ).rows[0].id as string;
  class FakeStorage implements ProductImageStorage {
    objects = new Map<string, Buffer>();
    failUpload = false;
    failRemove = false;
    async upload(path: string, bytes: Buffer) {
      if (this.failUpload) throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNAVAILABLE', 503);
      this.objects.set(path, bytes);
    }
    async remove(path: string) {
      if (this.failRemove) throw new Error('storage down');
      this.objects.delete(path);
    }
  }
  const storage = new FakeStorage();
  const images = new ProductWebsiteImages(db.pool, storage, {
    SUPABASE_URL: 'https://image-test.supabase.co',
  });
  const migration = await readFile(
    new URL('../../../supabase/migrations/0040_product_website_image.sql', import.meta.url),
    'utf8',
  );
  await db.pool.query(migration); // additive migration may be reapplied safely
  await assert.rejects(
    db.pool.query('UPDATE store_products SET website_image_path=$2 WHERE id=$1', [
      product.id,
      'https://untrusted.test/a.webp',
    ]),
  );
  const first = await images.replace(product.id, 1, await png(), 'admin-a');
  assert.match(
    first.websiteImageUrl!,
    new RegExp(`/storage/v1/object/public/product-images/${product.id}/`),
  );
  assert.equal(first.version, 2);
  assert.equal(storage.objects.size, 1);
  const oldPath = (
    await db.pool.query('SELECT website_image_path FROM store_products WHERE id=$1', [product.id])
  ).rows[0].website_image_path as string;
  assert.equal(
    (
      await db.pool.query('SELECT website_image_path FROM store_products WHERE id=$1', [
        otherProduct,
      ])
    ).rows[0].website_image_path,
    null,
  );
  const second = await images.replace(product.id, 2, await png(), 'admin-a');
  assert.notEqual(second.websiteImageUrl, first.websiteImageUrl);
  assert.equal(
    (
      await db.pool.query('SELECT website_image_path,version FROM store_products WHERE id=$1', [
        product.id,
      ])
    ).rows[0].version,
    3,
  );
  assert.equal(storage.objects.has(oldPath), false);
  const currentPath = (
    await db.pool.query('SELECT website_image_path FROM store_products WHERE id=$1', [product.id])
  ).rows[0].website_image_path as string;
  storage.failUpload = true;
  await assert.rejects(
    images.replace(product.id, 3, await png(), 'admin-a'),
    /PRODUCT_IMAGE_STORAGE_UNAVAILABLE/,
  );
  assert.equal(
    (
      await db.pool.query('SELECT website_image_path,version FROM store_products WHERE id=$1', [
        product.id,
      ])
    ).rows[0].website_image_path,
    currentPath,
  );
  assert.equal(storage.objects.has(currentPath), true);
  await assert.rejects(images.remove(product.id, 2, 'admin-a'), /STALE_PRODUCT_VERSION/);
  storage.failUpload = false;
  // A real DB trigger fails after upload; rollback must retain the old object and clean the new one.
  await db.pool
    .query(`CREATE FUNCTION reject_image_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.website_image_path IS DISTINCT FROM OLD.website_image_path THEN RAISE EXCEPTION 'test DB failure'; END IF;
    RETURN NEW; END $$;
    CREATE TRIGGER reject_image_change BEFORE UPDATE ON store_products FOR EACH ROW EXECUTE FUNCTION reject_image_change()`);
  await assert.rejects(
    images.replace(product.id, 3, await png(), 'admin-a'),
    /PRODUCT_IMAGE_UPDATE_FAILED/,
  );
  await assert.rejects(images.remove(product.id, 3, 'admin-a'), /PRODUCT_IMAGE_UPDATE_FAILED/);
  assert.equal(
    (
      await db.pool.query('SELECT website_image_path,version FROM store_products WHERE id=$1', [
        product.id,
      ])
    ).rows[0].website_image_path,
    currentPath,
  );
  assert.equal(storage.objects.size, 1);
  assert.equal(storage.objects.has(currentPath), true);
  await db.pool.query('DROP TRIGGER reject_image_change ON store_products');

  // Same expected version: only one of two real concurrent replacements can commit/upload.
  const input = await png();
  const racing = await Promise.allSettled([
    images.replace(product.id, 3, input, 'admin-a'),
    images.replace(product.id, 3, input, 'admin-b'),
  ]);
  assert.equal(racing.filter((r) => r.status === 'fulfilled').length, 1);
  const loser = racing.find((r) => r.status === 'rejected');
  assert.ok(loser?.status === 'rejected' && loser.reason.code === 'STALE_PRODUCT_VERSION');
  assert.equal(storage.objects.size, 1);
  const winnerPath = (
    await db.pool.query('SELECT website_image_path FROM store_products WHERE id=$1', [product.id])
  ).rows[0].website_image_path as string;
  assert.ok(storage.objects.has(winnerPath));

  // A supplier FULL resync must preserve both the stable shop ID and image key.
  const sync = new CatalogSync(
    db.pool,
    {
      async categories() {
        return [];
      },
      async products(q) {
        return {
          page: q.page ?? 1,
          limit: q.limit ?? 100,
          total: 1,
          products: [
            {
              externalId: sourceId,
              title: 'changed source',
              description: null,
              categoryId: null,
              categoryName: null,
              costVnd: 1100,
              stockCount: 4,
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
        return 0;
      },
    },
    { batchSize: 100, maxPages: 2, timeoutMs: 10000, lowBalanceVnd: 100, maxMissingBps: 10000 },
  );
  t.after(() => sync.close());
  await sync.start({ kind: 'FULL' }, 'test:resync');
  await sync.drain();
  assert.equal(
    (
      await db.pool.query(
        'SELECT id,website_image_path FROM store_products WHERE supplier_product_id=$1',
        [supplier],
      )
    ).rows[0].website_image_path,
    winnerPath,
  );

  // Cleanup failure must not roll back the committed reference or delete another live version.
  storage.failRemove = true;
  const afterCleanupFailure = await images.replace(product.id, 4, input, 'admin-a');
  assert.equal(afterCleanupFailure.version, 5);
  assert.equal(storage.objects.size, 2);
  storage.failRemove = false;
  const latestPath = (
    await db.pool.query('SELECT website_image_path FROM store_products WHERE id=$1', [product.id])
  ).rows[0].website_image_path as string;

  // Simulate a lost successful COMMIT response using the real PostgreSQL client.
  let lostCommit = true;
  const ambiguousPool = {
    query: db.pool.query.bind(db.pool),
    async connect() {
      const client = await db.pool.connect();
      const query = client.query.bind(client);
      return {
        async query(sql: string, values?: unknown[]) {
          const result = await query(sql, values);
          if (sql === 'COMMIT' && lostCommit) {
            lostCommit = false;
            throw new Error('lost commit response');
          }
          return result;
        },
        release: () => client.release(),
      } as unknown as PoolClient;
    },
  } as unknown as Pool;
  const ambiguousImages = new ProductWebsiteImages(ambiguousPool, storage, {
    SUPABASE_URL: 'https://image-test.supabase.co',
  });
  await assert.rejects(
    ambiguousImages.replace(product.id, 5, input, 'admin-a'),
    /PRODUCT_IMAGE_UPDATE_FAILED/,
  );
  const committed = (
    await db.pool.query('SELECT website_image_path,version FROM store_products WHERE id=$1', [
      product.id,
    ])
  ).rows[0];
  assert.equal(committed.version, 6);
  assert.notEqual(committed.website_image_path, latestPath);
  assert.equal(storage.objects.has(committed.website_image_path as string), true);
  await assert.rejects(images.replace(randomUUID(), 1, input, 'admin-a'), /PRODUCT_NOT_FOUND/);
  await images.remove(product.id, 6, 'admin-a');
  assert.equal(
    (
      await db.pool.query('SELECT website_image_path,version FROM store_products WHERE id=$1', [
        product.id,
      ])
    ).rows[0].website_image_path,
    null,
  );
  const repo = new CatalogRepository(db.pool, {
    minMarginBps: 100,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 100,
  });
  assert.equal((await repo.detail(otherProduct)).websiteImageUrl, null);
  await db.pool.query(
    "UPDATE supplier_products SET name='supplier changed',stock_qty=4 WHERE id=$1",
    [supplier],
  );
  assert.equal((await repo.detail(product.id)).websiteImageUrl, null);
});
