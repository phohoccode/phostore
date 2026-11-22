import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createConnection, createServer, type Socket } from 'node:net';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from 'redis';
import { z } from 'zod';
import pino from 'pino';
import { CatalogRepository } from '@sumistore/catalog';
import { isolatedTestDatabase } from '@sumistore/database';
import { CacheService } from './cache-service.js';
import { createApi } from './server.js';

const valueSchema = z.strictObject({ value: z.number() });
const redisUrl = process.env.REDIS_QA_URL;
if (redisUrl && !/^redis:\/\/127\.0\.0\.1:\d+\/?$/.test(redisUrl))
  throw new Error('REDIS_QA_URL must be a dedicated loopback Redis without credentials');

async function ready(cache: CacheService) {
  for (let n = 0; n < 100; n++) {
    if (cache.ready()) return;
    await sleep(10);
  }
  throw new Error('Redis did not become ready');
}

test('disabled Redis and a stalled Redis handshake fall back to the source', async () => {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const sockets = new Set<Socket>();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
  });
  const logs: unknown[] = [];
  const cache = new CacheService({
    enabled: true,
    environment: 'test',
    url: 'redis://fixture:must-not-log@127.0.0.1:' + address.port,
    logger: {
      warn(fields) {
        logs.push(fields);
      },
    },
  });
  const disabled = new CacheService({ enabled: false, environment: 'test' });
  try {
    assert.equal(disabled.ready(), false);
    assert.equal(cache.ready(), false);
    const load = async () => ({ value: 1 });
    assert.deepEqual(await cache.getOrLoad('test', [], 1, valueSchema, load), { value: 1 });
    await sleep(350);
    assert.equal(cache.ready(), false);
    assert.equal(cache.metrics().error, 1);
    assert.doesNotMatch(JSON.stringify(logs), /must-not-log|127\.0\.0\.1/);
  } finally {
    disabled.close();
    cache.close();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test(
  'a stalled Redis read falls back and reconnects after the cooldown',
  { skip: !redisUrl },
  async () => {
    const destination = new URL(redisUrl!);
    const sockets = new Set<Socket>();
    let stalled = false;
    const proxy = createServer((client) => {
      const upstream = createConnection({
        host: destination.hostname,
        port: Number(destination.port),
      });
      sockets.add(client);
      client.on('close', () => {
        sockets.delete(client);
        upstream.destroy();
      });
      client.on('error', () => upstream.destroy());
      upstream.on('error', () => client.destroy());
      client.pipe(upstream);
      upstream.on('data', (data) => {
        if (!stalled) client.write(data);
      });
    });
    proxy.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => proxy.once('listening', resolve));
    const address = proxy.address();
    assert(address && typeof address === 'object');
    const cache = new CacheService({
      enabled: true,
      environment: 'test',
      url: 'redis://127.0.0.1:' + address.port,
      context: randomUUID(),
    });
    try {
      await ready(cache);
      let loads = 0;
      const read = () =>
        cache.getOrLoad('qa-timeout', [], 10, valueSchema, async () => ({ value: ++loads }));
      assert.deepEqual(await read(), { value: 1 });
      stalled = true;
      assert.deepEqual(await read(), { value: 2 });
      assert.equal(cache.metrics().error, 1);
      assert.equal(cache.ready(), false);
      stalled = false;
      await sleep(5_050);
      await ready(cache);
      assert.deepEqual(await read(), { value: 1 });
      assert.equal(cache.metrics().hit, 1);
    } finally {
      cache.close();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
    }
  },
);

test(
  'real Redis coalesces cold misses, isolates keys, and replaces corrupt or expired entries',
  { skip: !redisUrl },
  async () => {
    const context = randomUUID();
    const scope = 'qa-' + context;
    const cache = new CacheService({
      enabled: true,
      environment: 'test',
      url: redisUrl,
      context,
      timeoutMs: 300,
    });
    const raw = createClient({ url: redisUrl!, socket: { reconnectStrategy: false } });
    raw.on('error', () => {});
    await raw.connect();
    try {
      await ready(cache);
      let loads = 0;
      const load = async () => {
        await sleep(10);
        return { value: ++loads };
      };
      const read = (parts: string[]) => cache.getOrLoad(scope, parts, 1, valueSchema, load);
      assert.deepEqual(
        await Promise.all(Array.from({ length: 12 }, () => read(['ab', 'c']))),
        Array.from({ length: 12 }, () => ({ value: 1 })),
      );
      assert.deepEqual(await read(['ab', 'c']), { value: 1 });
      assert.deepEqual(await read(['a', 'bc']), { value: 2 });
      assert.equal(cache.metrics().coalesced, 11);
      for await (const key of raw.scanIterator({ MATCH: 'phostore:v1:test:' + scope + ':*' })) {
        await raw.set(key, '{"value":"corrupt","secret":"discarded"}', { EX: 2 });
      }
      assert.deepEqual(await read(['ab', 'c']), { value: 3 });
      assert.equal(cache.metrics().error, 1);
      await sleep(1_100);
      assert.deepEqual(await read(['ab', 'c']), { value: 4 });
    } finally {
      cache.close();
      await raw.disconnect();
    }
  },
);

