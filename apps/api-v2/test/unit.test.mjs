import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { parseApiV2Config } from '../dist/common/config/config.js';
import { createV2Logger, NestV2Logger } from '../dist/common/logging/logger.js';
import { HttpShapeValidationPipe, ZodValidationPipe } from '../dist/common/pipes/validation.js';
import { errorEnvelope } from '../dist/common/filters/http-errors.js';
import { z } from 'zod';

test('V2 config is independent of V1 feature flags and validates without leaking values', () => {
  const config = parseApiV2Config({
    PAYMENT_RUNTIME_MODE: 'live',
    PURCHASE_RUNTIME_MODE: 'live',
    TELEGRAM_BOT_TOKEN: 'fixture-secret',
  });
  assert.equal(config.API_V2_PORT, 3002);
  assert.equal(config.API_V2_HOST, '127.0.0.1');
  assert.equal(parseApiV2Config({ DATABASE_URL: '' }).DATABASE_URL, undefined);
  assert.equal(config.PAYMENT_RUNTIME_MODE, undefined);
  assert.equal(config.TELEGRAM_BOT_TOKEN, undefined);
  assert(Object.isFrozen(config));
  for (const input of [
    { API_V2_PORT: '0' },
    { API_V2_PORT: '3001x' },
    { API_V2_DB_POOL_MAX: '100' },
    { API_V2_HOST: 'attacker.invalid' },
    { API_V2_DB_TIMEOUT_MS: '0' },
    { API_V2_RATE_LIMIT_MAX: '0' },
    { API_V2_STOCK_MAX_AGE_SECONDS: '0' },
    { API_V2_LOW_BALANCE_THRESHOLD_VND: '1.5' },
    { API_V2_SUPABASE_URL: 'https://attacker.invalid' },
    { API_V2_SUPABASE_URL: 'https://synthetic.supabase.co.evil.test' },
    { API_V2_SUPABASE_URL: 'https://synthetic.supabase.co/path' },
    { API_V2_SUPABASE_URL: 'https://user:fixture-secret@synthetic.supabase.co' },
    { API_V2_SUPABASE_ANON_KEY: 'fixture-secret with spaces' },
    { API_V2_ADMIN_SUBJECT_ALLOWLIST: 'not-a-user-id' },
    { API_V2_ADMIN_WRITES_ENABLED: 'yes' },
    { API_V2_ADMIN_WRITES_ENABLED: 'true' },
    { API_V2_CHECKOUT_ENABLED: 'true' },
    { API_V2_CHECKOUT_ENABLED: 'yes' },
    { API_V2_CHECKOUT_QUOTE_SECRET: 'too-short' },
    { API_V2_PAYMENT_ENABLED: 'true' },
    { API_V2_FULFILLMENT_ENABLED: 'true' },
    { API_V2_FULFILLMENT_LIVE_ENABLED: 'true' },
    { API_V2_FULFILLMENT_ENCRYPTION_KEY: 'invalid-base64-key' },
    { API_V2_FULFILLMENT_KEY_VERSION: '../bad' },
    { API_V2_PAYMENT_LIVE_ENABLED: 'true' },
    { API_V2_PAYMENT_WEBHOOK_SECRET: 'too-short' },
    { API_V2_PAYOS_CLIENT_ID: 'bad client id' },
    { API_V2_ADMIN_WRITE_DATABASE_URL: 'postgresql://private:fixture-secret@remote.example/db' },
    { DATABASE_URL: 'postgresql://private:fixture-secret@remote.example/db' },
    { APP_ENV: 'production', DATABASE_URL: 'postgresql://u:fixture-secret@127.0.0.1/db' },
  ])
    assert.throws(
      () => parseApiV2Config(input),
      (error) => error.message === 'API_V2_CONFIG_INVALID',
    );
  assert.equal(
    parseApiV2Config({
      APP_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db.example.com/db?sslmode=verify-full',
    }).APP_ENV,
    'production',
  );
});

test('safe errors, explicit schema validation and Nest/Pino redaction never echo input', () => {
  const pipe = new ZodValidationPipe(z.object({}).strict());
  assert.deepEqual(pipe.transform({}), {});
  assert.throws(
    () => pipe.transform({ token: 'fixture-secret' }),
    (error) => !error.message.includes('fixture-secret'),
  );
  const shape = new HttpShapeValidationPipe();
  assert.throws(() => shape.transform(['bad'], { type: 'query' }));
  assert.equal(shape.transform(undefined, { type: 'body' }), undefined);
  for (const status of [400, 401, 403, 404, 405, 413, 415, 429, 500, 503])
    assert(errorEnvelope(status, 'safe-id').error.code);
  let output = '';
  const destination = new Writable({
    write(chunk, _encoding, done) {
      output += chunk;
      done();
    },
  });
  const logger = createV2Logger(parseApiV2Config({ API_V2_LOG_LEVEL: 'debug' }), destination);
  const nest = new NestV2Logger(logger);
  nest.error(new Error('fixture-secret postgres://private'));
  nest.log({ token: 'fixture-secret' });
  nest.warn('fixture-secret');
  logger.info({
    password: 'fixture-secret',
    req: { headers: { authorization: 'Bearer fixture-secret' } },
    ciphertext: 'fixture-secret',
    event: 'redaction.test',
    API_V2_CHECKOUT_DATABASE_URL: 'fixture-secret',
    API_V2_CHECKOUT_QUOTE_SECRET: 'fixture-secret',
    quoteToken: 'fixture-secret',
    idempotencyKey: 'fixture-secret',
    API_V2_PAYMENT_DATABASE_URL: 'fixture-secret',
    API_V2_PAYMENT_WEBHOOK_SECRET: 'fixture-secret',
    API_V2_PAYOS_CLIENT_ID: 'fixture-secret',
    API_V2_FULFILLMENT_DATABASE_URL: 'fixture-secret',
    API_V2_FULFILLMENT_EVIDENCE_SECRET: 'fixture-secret',
    API_V2_FULFILLMENT_ENCRYPTION_KEY: 'fixture-secret',
    deliveryItems: ['fixture-secret'],
    dispatchToken: 'fixture-secret',
  });
  assert.doesNotMatch(output, /fixture-secret|postgres:\/\/|Bearer/);
  assert.match(output, /api-v2/);
  assert.match(output, /REDACTED/);
});
