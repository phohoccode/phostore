import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { createApiV2 } from '../dist/bootstrap.js';

const env = { APP_ENV: 'test', API_V2_LOG_LEVEL: 'silent' };
test('Nest Fastify health only exists under api/v2, with validation and safe errors', async (t) => {
  let logs = '';
  const destination = new Writable({
    write(chunk, _encoding, done) {
      logs += chunk;
      done();
    },
  });
  const { app } = await createApiV2({ ...env, API_V2_LOG_LEVEL: 'info' }, destination);
  t.after(() => app.close());
  assert.equal(app.getHttpAdapter().getType(), 'fastify');
  const id = '8e69bec2-66bf-47c4-aa4e-6643731c17af';
  const response = await app.inject({
    url: '/api/v2/health',
    headers: {
      'x-request-id': id,
      authorization: 'Bearer fixture-secret',
      cookie: 'fixture-secret',
    },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().status, 'ok');
  assert.equal(response.json().service, 'api');
  assert.equal(response.json().requestId, id);
  assert.equal(typeof response.json().timestamp, 'string');
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(response.headers['x-request-id'], id);
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(response.headers['access-control-allow-origin'], undefined);
  assert.equal((await app.inject({ method: 'HEAD', url: '/api/v2/health' })).body, '');
  const ready = await app.inject({ url: '/api/v2/ready' });
  assert.equal(ready.statusCode, 503);
  assert.deepEqual(ready.json(), {
    status: 'not_ready',
    database: 'not_configured',
    requestId: ready.headers['x-request-id'],
  });
  for (const path of [
    '/health',
    '/ready',
    '/admin/status',
    '/catalog/products',
    '/api/v2/admin/status',
    '/webhooks/payos',
  ]) {
    const result = await app.inject({ url: path });
    assert.equal(result.statusCode, 404, path);
    assert.equal(result.json().error.code, 'NOT_FOUND');
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const result = await app.inject({
      method,
      url: '/api/v2/health',
      headers: { 'content-type': 'application/json' },
      payload: '{invalid',
    });
    assert.equal(result.statusCode, 405, method);
    assert.equal(result.json().error.code, 'READ_ONLY');
  }
  for (const path of ['/api/v2/health?token=fixture-secret', '/api/v2/ready?anything=1'])
    assert.equal((await app.inject({ url: path })).statusCode, 400);
  const malformed = await app.inject({
    method: 'GET',
    url: '/api/v2/health',
    headers: { 'content-type': 'application/json', 'x-request-id': 'bad!' },
    payload: '{invalid',
  });
  assert.equal(malformed.statusCode, 400);
  assert.notEqual(malformed.headers['x-request-id'], 'bad!');
  const oversized = await app.inject({
    method: 'GET',
    url: '/api/v2/health',
    headers: { 'content-type': 'application/json' },
    payload: 'x'.repeat(65_537),
  });
  assert.equal(oversized.statusCode, 413);
  const unsupported = await app.inject({
    method: 'GET',
    url: '/api/v2/health',
    headers: { 'content-type': 'application/octet-stream' },
    payload: 'x',
  });
  assert.equal(unsupported.statusCode, 400);
  await app.close();
  assert.doesNotMatch(
    logs,
    /fixture-secret|Bearer|postgres(?:ql)?:|authorization|set-cookie|\?token/,
  );
});

test('rate limiting is bounded and does not trust forwarded IP headers', async (t) => {
  const { app } = await createApiV2({ ...env, API_V2_RATE_LIMIT_MAX: '2' });
  t.after(() => app.close());
  for (const ip of ['192.0.2.1', '192.0.2.2'])
    assert.equal(
      (await app.inject({ url: '/api/v2/health', headers: { 'x-forwarded-for': ip } })).statusCode,
      200,
    );
  const blocked = await app.inject({
    url: '/api/v2/health',
    headers: { 'x-forwarded-for': '192.0.2.3' },
  });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().error.code, 'RATE_LIMITED');
  assert(blocked.headers['retry-after']);
});

test('health starts without any provider configuration, no outbound calls or implicit V1 feature flags', async (t) => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error('OUTBOUND_FORBIDDEN');
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  const { app } = await createApiV2({
    ...env,
    PAYMENT_RUNTIME_MODE: 'live',
    PURCHASE_RUNTIME_MODE: 'live',
    BOT_POLLING_ENABLED: 'true',
  });
  try {
    assert.equal((await app.inject({ url: '/api/v2/health' })).statusCode, 200);
    assert.equal(calls, 0);
  } finally {
    await app.close();
  }
});