test(
  'catalog cache respects committed changes across APIs, role boundaries and financial routes',
  { skip: !redisUrl },
  async () => {
    const db = await isolatedTestDatabase();
    const cacheOptions = {
      enabled: true,
      environment: 'test',
      url: redisUrl,
      timeoutMs: 300,
      context: randomUUID(),
    } as const;
    const cache = new CacheService(cacheOptions);
    const peerCache = new CacheService(cacheOptions);
    const policy = { maxAgeSeconds: 60, minMarginBps: 1000, lowBalanceVnd: 100000 };
    const repository = new CatalogRepository(db.pool, policy);
    const api = createApi({
      catalog: { repository, cache },
      logger: pino({ level: 'silent' }),
      verifyAdmin: async (r) =>
        r.headers.authorization === 'Bearer owner'
          ? { role: 'owner', subject: 'owner' }
          : r.headers.authorization === 'Bearer admin'
            ? { role: 'admin', subject: 'admin' }
            : null,
      databasePool: db.pool,
    });
    const peer = createApi({
      catalog: { repository: new CatalogRepository(db.pool, policy), cache: peerCache },
      logger: pino({ level: 'silent' }),
    });
    try {
      const category = (
        await db.pool.query(
          "INSERT INTO categories(supplier_category_id,name) VALUES('qa','Original') RETURNING id",
        )
      ).rows[0].id;
      const source = (
        await db.pool.query(
          "INSERT INTO supplier_products(supplier_product_id,category_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at) VALUES('qa',$1,'Source',1000,5,'IN_STOCK',true,now()) RETURNING id",
          [category],
        )
      ).rows[0].id;
      const product = (
        await db.pool.query(
          "INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'Published') RETURNING id",
          [source],
        )
      ).rows[0].id;
      await repository.update(
        product,
        { version: 1, title: 'Published', salePriceVnd: 2000, isPublished: true },
        'wallet-cache-qa',
      );
      await Promise.all([ready(cache), ready(peerCache)]);
      const home = async (app: typeof api) => {
        const response = await app.inject('/catalog/home');
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers['cache-control'], 'no-store');
        return response.json().data;
      };
      assert.equal((await home(api)).products.items[0].priceVnd, 2000);
      await home(api);
      assert.equal(cache.metrics().hit, 1);
      await home(peer);
      assert.equal(peerCache.metrics().hit, 1);
      const list = await api.inject('/catalog/products?limit=24&page=1');
      const repeat = await api.inject('/catalog/products?page=1&limit=024');
      assert.deepEqual(list.json().data, repeat.json().data);
      const detail = await api.inject('/catalog/products/product-' + product);
      assert.equal(detail.json().data.id, product);
      const detailRepeat = await api.inject('/catalog/products/' + product);
      assert.deepEqual(detail.json().data, detailRepeat.json().data);
      assert.equal(cache.metrics().hit, 3);
      assert.equal((await api.inject('/catalog/products?bad=1')).statusCode, 400);
      const admin = (authorization: string) =>
        api.inject({ url: '/admin/catalog/products/stats', headers: { authorization } });
      assert.equal((await admin('')).statusCode, 401);
      assert.equal((await admin('Bearer owner')).statusCode, 200);
      assert.equal((await admin('Bearer owner')).statusCode, 200);
      const hit = cache.metrics().hit;
      assert.equal((await admin('Bearer admin')).statusCode, 200);
      assert.equal(cache.metrics().hit, hit);
      const categories = async () => {
        const response = await api.inject('/catalog/categories');
        assert.equal(response.statusCode, 200);
        assert.equal(
          response.headers['cache-control'],
          'public, max-age=30, stale-while-revalidate=60',
        );
        return response.json().data;
      };
      assert.equal((await categories())[0].name, 'Original');
      assert.equal((await categories())[0].name, 'Original');
      assert.equal(cache.metrics().hit, hit + 1);
      const patch = await api.inject({
        method: 'PATCH',
        url: '/admin/catalog/products/' + product,
        headers: { authorization: 'Bearer owner' },
        payload: { version: 2, salePriceVnd: 3000 },
      });
      assert.equal(patch.statusCode, 200);
      assert.equal((await home(api)).products.items[0].priceVnd, 3000);
      assert.equal((await home(peer)).products.items[0].priceVnd, 3000);
      const connection = await db.pool.connect();
      try {
        await connection.query('BEGIN');
        await connection.query("UPDATE categories SET name='Rolled back' WHERE id=$1", [category]);
        assert.equal((await home(api)).categories[0].name, 'Original');
        await connection.query('ROLLBACK');
      } finally {
        connection.release();
      }
      await db.pool.query("UPDATE categories SET name='Updated' WHERE id=$1", [category]);
      assert.equal((await categories())[0].name, 'Updated');
      assert.equal((await home(peer)).categories[0].name, 'Updated');
      await db.pool.query(
        "UPDATE supplier_products SET stock_status='OUT_OF_STOCK',stock_qty=0 WHERE id=$1",
        [source],
      );
      assert.equal((await home(api)).products.items[0].availability, 'OUT_OF_STOCK');
      const updatedStats = await admin('Bearer owner');
      assert.equal(updatedStats.statusCode, 200);
      assert.equal(updatedStats.json().data.outOfStock, 1);
      const before = cache.metrics();
      for (const url of ['/checkout/quote', '/checkout', '/webhooks/payos'])
        await api.inject({ method: 'POST', url, payload: {} });
      await api.inject('/customer/wallet');
      await api.inject('/admin/wallet-reconciliation');
      assert.deepEqual(cache.metrics(), before);
    } finally {
      await Promise.all([api.close(), peer.close()]);
      cache.close();
      peerCache.close();
      await db.close();
    }
  },
);
