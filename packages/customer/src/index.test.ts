import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository } from '@sumistore/catalog';
import { CustomerRepository, createPreview, updateHash } from './index.js';
import { CustomerAccessError, CustomerOrderAccess } from './order-access.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
const secret = 'local-test-only-callback-secret-32-characters';
let repo: CustomerRepository;
let admin: CatalogRepository;
before(async () => {
  db = await isolatedTestDatabase();
  repo = new CustomerRepository(db.pool, {
    callbackSecret: secret,
    maxAgeSeconds: 60,
    pageSize: 3,
  });
  admin = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 60,
    lowBalanceVnd: 1000,
  });
});

test('customer order links revoke and insert a page in batches', async () => {
  const codes = ['SSBATCH01', 'SSBATCH02', 'SSBATCH03'];
  const rows = codes.map((publicCode) => ({
    id: randomUUID(),
    public_code: publicCode,
    customer_id: randomUUID(),
    owner_telegram_snapshot: '101',
  }));
  const clientCalls: Array<{ text: string; values: unknown[] | undefined }> = [];
  const client = {
    query: async (text: string, values?: unknown[]) => {
      clientCalls.push({ text, values });
      if (text.includes('SELECT o.id,o.public_code,o.customer_id')) return { rows };
      return { rows: [] };
    },
    release: () => {},
  };
  const pool = {
    query: async () => ({ rows: [{ hits: 1 }] }),
    connect: async () => client,
  } as never;
  const access = new CustomerOrderAccess(pool, 'https://shop.example.com');
  const links = await access.issueLinks('101', codes);
  assert.deepEqual(Object.keys(links), codes);
  assert.equal(clientCalls.filter((call) => call.text.startsWith('UPDATE customer_order_links')).length, 1);
  assert.equal(clientCalls.filter((call) => call.text.startsWith('INSERT INTO customer_order_links')).length, 1);
  assert.equal(clientCalls.length, 7);
  const revoke = clientCalls.find((call) => call.text.startsWith('UPDATE customer_order_links'))!;
  assert.equal((revoke.values?.[0] as string[]).length, codes.length);
  const insert = clientCalls.find((call) => call.text.startsWith('INSERT INTO customer_order_links'))!;
  assert.equal((insert.values?.[0] as string[]).length, codes.length);
  assert.equal((insert.values?.[1] as string[]).length, codes.length);
});
beforeEach(async () => {
  await db.pool.query('TRUNCATE customers, categories, audit_logs CASCADE');
});
after(async () => {
  await db?.close();
});
async function product(approved = true, order = 0) {
  const category = (
    await db.pool.query(
      "INSERT INTO categories(supplier_category_id,name) VALUES('local-test','Danh mục') ON CONFLICT(supplier_category_id) DO UPDATE SET name=excluded.name RETURNING id",
    )
  ).rows[0].id;
  const supplier = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES($1,$2,'PRIVATE_SOURCE_NAME','PRIVATE_SOURCE_DESCRIPTION',10000,8,'IN_STOCK',true) RETURNING id",
      [randomUUID(), category],
    )
  ).rows[0].id;
  const shop = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name,display_description) VALUES($1,'PRIVATE_SOURCE_NAME','PRIVATE_SOURCE_DESCRIPTION') RETURNING id",
      [supplier],
    )
  ).rows[0].id as string;
  if (approved)
    await admin.update(
      shop,
      {
        version: 1,
        title: `Tên cửa hàng ${order}`,
        description: 'Mô tả đã duyệt',
        salePriceVnd: 25000,
        isPublished: true,
        sortOrder: order,
      },
      'test:admin',
    );
  return { shop, supplier };
}
test('real P02 publish + explicit shop text approval yields only customer-safe DTOs', async () => {
  const ids = await product();
  const categories = await repo.categories();
  assert.equal(categories[0]?.productCount, 1);
  const p = (await repo.products(categories[0]!.id, 1)).items[0]!;
  assert.equal(p.title, 'Tên cửa hàng 0');
  assert.equal(p.description, 'Mô tả đã duyệt');
  assert.equal(p.priceVnd, 25000);
  assert.equal(p.stockLabel, 'AVAILABLE');
  assert.equal(p.canPreview, true);
  assert.deepEqual(await repo.product(p.id), p);
  const data = JSON.stringify({ categories, p });
  for (const value of [
    ids.shop,
    ids.supplier,
    'PRIVATE_SOURCE',
    'supplier',
    'cost',
    'balance',
    'margin',
    'raw_metadata',
    'externalId',
  ])
    assert.ok(!data.includes(value));
  assert.match(p.id, /^p[A-Za-z0-9_-]{18}$/);
});
test('new unpublished catalog stays empty; price/publish-only edit does not approve copied source text', async () => {
  const { shop } = await product(false);
  assert.equal((await repo.products(null, 1)).total, 0);
  assert.deepEqual(await repo.categories(), []);
  await assert.rejects(
    admin.update(shop, { version: 1, salePriceVnd: 25000, isPublished: true }, 'test:admin'),
    (error: unknown) => {
      assert.deepEqual((error as { reasonCodes: string[] }).reasonCodes, [
        'TITLE_APPROVAL_REQUIRED',
      ]);
      return true;
    },
  );
  assert.equal((await admin.detail(shop)).version, 1);
  assert.equal((await admin.detail(shop)).isPublished, false);
  await admin.update(shop, { version: 1, salePriceVnd: 25000 }, 'test:admin');
  assert.equal((await repo.products(null, 1)).total, 0);
  await admin.update(shop, { version: 2, title: 'Đã duyệt tên', isPublished: true }, 'test:admin');
  const p = (await repo.products(null, 1)).items[0]!;
  assert.equal(p.title, 'Đã duyệt tên');
  assert.equal(p.description, null);
});
test('Website image keys never enter the Bot catalog projection', async () => {
  const { shop } = await product();
  const before = (await repo.products(null, 1)).items[0]!;
  await db.pool.query('UPDATE store_products SET website_image_path=$2 WHERE id=$1', [
    shop, `${shop}/${randomUUID()}.webp`,
  ]);
  const page = await repo.products(null, 1);
  assert.deepEqual(page.items[0], before);
  assert.deepEqual(await repo.product(before.id), before);
  assert.doesNotMatch(JSON.stringify(page), /website_image|websiteImage|imageUrl|product-images|\.webp/);
});
test('null price/cost/stock, stale, disabled, depleted, low margin and cost review all block preview', async () => {
  for (const change of [
    'price',
    'cost',
    'stock',
    'stale',
    'disabled',
    'empty',
    'margin',
    'review',
    'source-disabled',
  ]) {
    await db.pool.query('TRUNCATE categories, audit_logs CASCADE');
    const { shop, supplier } = await product();
    const prior = (await repo.products(null, 1)).items[0]!;
    if (change === 'price')
      await db.pool.query('UPDATE store_products SET sale_price_vnd=NULL WHERE id=$1', [shop]);
    if (change === 'cost')
      await db.pool.query('UPDATE supplier_products SET cost_price_vnd=NULL WHERE id=$1', [
        supplier,
      ]);
    if (change === 'stock')
      await db.pool.query(
        "UPDATE supplier_products SET stock_qty=NULL,stock_status='UNKNOWN' WHERE id=$1",
        [supplier],
      );
    if (change === 'stale')
      await db.pool.query(
        "UPDATE supplier_products SET synced_at=now()-interval '2 minutes' WHERE id=$1",
        [supplier],
      );
    if (change === 'disabled')
      await db.pool.query('UPDATE store_products SET sellable=false WHERE id=$1', [shop]);
    if (change === 'empty')
      await db.pool.query(
        "UPDATE supplier_products SET stock_qty=0,stock_status='OUT_OF_STOCK' WHERE id=$1",
        [supplier],
      );
    if (change === 'margin')
      await db.pool.query('UPDATE store_products SET sale_price_vnd=10001 WHERE id=$1', [shop]);
    if (change === 'review')
      await db.pool.query('UPDATE supplier_products SET cost_price_vnd=12000 WHERE id=$1', [
        supplier,
      ]);
    if (change === 'source-disabled')
      await db.pool.query('UPDATE supplier_products SET supplier_active=false WHERE id=$1', [
        supplier,
      ]);
    assert.equal((await repo.products(null, 1)).total, 0, change);
    const current = await repo.product(prior.id);
    assert.equal(current?.canPreview ?? false, false, change);
    if (current) {
      assert.equal(createPreview(current, 1), null, change);
      if (change === 'stock' || change === 'stale') assert.equal(current.stockLabel, 'UNKNOWN');
      if (change === 'empty') assert.equal(current.stockLabel, 'OUT_OF_STOCK');
      if (change === 'price') assert.equal(current.priceVnd, null);
    }
  }
});

