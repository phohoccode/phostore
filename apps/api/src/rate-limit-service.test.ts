import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { catalogRateSourceHeader, signCatalogRateSource } from '@sumistore/config';
import type { CatalogRepository } from '@sumistore/catalog';
import type { PaymentEngine } from '@sumistore/payments';
import pino from 'pino';
import { createClient } from 'redis';
import { z } from 'zod';
import { CacheService } from './cache-service.js';
import { parseRateLimitConfig, RateLimitService } from './rate-limit-service.js';
import { createApi } from './server.js';

const url = process.env.REDIS_QA_URL;
if (url) assert.match(url, /^redis:\/\/127\.0\.0\.1:\d+\/?$/);
const secret = 'the-local-rate-limit-test-secret-only';
const productId = '00000000-0000-4000-8000-000000000001';
const token = 'A'.repeat(24);

function config(
  enabled: boolean,
  mode: 'observe' | 'enforce',
  environment = 'production',
  namespace = randomUUID().slice(0, 8),
) {
  return parseRateLimitConfig({
    enabled,
    mode,
    namespace,
    environment,
    secret,
    enforceGroups: 'checkout-quote,catalog-search,admin-read',
    policiesJson: JSON.stringify({
      'checkout-quote': { limit: 6, windowSeconds: 1 },
      'catalog-search': { limit: 1, windowSeconds: 10 },
      'admin-read': { limit: 1, windowSeconds: 10 },
    }),
  });
}

function fixture(rateLimit: RateLimitService) {
  return createApi({
    logger: pino({ level: 'silent' }),
    checkDatabase: async () => {},
    rateLimit,
    verifyCustomer: async ({ headers }) => {
      const customerId = headers.authorization?.slice(7);
      return customerId ? { customerId, subject: customerId, email: null } : null;
    },
    verifyAdmin: async () => ({ role: 'owner', subject: 'local-owner' }),
    payments: {
      enabled: true,
      publicWebsiteCheckoutEnabled: true,
      publicWebsitePaymentEnabled: true,
      websiteQuote: async () => ({ totalVnd: 2000 }),
      websiteStatusForCustomer: async () => ({ token, status: 'PENDING' }),
      webhook: async () => ({ status: 'accepted-by-existing-handler' }),
    } as unknown as PaymentEngine,
    catalog: {
      repository: {
        claimPublicCatalogRequest: async () => randomUUID(),
        releasePublicCatalogRequest: async () => {},
        publicList: async () => ({ items: [], total: 0 }),
      } as unknown as CatalogRepository,
    },
  });
}

const quote = (app: ReturnType<typeof createApi>, user = 'customer-a') =>
  app.inject({
    method: 'POST',
    url: '/checkout/quote',
    headers: { authorization: 'Bearer ' + user },
    payload: { items: [{ productId, quantity: 1 }] },
  });

test('rate limit metrics tag the policy and mode without recording the principal', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const logs: Record<string, string | number>[] = [];
  const svc = new RateLimitService(
    {
      consumeRateLimit: async () => undefined,
    },
    config(true, 'enforce'),
    {
      info(fields) {
        logs.push(fields);
      },
    },
  );
  try {
    await svc.check('checkout-quote', 'test-principal');
    await svc.check('admin-read', 'test-principal');
    await svc.check('admin-read', 'test-principal');
    t.mock.timers.tick(60_000);
    assert.deepEqual(
      logs.map((row) => [
        row.policy,
        row.mode,
        row.rate_limit_redis_error_total,
        row.rate_limit_allowed_total,
        row.rate_limit_blocked_total,
      ]),
      [
        ['checkout-quote', 'enforce', 1, 1, 0],
        ['admin-read', 'enforce', 2, 1, 1],
      ],
    );
    assert.doesNotMatch(JSON.stringify(logs), /test-principal/);
  } finally {
    svc.close();
  }
});

test('disabled and observe preserve success, outages allow commerce with bounded Admin fallback', async () => {
  for (const [enabled, mode] of [
    [false, 'enforce'],
    [true, 'observe'],
  ] as const) {
    let calls = 0;
    const svc = new RateLimitService(
      {
        consumeRateLimit: async () => {
          calls++;
          return { count: 7, ttlSeconds: 1 };
        },
      },
      config(enabled, mode),
    );
    const app = fixture(svc);
    try {
      const response = await quote(app);
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json().data, { totalVnd: 2000 });
      assert.equal(calls, enabled ? 1 : 0);
    } finally {
      await app.close();
      svc.close();
    }
  }
  const svc = new RateLimitService(
    { consumeRateLimit: async () => undefined },
    config(true, 'enforce'),
  );
  assert.equal(await svc.check('checkout-quote', 'customer-a'), undefined);
  assert.equal(await svc.check('admin-read', 'admin-a'), undefined);
  assert.equal((await svc.check('admin-read', 'admin-a'))?.retryAfter, 10);
  assert.equal(await svc.check('admin-read', 'admin-b'), undefined);
});

