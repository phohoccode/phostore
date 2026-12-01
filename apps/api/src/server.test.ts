import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import pino from 'pino';
import { createApi, LOG_REDACT_PATHS } from './server.js';
import { isolatedTestDatabase } from '@sumistore/database';
import { currentPerformanceTrace } from '@sumistore/config';

const quiet = () => pino({ level: 'silent' });

test('health is safe, has a request ID and makes no network request', async () => {
  const app = createApi({ logger: quiet() });
  try {
    const response = await app.inject({ method: 'GET', url: '/health?token=secret' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().status, 'ok');
    assert.ok(response.headers['x-request-id']);
    assert.doesNotMatch(response.body, /secret|postgres|key|token|customer/);
    const supplied = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'safe-request-123' },
    });
    assert.equal(supplied.headers['x-request-id'], 'safe-request-123');
  } finally {
    await app.close();
  }
});

test('ready checks actual dependency result, not merely presence of URL', async () => {
  let calls = 0;
  const app = createApi({
    logger: quiet(),
    checkDatabase: async () => {
      calls += 1;
    },
  });
  try {
    const response = await app.inject({ method: 'GET', url: '/ready' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().database, 'available');
    assert.equal(calls, 1);
  } finally {
    await app.close();
  }
});

test('missing DB, dependency error and dependency timeout are safe 503 responses', async () => {
  for (const options of [
    {},
    {
      checkDatabase: async () => {
        throw new Error('postgres://private:password@host/database');
      },
    },
    { readyTimeoutMs: 15, checkDatabase: async () => new Promise<void>(() => undefined) },
  ]) {
    const app = createApi({ ...options, logger: quiet() });
    try {
      const response = await app.inject({ method: 'GET', url: '/ready' });
      assert.equal(response.statusCode, 503);
      assert.doesNotMatch(response.body, /postgres|private|password|host|database\//);
    } finally {
      await app.close();
    }
  }
});

test('admin boundary denies spoofed headers and never publishes costs', async () => {
  const app = createApi({ logger: quiet() });
  try {
    const response = await app.inject({
      method: 'GET',
      url: '/admin/status',
      headers: { 'x-admin-role': 'owner', 'x-admin-subject': 'user' },
    });
    assert.equal(response.statusCode, 401);
    assert.doesNotMatch(response.body, /supplierCost|BalanceVnd|credentials/);
    const publicResponse = await app.inject({ method: 'GET', url: '/products' });
    assert.equal(publicResponse.statusCode, 404);
  } finally {
    await app.close();
  }
});

test('Zod validates admin route parameters after verified session boundary', async () => {
  const app = createApi({
    logger: quiet(),
    verifyAdmin: async () => ({ subject: 'local-test', role: 'admin' }),
  });
  try {
    assert.equal(
      (await app.inject({ method: 'GET', url: '/admin/orders/not-a-uuid' })).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          method: 'GET',
          url: '/admin/orders/00000000-0000-4000-8000-000000000001',
        })
      ).statusCode,
      503,
    );
  } finally {
    await app.close();
  }
});

test('verified non-admin membership is forbidden rather than treated as anonymous', async () => {
  const app = createApi({
    logger: quiet(),
    verifyAdmin: async () => ({ denied: 'FORBIDDEN' as const }),
  });
  try {
    const response = await app.inject({ url: '/admin/orders' });
    assert.equal(response.statusCode, 403);
    assert.equal(response.json().error, 'admin_permission_denied');
  } finally {
    await app.close();
  }
});

test('webhooks and checkout remain disabled; Telegram secret is checked', async () => {
  const app = createApi({ logger: quiet(), telegramSecret: 'test-webhook-secret' });
  try {
    for (const secret of [undefined, 'wrong-secret']) {
      const response = await app.inject({
        method: 'POST',
        url: '/webhooks/telegram',
        ...(secret ? { headers: { 'x-telegram-bot-api-secret-token': secret } } : {}),
        payload: { update_id: 1 },
      });
      assert.equal(response.statusCode, 401);
    }
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/telegram',
          headers: { 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
          payload: { update_id: 'invalid' },
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/telegram',
          headers: { 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
          payload: { update_id: 1 },
        })
      ).statusCode,
      503,
    );
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/webhooks/payos',
          payload: { signature: 'unused' },
        })
      ).statusCode,
      503,
    );
    assert.equal(
      (await app.inject({ method: 'POST', url: '/checkout', payload: {} })).statusCode,
      503,
    );
    const returned = await app.inject({ url: '/payment/success?code=00&id=provider-reference' });
    assert.equal(returned.statusCode, 200);
    assert.match(returned.body, /mở Bot để kiểm tra/);
    const canceled = await app.inject({ url: '/payment/cancel?code=01' });
    assert.equal(canceled.statusCode, 200);
    assert.match(canceled.body, /chưa được xác nhận/);
  } finally {
    await app.close();
  }
});

