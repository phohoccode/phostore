import { describe, it, expect } from 'vitest';
import { parseEnv, presenceReport } from './index.js';
describe('configuration', () => {
  it('customer frontend origin is explicit and never inferred from payment/API URL', () => {
    expect(
      parseEnv({ PAYMENT_RETURN_URL: 'https://api.example.com/return' }).CUSTOMER_WEB_BASE_URL,
    ).toBeUndefined();
    expect(
      parseEnv({
        PAYMENT_RETURN_URL: 'https://api.example.com/return',
        CUSTOMER_WEB_BASE_URL: 'https://shop.example.com',
      }).CUSTOMER_WEB_BASE_URL,
    ).toBe('https://shop.example.com');
  });
  it('runtime modes default disabled and require explicit capabilities', () => {
    const env = parseEnv({});
    expect(env.PAYMENT_RUNTIME_MODE).toBe('disabled');
    expect(env.PURCHASE_RUNTIME_MODE).toBe('disabled');
    expect(
      parseEnv({
        PAYMENT_RUNTIME_MODE: 'test',
        BOT_TEST_MODE: 'true',
        BOT_TEST_USER_IDS: '101',
      }).PAYMENT_RUNTIME_MODE,
    ).toBe('test');
    expect(parseEnv({ PAYMENT_RUNTIME_MODE: 'live' }).PAYMENT_RUNTIME_MODE).toBe('live');
  });
  it('starts with absent provider secrets and fails closed', () => {
    const env = parseEnv({});
    expect(env.BOT_POLLING_ENABLED).toBe(false);
    expect(env.PAYMENT_RUNTIME_MODE).toBe('disabled');
    expect(env.PURCHASE_RUNTIME_MODE).toBe('disabled');
    expect(env.DATABASE_URL).toBeUndefined();
  });
  it('validates runtime mode values strictly', () => {
    expect(
      parseEnv({ PAYMENT_RUNTIME_MODE: 'test', BOT_TEST_MODE: 'true', BOT_TEST_USER_IDS: '101' })
        .PAYMENT_RUNTIME_MODE,
    ).toBe('test');
    expect(() => parseEnv({ PAYMENT_RUNTIME_MODE: 'invalid' })).toThrow();
  });
  it('does not echo secret values in diagnostics', () => {
    const secret = 'not-for-output';
    expect(presenceReport({ PAYOS_API_KEY: secret }).PAYOS_API_KEY).toBe('present');
    expect(JSON.stringify(presenceReport({ PAYOS_API_KEY: secret }))).not.toContain(secret);
  });
  it('accepts blank optional credentials and URLs', () => {
    expect(parseEnv({ PAYOS_WEBHOOK_URL: '', DATABASE_URL: '' }).DATABASE_URL).toBeUndefined();
  });
  it('keeps public Website legal fields in the parsed environment contract', () => {
    const env = parseEnv({
      NEXT_PUBLIC_SITE_OWNER_NAME: 'Owner',
      NEXT_PUBLIC_SITE_TAX_ID: 'TAX-1',
      NEXT_PUBLIC_SITE_CONTACT_ADDRESS: 'Address',
      NEXT_PUBLIC_SITE_CONTACT_EMAIL: 'owner@example.com',
      NEXT_PUBLIC_SITE_CONTACT_PHONE: '+84123456789',
      NEXT_PUBLIC_BCT_VERIFIED: 'true',
      NEXT_PUBLIC_BCT_URL: 'https://online.gov.vn/verify',
    });
    expect(env.NEXT_PUBLIC_SITE_OWNER_NAME).toBe('Owner');
    expect(env.NEXT_PUBLIC_BCT_VERIFIED).toBe(true);
    expect(env.NEXT_PUBLIC_BCT_URL).toBe('https://online.gov.vn/verify');
    expect(parseEnv({ NEXT_PUBLIC_BCT_VERIFIED: '' }).NEXT_PUBLIC_BCT_VERIFIED).toBe(false);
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
    expect(parseEnv({}).CATALOG_SYNC_INTERVAL_SECONDS).toBe(900);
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
      TELEGRAM_BOT_TOKEN: '12345:ISOLATED_CONFIG_ONLY',
      BOT_TEST_MODE: 'true',
      BOT_TEST_USER_IDS: '101,202',
      BOT_CALLBACK_SECRET: 'test-only-at-least-32-characters-secret',
    });
    expect(env.BOT_POLLING_ENABLED).toBe(true);
    expect(
      parseEnv({
        BOT_POLLING_ENABLED: 'true',
        TELEGRAM_BOT_TOKEN: '12345:ISOLATED_CONFIG_ONLY',
        BOT_CALLBACK_SECRET: 'live-secret-at-least-32-characters',
      }).BOT_TEST_MODE,
    ).toBe(false);
  });
});