test('trusts signed ingress only, canonicalizes IPv6 and avoids proxy-wide new quotas', async () => {
  const seen: string[] = [];
  const svc = new RateLimitService(
    {
      consumeRateLimit: async (_policy, hash) => {
        seen.push(hash);
        return { count: seen.filter((value) => value === hash).length, ttlSeconds: 10 };
      },
    },
    config(true, 'enforce'),
  );
  const app = fixture(svc);
  const search = (headers: Record<string, string>) =>
    app.inject({
      url: '/catalog/products?q=phone',
      remoteAddress: '172.19.0.10',
      headers,
    });
  const signed = (source: string) => ({
    [catalogRateSourceHeader]: signCatalogRateSource('192.0.2.1, ' + source, 1, secret)!,
  });
  try {
    assert.equal((await search({ 'x-forwarded-for': '192.0.2.1' })).statusCode, 200);
    assert.equal(
      (await search({ [catalogRateSourceHeader]: '1|192.0.2.1|' + 'a'.repeat(64) })).statusCode,
      200,
    );
    assert.equal(seen.length, 0);
    assert.equal((await search(signed('2001:db8:0:1:0:0:0:1'))).statusCode, 200);
    assert.equal((await search(signed('2001:db8:0:1::ff'))).statusCode, 429);
    assert.equal((await search(signed('2001:db8:0:2::1'))).statusCode, 200);
    assert.equal((await search(signed('::ffff:192.0.2.4'))).statusCode, 200);
    assert.equal((await search(signed('192.0.2.4'))).statusCode, 429);
    assert.ok(seen.every((key) => /^[0-9a-f]{64}$/.test(key)));
  } finally {
    await app.close();
    svc.close();
  }
});

test(
  'real Redis enforces a shared atomic limit across APIs, expires keys and leaves polling/webhook alone',
  { skip: !url },
  async () => {
    const runtime = config(true, 'enforce');
    const caches = Array.from(
      { length: 2 },
      (_, i) =>
        new CacheService({
          rateLimitEnabled: true,
          enabled: i === 0,
          url,
          environment: 'test',
          context: runtime.namespace,
        }),
    );
    const services = caches.map((cache) => new RateLimitService(cache, runtime));
    const apps = services.map(fixture);
    const raw = createClient({ url: url! });
    raw.on('error', () => {});
    try {
      await raw.connect();
      for (const [i, cache] of caches.entries()) {
        let ready = false;
        for (let attempt = 0; attempt < 60 && !ready; attempt++) {
          ready = Boolean(await cache.consumeRateLimit(runtime.namespace + ':probe', 'probe', 1));
          if (!ready) await sleep(25);
        }
        assert.ok(ready);
        assert.equal(cache.ready(), i === 0);
      }
      const decoder = z.object({ n: z.number() });
      assert.deepEqual(
        await caches[0]!.getOrLoad('cache-qa', [], 5, decoder, async () => ({ n: 1 })),
        { n: 1 },
      );
      await Promise.all(apps.map((app) => app.ready()));
      const responses = await Promise.all(
        Array.from({ length: 24 }, (_, i) => quote(apps[i % 2]!)),
      );
      assert.equal(responses.filter((res) => res.statusCode === 200).length, 6);
      const denied = responses.filter((res) => res.statusCode === 429);
      assert.equal(denied.length, 18);
      assert.equal(denied[0]!.headers['retry-after'], '1');
      assert.equal(denied[0]!.json().error.code, 'RATE_LIMIT_EXCEEDED');
      assert.equal(denied[0]!.json().error.retryAfterSeconds, 1);
      assert.deepEqual(
        await caches[0]!.getOrLoad('cache-qa', [], 5, decoder, async () => ({ n: 2 })),
        { n: 1 },
      );
      const keys: string[] = [];
      for await (const key of raw.scanIterator({
        MATCH: 'phostore:v1:rl:test:' + runtime.namespace + ':checkout-quote:*',
      }))
        keys.push(key);
      assert.equal(keys.length, 1);
      assert.ok((await raw.pTTL(keys[0]!)) > 0);
      assert.equal(await raw.get(keys[0]!), '24');
      assert.equal((await quote(apps[0]!, 'customer-b')).statusCode, 200);
      for (let i = 0; i < 3; i++) {
        assert.equal(
          (
            await apps[0]!.inject({
              url: '/checkout/' + token,
              headers: { authorization: 'Bearer customer-a' },
            })
          ).statusCode,
          200,
        );
        assert.equal(
          (
            await apps[0]!.inject({
              method: 'POST',
              url: '/webhooks/payos',
              payload: {},
            })
          ).statusCode,
          200,
        );
        assert.equal((await apps[0]!.inject('/ready')).statusCode, 200);
      }
      await sleep(1100);
      assert.equal(await raw.exists(keys[0]!), 0);
      assert.equal((await quote(apps[0]!)).statusCode, 200);
    } finally {
      await Promise.all(apps.map((app) => app.close()));
      services.forEach((service) => service.close());
      caches.forEach((cache) => cache.close());
      if (raw.isOpen) await raw.disconnect();
    }
  },
);