test('supplier sales switch blocks customer checkout even when the synced product remains active', async () => {
  const { shop } = await product();
  const token = (await repo.products(null, 1)).items[0]!.id;
  await db.pool.query("UPDATE suppliers SET status='DISABLED' WHERE id='sumistore'");
  try {
    assert.equal((await repo.products(null, 1)).total, 0);
    assert.equal((await repo.checkoutSnapshot(token, false)), null);
  } finally {
    await db.pool.query("UPDATE suppliers SET status='ENABLED' WHERE id='sumistore'");
  }
});

test('stable bounded pagination traverses all products and rejects invalid category/page', async () => {
  for (let i = 0; i < 8; i++) await product(true, i);
  const cat = (await repo.categories())[0]!.id;
  const pages = await Promise.all([1, 2, 3].map((p) => repo.products(cat, p)));
  const ids = pages.flatMap((p) => p.items.map((i) => i.id));
  assert.equal(new Set(ids).size, 8);
  assert.equal(pages[2]?.hasNext, false);
  assert.deepEqual((await repo.products(cat, 1)).items, pages[0]?.items);
  assert.equal((await repo.products('cAAAAAAAAAAAAAAAAAA', 1)).total, 0);
  await assert.rejects(repo.products(null, 0), /invalid_page/);
  await assert.rejects(repo.products(null, 10001), /invalid_page/);
});

