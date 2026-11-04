import { describe, it, expect } from 'vitest';
import { parseEnv, presenceReport } from './index.js';
describe('configuration', () => {
  it('P04 defaults OFF, blocks live QR irrespective of other flags and requires test allowlist', () => {
    const env = parseEnv({});
    expect(env.PAYOS_LIVE_ENABLED).toBe(false);
    expect(env.BOT_QR_CHECKOUT_ENABLED).toBe(false);
    expect(env.PAYMENT_TEST_MODE).toBe(false);
    expect(() => parseEnv({ PAYOS_LIVE_ENABLED: 'true' })).toThrow(/PLATFORM_COMPLIANCE_BLOCKED/);
    expect(() => parseEnv({ BOT_QR_CHECKOUT_ENABLED: 'true' })).toThrow(/test/);
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        BOT_QR_CHECKOUT_ENABLED: 'true',
        PAYMENT_TEST_MODE: 'true',
        BOT_TEST_MODE: 'true',
        BOT_TEST_USER_IDS: '101',
      }),
    ).toThrow(/NOT_ALLOWED_IN_PRODUCTION/);
    expect(
      parseEnv({
        BOT_QR_CHECKOUT_ENABLED: 'true',
        PAYMENT_TEST_MODE: 'true',
        BOT_TEST_MODE: 'true',
        BOT_TEST_USER_IDS: '101',
      }).BOT_QR_CHECKOUT_ENABLED,
    ).toBe(true);
  });
  it('starts with absent provider secrets and fails closed', () => {
    const env = parseEnv({});
    expect(env.BOT_POLLING_ENABLED).toBe(false);
    expect(env.SALES_ENABLED).toBe(false);
    expect(env.LIVE_PURCHASE_ENABLED).toBe(false);
    expect(env.DATABASE_URL).toBeUndefined();
  });
  it('parses booleans strictly and never makes false truthy', () => {
    expect(parseEnv({ SALES_ENABLED: 'false' }).SALES_ENABLED).toBe(false);
    expect(() => parseEnv({ SALES_ENABLED: 'yes' })).toThrow();
    expect(() => parseEnv({ LIVE_PURCHASE_ENABLED: 'true' })).toThrow(/P01/);
  });
  it('does not echo secret values in diagnostics', () => {
    const secret = 'not-for-output';
    expect(presenceReport({ PAYOS_API_KEY: secret }).PAYOS_API_KEY).toBe('present');
    expect(JSON.stringify(presenceReport({ PAYOS_API_KEY: secret }))).not.toContain(secret);
  });
  it('accepts blank optional credentials and URLs', () => {
    expect(parseEnv({ PAYOS_WEBHOOK_URL: '', DATABASE_URL: '' }).DATABASE_URL).toBeUndefined();
  });
  it('requires Supabase variables to be Auth project origins', () => {
    expect(() => parseEnv({ SUPABASE_URL: 'https://project.supabase.co/rest/v1' })).toThrow(
      /Auth project origin/,
    );
    expect(
      parseEnv({
        SUPABASE_URL: 'https://project.supabase.co',
        NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co/',
      }).SUPABASE_URL,
    ).toBe('https://project.supabase.co');
  });
  it('validates the opt-in OWNER bootstrap contract', () => {
    const env = parseEnv({
      ADMIN_BOOTSTRAP_ENABLED: 'true',
      ADMIN_BOOTSTRAP_EMAIL: 'owner@example.com',
      ADMIN_BOOTSTRAP_PASSWORD: 'Strong-Owner-Password-123!',
      ADMIN_BOOTSTRAP_INSTANCE_ID: 'local-owner-bootstrap',
      DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/sumistore',
      SUPABASE_URL: 'https://project.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-secret',
    });
    expect(env.ADMIN_BOOTSTRAP_ENABLED).toBe(true);
    expect(() =>
      parseEnv({
        ADMIN_BOOTSTRAP_ENABLED: 'true',
        ADMIN_BOOTSTRAP_EMAIL: 'owner@example.com',
        ADMIN_BOOTSTRAP_PASSWORD: 'short',
        ADMIN_BOOTSTRAP_INSTANCE_ID: 'local-owner-bootstrap',
        DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/sumistore',
        SUPABASE_URL: 'https://example.supabase.co',
      }),
    ).toThrow();
  });
  it('bounds sync rate, pagination and scheduler configuration', () => {
    expect(parseEnv({}).CATALOG_SYNC_INTERVAL_SECONDS).toBe(0);
    for (const input of [
      { SUMISTORE_MAX_RETRIES: '6' },
      { CATALOG_SYNC_BATCH_SIZE: '101' },
      { CATALOG_SYNC_MAX_PAGES: '0' },
      { CATALOG_SYNC_INTERVAL_SECONDS: '30' },
      { SUMISTORE_MIN_INTERVAL_MS: '0' },
    ])
      expect(() => parseEnv(input)).toThrow();
    expect(parseEnv({ CATALOG_SYNC_INTERVAL_SECONDS: '300' }).CATALOG_SYNC_INTERVAL_SECONDS).toBe(
      300,
    );
  });
  it('keeps P03 polling opt-in and rejects unsafe allowlist/secret/limits', () => {
    expect(parseEnv({}).BOT_TEST_MODE).toBe(false);
    for (const input of [
      { BOT_POLLING_ENABLED: 'true' },
      { BOT_TEST_USER_IDS: '101,abc' },
      { BOT_RATE_LIMIT_PER_MINUTE: '0' },
      { BOT_CATALOG_PAGE_SIZE: '21' },
      { SUPPLIER_DATA_MAX_AGE_SECONDS: '0' },
    ])
      expect(() => parseEnv(input)).toThrow();
    const env = parseEnv({
      BOT_POLLING_ENABLED: 'true',
      BOT_TEST_MODE: 'true',
      BOT_TEST_USER_IDS: '101,202',
      BOT_CALLBACK_SECRET: 'test-only-at-least-32-characters-secret',
    });
    expect(env.BOT_POLLING_ENABLED).toBe(true);
  });
});