test('logs omit webhook bodies, query values, secret headers and error messages', async () => {
  let output = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  const logger = pino({ level: 'info', redact: LOG_REDACT_PATHS }, stream);
  const app = createApi({
    logger,
    verifyAdmin: async () => {
      throw new Error('secret-provider-error');
    },
  });
  try {
    await app.inject({
      method: 'POST',
      url: '/webhooks/payos?key=secret-query',
      headers: { authorization: 'Bearer secret-auth' },
      payload: { account: 'secret-account', signature: 'secret-signature' },
    });
    const error = await app.inject({ method: 'GET', url: '/admin/status' });
    assert.equal(error.statusCode, 500);
    assert.doesNotMatch(error.body, /secret-provider-error/);
    assert.doesNotMatch(
      output,
      /secret-query|secret-auth|secret-account|secret-signature|secret-provider-error/,
    );
  } finally {
    await app.close();
  }
});

test('request summaries retain validated correlation ID and measure milliseconds', async () => {
  let output = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  const app = createApi({
    logger: pino({ level: 'info', redact: LOG_REDACT_PATHS }, stream),
    checkDatabase: () => new Promise((resolve) => setTimeout(resolve, 25)),
    readyTimeoutMs: 1000,
  });
  try {
    const response = await app.inject({
      url: '/ready?private=hidden-value',
      headers: { 'x-request-id': 'performance-test-123' },
    });
    assert.equal(response.statusCode, 200);
    const events = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const completed = events.find((event) => event.msg === 'request completed');
    assert.equal(completed.requestId, 'performance-test-123');
    assert.equal(completed.route, '/ready');
    assert.ok(completed.durationMs >= 20, 'duration must be expressed in milliseconds');
    assert.doesNotMatch(output, /hidden-value/);
  } finally {
    await app.close();
  }
});

test('concurrent HTTP requests attribute actual database work to their own summary', async () => {
  const db = await isolatedTestDatabase();
  let output = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      output += String(chunk);
      callback();
    },
  });
  const app = createApi({
    logger: pino({ level: 'info', redact: LOG_REDACT_PATHS }, stream),
    verifyAdmin: async () => {
      const id = currentPerformanceTrace()?.correlationId;
      assert.ok(id);
      for (let i = 0; i < (id === 'request-with-two' ? 2 : 1); i++)
        await db.pool.query('SELECT pg_sleep(0.01), $1::text AS private', ['DO_NOT_LOG_SQL_VALUE']);
      return null;
    },
  });
  try {
    const responses = await Promise.all(
      ['request-with-two', 'request-with-one'].map((id) =>
        app.inject({ url: '/admin/status', headers: { 'x-request-id': id } }),
      ),
    );
    assert.ok(responses.every((response) => response.statusCode === 401));
    const events = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((event) => event.msg === 'request completed');
    assert.equal(events.length, 2);
    for (const event of events) {
      const count = event.requestId === 'request-with-two' ? 2 : 1;
      assert.equal(event.dbQueryCount, count);
      assert.equal(event.dbAcquireCount, count);
      assert.equal(event.dbQueryFailed, 0);
      assert.ok(event.dbQueryTotalMs >= 8 * count);
    }
    assert.doesNotMatch(output, /DO_NOT_LOG_SQL_VALUE|pg_sleep/);
    assert.equal(currentPerformanceTrace(), undefined);
  } finally {
    await app.close();
    await db.close();
  }
});

test('trustProxy isolates /webhooks/payos rate limits behind loopback/Docker proxy while ignoring spoofed public headers', async () => {
  const app = createApi({ logger: quiet() });
  try {
    // 120 requests from one proxied client IP behind trusted loopback proxy exhaust its bucket only.
    for (let i = 0; i < 120; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payos',
        remoteAddress: '127.0.0.1',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        payload: {},
      });
      assert.equal(res.statusCode, 503);
    }
    const limited = await app.inject({
      method: 'POST',
      url: '/webhooks/payos',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.10' },
      payload: {},
    });
    assert.equal(limited.statusCode, 429);

    // Different proxied client IP via same loopback proxy is unaffected.
    const otherProxied = await app.inject({
      method: 'POST',
      url: '/webhooks/payos',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.11' },
      payload: {},
    });
    assert.equal(otherProxied.statusCode, 503);

    // Public remoteAddress cannot spoof x-forwarded-for to evade its own IP bucket.
    for (let i = 0; i < 120; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/webhooks/payos',
        remoteAddress: '198.51.100.77',
        headers: { 'x-forwarded-for': `203.0.114.${i % 250}` },
        payload: {},
      });
      assert.equal(res.statusCode, 503);
    }
    const spoofBlocked = await app.inject({
      method: 'POST',
      url: '/webhooks/payos',
      remoteAddress: '198.51.100.77',
      headers: { 'x-forwarded-for': '203.0.114.251' },
      payload: {},
    });
    assert.equal(spoofBlocked.statusCode, 429);
  } finally {
    await app.close();
  }
});