test('checkout snapshot uses two queries and preserves source identity, policy and public redaction', async () => {
  const { shop, supplier } = await product();
  const productView = (await repo.products(null, 1)).items[0]!;
  const external = (await db.pool.query('SELECT supplier_product_id FROM supplier_products WHERE id=$1', [supplier])).rows[0].supplier_product_id;
  const queries: string[] = [];
  const measured = {
    query: ((text: string, values?: unknown[]) => {
      queries.push(text);
      return db.pool.query(text, values);
    }) as typeof db.pool.query,
  };
  const read = new CustomerRepository(measured, { callbackSecret: secret, maxAgeSeconds: 60 });
  assert.deepEqual(await read.checkoutSnapshot(productView.id, false), {
    shopId: shop, supplierProductId: external, title: productView.title,
    version: productView.version, unitPriceVnd: 25000, costVnd: 10000, stockQty: 8,
  });
  assert.equal(queries.length, 2);
  assert.ok(!queries[0]!.includes('audit_logs'));
  assert.ok(!JSON.stringify(await read.product(productView.id)).includes(external));
  await db.pool.query("UPDATE supplier_products SET availability_checked_at=clock_timestamp(),availability_status='UNKNOWN' WHERE id=$1", [supplier]);
  // Preflight must be able to retry a failed observation, while the final
  // checkout snapshot must continue to fail closed until supplier verification.
  assert.ok(await read.checkoutSnapshot(productView.id, false));
  assert.equal(await read.checkoutSnapshot(productView.id, true), null);
  await db.pool.query('UPDATE store_products SET sellable=false WHERE id=$1', [shop]);
  assert.equal(await read.checkoutSnapshot(productView.id, false), null);
});

