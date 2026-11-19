import test from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { createPaymentRuntime } from './index.js';

const env = {
  PAYMENT_RUNTIME_MODE: 'live' as 'disabled' | 'test' | 'live',
  PAYOS_CLIENT_ID: 'fixture-client',
  PAYOS_API_KEY: 'fixture-api',
  PAYOS_CHECKSUM_KEY: 'fixture-checksum',
  PAYOS_BASE_URL: 'https://provider.example',
  PAYOS_REQUEST_TIMEOUT_MS: 1000,
  PAYOS_MAX_RETRIES: 0,
  PAYMENT_RETURN_URL: 'https://shop.example/return',
  PAYMENT_CANCEL_URL: 'https://shop.example/cancel',
  BOT_TEST_MODE: true,
  BOT_TEST_USER_IDS: '101',
  PAYMENT_LINK_TTL_SECONDS: 900,
  SALES_MAINTENANCE: true,
  LIVE_READ_ONLY_CONSENT: true,
  SUMISTORE_PARTNER_API_KEY: 'fixture-supplier-key',
  SUMISTORE_BASE_URL: 'https://sumistore.me',
  SUMISTORE_REQUEST_TIMEOUT_MS: 1000,
  SUMISTORE_MAX_RETRIES: 0,
  SUMISTORE_MIN_INTERVAL_MS: 0,
};
// Factory initialization must never query a DB or call the provider.
const pool = {} as Pool;
const customer = {
  callbackSecret: 'factory-test-secret-at-least-32-characters',
  maxAgeSeconds: 60,
};

test('factory matrix: disabled/test/live × WEBSITE/TELEGRAM_QR fails closed without fallback', async () => {
  for (const mode of ['disabled', 'test', 'live'] as const) {
    for (const channel of ['WEBSITE', 'TELEGRAM_QR'] as const) {
      const runtime = createPaymentRuntime(
        pool,
        { ...env, PAYMENT_RUNTIME_MODE: mode },
        { channel, customer },
      );
      const enabled = mode === 'live' || (mode === 'test' && channel === 'TELEGRAM_QR');
      assert.equal(runtime.engine.enabled, enabled, `${mode}/${channel}`);
      assert.equal(
        runtime.reason,
        mode === 'disabled'
          ? 'PAYMENT_DISABLED'
          : mode === 'test' && channel === 'WEBSITE'
            ? 'PAYMENT_TEST_CHANNEL_UNSUPPORTED'
            : null,
      );
      assert.equal(
        runtime.engine.publicWebsiteCheckoutEnabled,
        mode === 'live' && channel === 'WEBSITE',
      );
      assert.equal(
        runtime.engine.publicWebsitePaymentEnabled,
        mode === 'live' && channel === 'WEBSITE',
      );
      if (!enabled)
        await assert.rejects(runtime.engine.checkout('unused', '101'), /QR_CHECKOUT_DISABLED/);
    }
  }
});

test('purchase runtime override disables website checkout even when payment remains live', () => {
  const runtime = createPaymentRuntime(
    pool,
    { ...env, PURCHASE_RUNTIME_MODE: 'disabled' },
    { channel: 'WEBSITE', customer },
  );
  assert.equal(runtime.engine.enabled, true);
  assert.equal(runtime.engine.publicWebsiteCheckoutEnabled, false);
  assert.equal(runtime.engine.publicWebsitePaymentEnabled, true);
});

test('live configuration failures disable both channels and TEST still requires an allowlist', () => {
  for (const channel of ['WEBSITE', 'TELEGRAM_QR'] as const) {
    for (const patch of [
      { PAYOS_API_KEY: '' },
      { PAYOS_CHECKSUM_KEY: 'replace_me' },
      { PAYOS_BASE_URL: 'http://provider.example' },
      { PAYMENT_RETURN_URL: '' },
      { PAYMENT_CANCEL_URL: 'http://shop.example/cancel' },
    ]) {
      const runtime = createPaymentRuntime(pool, { ...env, ...patch }, { channel, customer });
      assert.equal(runtime.engine.enabled, false);
      assert.equal(runtime.reason, 'PAYMENT_CONFIGURATION_UNAVAILABLE');
      assert.equal(runtime.engine.paymentMode, 'LIVE');
    }
  }
  assert.throws(
    () =>
      createPaymentRuntime(
        pool,
        { ...env, PAYMENT_RUNTIME_MODE: 'test', BOT_TEST_MODE: false },
        { channel: 'TELEGRAM_QR', customer },
      ),
    /PAYMENT_TEST_GATE_REQUIRED/,
  );
});

test('live factory reports safe names for every missing production prerequisite', () => {
  const runtime = createPaymentRuntime(
    pool,
    {
      ...env,
      PAYOS_API_KEY: '',
      PAYMENT_RETURN_URL: undefined,
      LIVE_READ_ONLY_CONSENT: false,
      SUMISTORE_PARTNER_API_KEY: undefined,
    },
    { channel: 'TELEGRAM_QR', customer },
  );
  assert.equal(runtime.reason, 'PAYMENT_CONFIGURATION_UNAVAILABLE');
  assert.deepEqual(runtime.missing, [
    'PAYOS_API_KEY',
    'PAYMENT_RETURN_URL',
    'LIVE_READ_ONLY_CONSENT',
    'SUMISTORE_PARTNER_API_KEY',
  ]);
  assert.equal(runtime.engine.enabled, false);
});
