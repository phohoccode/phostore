import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';

test('Admin readiness distinguishes upstream/config/DB readiness without exposing secrets', async () => {
  const db = await isolatedTestDatabase();
  const previous = { ...process.env },
    oldFetch = globalThis.fetch;
  try {
    const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!);
    url.searchParams.set('options', `-c search_path=${db.schema},public`);
    Object.assign(process.env, {
      APP_ENV: 'test',
      NODE_ENV: 'test',
      DATABASE_URL: url.toString(),
      ADMIN_API_ORIGIN: 'http://api:3001',
      SUPABASE_URL: 'https://audit.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'isolated-key',
      ADMIN_SESSION_ENCRYPTION_KEY_BASE64: Buffer.alloc(32, 51).toString('base64'),
      CUSTOMER_WEB_BASE_URL: 'http://localhost:3000',
    });
    delete process.env.FULFILLMENT_KEYRING_FILE;
    delete process.env.FULFILLMENT_ENCRYPTION_KEY_BASE64;
    const { adminReadiness } = await import('../src/lib/server/readiness');
    globalThis.fetch = async () => Response.json({ status: 'ready' });
    const ok = await adminReadiness();
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), {
      status: 'ready',
      service: 'admin',
      capabilities: { p10Zip: 'DISABLED' },
    });
    globalThis.fetch = async () => Response.json({ status: 'not_ready' }, { status: 503 });
    assert.equal((await adminReadiness()).status, 503);
    globalThis.fetch = async () => Response.json({ status: 'ready' });
    process.env.CUSTOMER_WEB_BASE_URL = 'not-an-origin';
    assert.equal((await adminReadiness()).status, 503);
    process.env.CUSTOMER_WEB_BASE_URL = 'http://localhost:3000';
    process.env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64 = 'bad';
    assert.equal((await adminReadiness()).status, 503);
  } finally {
    globalThis.fetch = oldFetch;
    process.env = previous;
    await db.close();
  }
});