test('checkout snapshot still holds both product row locks until transaction completion', async () => {
  const { shop, supplier } = await product();
  const productView = (await repo.products(null, 1)).items[0]!;
  const locked = await db.pool.connect();
  const competing = await db.pool.connect();
  try {
    await locked.query('BEGIN');
    const checkout = new CustomerRepository(locked, { callbackSecret: secret, maxAgeSeconds: 60 });
    assert.ok(await checkout.checkoutSnapshot(productView.id));
    for (const [table, id] of [['store_products', shop], ['supplier_products', supplier]]) {
      await competing.query('BEGIN');
      await competing.query("SET LOCAL lock_timeout='75ms'");
      await assert.rejects(competing.query(`UPDATE ${table} SET updated_at=now() WHERE id=$1`, [id]),
        (error: unknown) => (error as { code: string }).code === '55P03');
      await competing.query('ROLLBACK');
    }
  } finally {
    await locked.query('ROLLBACK');
    await competing.query('ROLLBACK');
    locked.release();
    competing.release();
  }
});
test('published edits cannot make an unavailable supplier buyable; stock recovery and unpublish are reflected by bot reads', async () => {
  const { shop, supplier } = await product();
  const token = (await repo.products(null, 1)).items[0]!.id;
  await db.pool.query(
    "UPDATE supplier_products SET supplier_active=false,stock_qty=0,stock_status='OUT_OF_STOCK' WHERE id=$1",
    [supplier],
  );
  const edited = await admin.update(
    shop,
    {
      version: 2,
      title: 'Edited while unavailable',
      salePriceVnd: 27000,
      description: '',
      isPublished: true,
    },
    'test:admin',
  );
  assert.equal(edited.isPublished, true);
  assert.equal(edited.effectiveSellable, false);
  assert.equal((await repo.products(null, 1)).total, 0);
  assert.equal((await repo.product(token))?.canPreview, false);
  assert.equal(createPreview((await repo.product(token))!, 1), null);
  await db.pool.query(
    "UPDATE supplier_products SET supplier_active=true,stock_qty=8,stock_status='IN_STOCK',synced_at=now() WHERE id=$1",
    [supplier],
  );
  assert.equal((await repo.products(null, 1)).items[0]?.id, token);
  assert.equal((await repo.product(token))?.canPreview, true);
  const disabled = await admin.update(
    shop,
    { version: edited.version, isPublished: false },
    'test:admin',
  );
  assert.equal(disabled.isPublished, false);
  assert.equal((await repo.products(null, 1)).total, 0);
  assert.equal(await repo.product(token), null);
});
test('tampered/rotated/deleted product tokens cannot resolve', async () => {
  const { shop } = await product();
  const p = (await repo.products(null, 1)).items[0]!;
  assert.equal(await repo.product(`${p.id.slice(0, -1)}!`), null);
  assert.equal(await repo.product('pAAAAAAAAAAAAAAAAAA'), null);
  const rotated = new CustomerRepository(db.pool, {
    callbackSecret: secret + 'rotated',
    maxAgeSeconds: 60,
  });
  assert.equal(await rotated.product(p.id), null);
  await db.pool.query('DELETE FROM store_products WHERE id=$1', [shop]);
  assert.equal(await repo.product(p.id), null);
});
test('order lookup scopes SQL to Telegram identity and maps expired/mismatch safely', async () => {
  await repo.ensureCustomer('101');
  await repo.ensureCustomer('202');
  await repo.ensureCustomer('101');
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,payment_state) SELECT 'A-ONLY',id,2,25000,'PAYMENT_EXPIRED' FROM customers WHERE telegram_user_id='101'",
  );
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,payment_state) SELECT 'B-ONLY',id,1,25000,'PAYMENT_MISMATCH' FROM customers WHERE telegram_user_id='202'",
  );
  const a = await repo.orders('101'),
    b = await repo.orders('202');
  assert.equal(a.length, 1);
  assert.equal(a[0]?.publicCode, 'A-ONLY');
  assert.equal(a[0]?.state, 'EXPIRED');
  assert.equal(a[0]?.amountVnd, 50000);
  assert.equal(b[0]?.state, 'ATTENTION');
  assert.deepEqual(await repo.orders('101 OR 1=1'), []);
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd) SELECT 'A-OVERFLOW',id,2,9007199254740991 FROM customers WHERE telegram_user_id='101'",
  );
  await assert.rejects(repo.orders('101'), /order_amount_out_of_range/);
});
test('canonical Customer download is customer-scoped and never falls back to a Telegram grant', async () => {
  const owner = (await db.pool.query("INSERT INTO customers(email) VALUES('canonical-owner@example.test') RETURNING id")).rows[0].id as string;
  const other = (await db.pool.query("INSERT INTO customers(email) VALUES('canonical-other@example.test') RETURNING id")).rows[0].id as string;
  const code = 'SSCANONICAL01';
  await db.pool.query(
    `INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,payment_state,purchase_state,fulfillment_state)
     VALUES($1,$2,1,1000,'PENDING_PAYMENT','NOT_QUEUED','NOT_READY')`,
    [code, owner],
  );
  const access = new CustomerOrderAccess(db.pool, 'https://shop.example.com');
  const build = () => {
    throw new Error('download builder must not run');
  };
  await assert.rejects(
    access.downloadForCustomer(other, code, build),
    (error: unknown) => error instanceof CustomerAccessError && error.code === 'NOT_FOUND',
  );
  await assert.rejects(
    access.downloadForCustomer(owner, code, build),
    (error: unknown) => error instanceof CustomerAccessError && error.code === 'NOT_DELIVERED',
  );
});
test('concurrent update dedupe stores only hash, never Telegram payload', async () => {
  const hash = updateHash({ update_id: 123, text: 'PRIVATE_BODY' });
  const claims = await Promise.all([repo.claimUpdate(123, hash), repo.claimUpdate(123, hash)]);
  assert.equal(claims.filter(Boolean).length, 1);
  const rows = (await db.pool.query('SELECT * FROM telegram_updates WHERE update_id=123')).rows;
  assert.equal(rows[0]?.payload_hash, hash);
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE_BODY/);
  await assert.rejects(repo.claimUpdate(-1, hash), /invalid_update/);
});
test('P14 Telegram profiles update idempotently, clear absent metadata and retain customer/order ownership', async () => {
  await repo.ensureCustomer('140001');
  const original = (await db.pool.query("SELECT id FROM customers WHERE telegram_user_id='140001'"))
    .rows[0].id;
  await db.pool.query(
    "INSERT INTO orders(public_code,customer_id,quantity,sale_price_snapshot_vnd,owner_telegram_snapshot) VALUES('P14-A',$1,1,1000,'140001'),('P14-B',$1,2,1000,'140001')",
    [original],
  );
  const profile = { first_name: '  An ', last_name: 'Nguyễn', username: 'an_test' };
  await Promise.all(Array.from({ length: 10 }, () => repo.ensureCustomer('140001', profile)));
  const first = (await db.pool.query("SELECT * FROM customers WHERE telegram_user_id='140001'"))
    .rows[0];
  assert.equal(first.id, original);
  assert.equal(first.telegram_first_name, 'An');
  assert.equal(first.telegram_last_name, 'Nguyễn');
  assert.equal(first.telegram_username, 'an_test');
  await repo.ensureCustomer('140001', profile);
  const same = (await db.pool.query("SELECT * FROM customers WHERE telegram_user_id='140001'"))
    .rows[0];
  assert.deepEqual(same.telegram_profile_updated_at, first.telegram_profile_updated_at);
  await repo.ensureCustomer('140001', { ...profile, username: 'an_changed' });
  await repo.ensureCustomer('140002', { first_name: 'Bình' });
  let rows = (await db.pool.query('SELECT * FROM customers ORDER BY telegram_user_id')).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].telegram_username, 'an_changed');
  assert.equal(rows[1].telegram_username, null);
  assert.equal(rows[1].telegram_last_name, null);
  await repo.ensureCustomer('140001', { first_name: null, last_name: ' ', username: null });
  await repo.ensureCustomer('140001'); // checkout's ID-only ensure must not erase observed metadata
  rows = (await db.pool.query('SELECT * FROM customers ORDER BY telegram_user_id')).rows;
  assert.equal(rows[0].id, original);
  assert.equal(rows[0].telegram_first_name, null);
  assert.equal(rows[0].telegram_last_name, null);
  assert.equal(rows[0].telegram_username, null);
  assert.ok(rows[0].telegram_profile_updated_at);
  assert.equal((await repo.orders('140001')).length, 2);
  assert.deepEqual(await repo.orders('140002'), []);
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int n FROM orders WHERE customer_id=$1 AND owner_telegram_snapshot='140001'",
        [original],
      )
    ).rows[0].n,
    2,
  );
});
test('preview validates quantity, overflow and creates no transaction rows', async () => {
  await product();
  const p = (await repo.products(null, 1)).items[0]!;
  assert.equal(createPreview(p, 1)?.totalVnd, 25000);
  assert.equal(createPreview(p, 1)?.paymentEnabled, false);
  for (const q of [0, -1, 9, 101, 1.5, NaN, Infinity]) assert.equal(createPreview(p, q), null);
  assert.equal(createPreview({ ...p, priceVnd: Number.MAX_SAFE_INTEGER, quantityMax: 2 }, 2), null);
  for (const table of [
    'orders',
    'payments',
    'supplier_purchases',
    'purchase_attempts',
    'fulfillments',
    'delivery_attempts',
    'worker_jobs',
  ])
    assert.equal(
      (await db.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n,
      0,
      table,
    );
});
