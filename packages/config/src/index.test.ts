import { describe, it, expect } from 'vitest';
import { parseEnv, presenceReport } from './index.js';
describe('configuration', () => {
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
});