test(
  'Redis command timeout bypasses customer quota, warns once and reconnects',
  { skip: !url },
  async () => {
    const destination = new URL(url!);
    let stall = false;
    const proxy = createServer((client) => {
      const upstream = createConnection(Number(destination.port), destination.hostname);
      client.pipe(upstream);
      upstream.on('data', (data) => {
        if (!stall) client.write(data);
      });
      client.on('error', () => upstream.destroy());
      client.on('close', () => upstream.destroy());
      upstream.on('error', () => client.destroy());
    });
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const address = proxy.address();
    assert.ok(address && typeof address !== 'string');
    const warnings: string[] = [];
    const cache = new CacheService({
      enabled: true,
      rateLimitEnabled: true,
      url: 'redis://127.0.0.1:' + address.port,
      environment: 'test',
      logger: {
        warn(fields) {
          warnings.push(fields.operation!);
        },
      },
    });
    const svc = new RateLimitService(cache, config(true, 'enforce'));
    const app = fixture(svc);
    const ready = async () => {
      for (let retry = 0; retry < 60; retry++) {
        if (cache.ready()) return;
        await sleep(25);
      }
      assert.fail('Redis connection failed to recover');
    };
    try {
      await ready();
      stall = true;
      assert.equal((await quote(app)).statusCode, 200);
      assert.equal((await quote(app)).statusCode, 200);
      assert.deepEqual(warnings, ['rate_limit']);
      stall = false;
      await sleep(5050);
      await ready();
      for (let attempt = 0; attempt < 6; attempt++)
        assert.equal((await quote(app)).statusCode, 200);
      assert.equal((await quote(app)).statusCode, 429);
    } finally {
      await app.close();
      svc.close();
      cache.close();
      await new Promise<void>((resolve) => proxy.close(() => resolve()));
    }
  },
);

test(
  'local rate-limit overhead benchmark',
  { skip: !url || process.env.RATE_LIMIT_QA_BENCHMARK !== 'true' },
  async (t) => {
    const cache = new CacheService({
      enabled: true,
      rateLimitEnabled: true,
      url,
      environment: 'test',
    });
    const disabled = new RateLimitService(cache, config(false, 'observe'));
    const observed = new RateLimitService(cache, config(true, 'observe'));
    const apps = [fixture(disabled), fixture(observed)];
    try {
      for (let i = 0; i < 60 && !cache.ready(); i++) await sleep(25);
      assert.ok(cache.ready());
      await Promise.all(apps.map((app) => app.ready()));
      const off: number[] = [];
      const on: number[] = [];
      for (let round = -30; round < 300; round++) {
        for (const index of round % 2 ? [0, 1] : [1, 0]) {
          const start = performance.now();
          const response = await quote(apps[index]!);
          const elapsed = performance.now() - start;
          assert.equal(response.statusCode, 200);
          if (round >= 0) (index === 0 ? off : on).push(elapsed);
        }
      }
      const p95 = (times: number[]) =>
        times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1]!.toFixed(3);
      t.diagnostic(`n=300/mode, p95 disabled=${p95(off)}ms, observe=${p95(on)}ms, HTTP 429=0`);
    } finally {
      await Promise.all(apps.map((app) => app.close()));
      disabled.close();
      observed.close();
      cache.close();
    }
  },
);
