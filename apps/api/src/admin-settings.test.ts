import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from '@sumistore/config';
import { isolatedTestDatabase } from '@sumistore/database';
import { createAdminSettingsStore } from './admin-settings.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('settings store persists catalog interval and returns scheduler state', async () => {
  const subject = 'settings-owner';
  await db.pool.query("INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER')", [subject]);
  const store = createAdminSettingsStore(db.pool, parseEnv({ APP_ENV: 'test' }));
  const before = await store.read();
  assert.equal(before.values?.catalogSyncIntervalSeconds, 900);
  const after = await store.update(
    { salesMaintenance: false, catalogSyncIntervalSeconds: 600 },
    subject,
  );
  assert.equal(after.values?.catalogSyncIntervalSeconds, 600);
  assert.equal(
    (
      await db.pool.query(
        "SELECT value->>'seconds' AS seconds FROM settings WHERE key='catalog_sync_interval_seconds'",
      )
    ).rows[0].seconds,
    '600',
  );
});

test('settings store rejects non-owner writes', async () => {
  const store = createAdminSettingsStore(db.pool, parseEnv({ APP_ENV: 'test' }));
  await assert.rejects(
    store.update({ salesMaintenance: true, catalogSyncIntervalSeconds: 300 }, 'not-owner'),
    /ADMIN_OWNER_REQUIRED/,
  );
});
