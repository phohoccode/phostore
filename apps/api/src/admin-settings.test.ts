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

test('settings store persists admin switches and falls back to env when no override exists', async () => {
  const subject = 'settings-switch-owner';
  await db.pool.query("INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER')", [subject]);
  const env = parseEnv({
    APP_ENV: 'test',
    PAYMENT_RUNTIME_MODE: 'live',
    PURCHASE_RUNTIME_MODE: 'live',
    SUMISTORE_PARTNER_API_KEY: 'test-key',
    BOT_POLLING_ENABLED: 'true',
    TELEGRAM_UPDATE_MODE: 'polling',
    TELEGRAM_BOT_TOKEN: 'test-token',
    BOT_CALLBACK_SECRET: 'a'.repeat(32),
  });
  const store = createAdminSettingsStore(db.pool, env);
  const initial = await store.read();
  assert.equal(initial.values?.paymentRuntimeMode, 'live');
  assert.equal(initial.values?.purchaseRuntimeMode, 'live');
  assert.equal(initial.values?.botPollingEnabled, true);
  const updated = await store.update(
    {
      salesMaintenance: false,
      paymentEnabled: false,
      purchaseEnabled: false,
      botPollingEnabled: false,
    },
    subject,
  );
  assert.equal(updated.values?.paymentRuntimeMode, 'disabled');
  assert.equal(updated.values?.purchaseRuntimeMode, 'disabled');
  assert.equal(updated.values?.botPollingEnabled, false);
  const rows = await db.pool.query(
    "SELECT key,value->>'enabled' AS enabled FROM settings WHERE key IN ('payment_runtime_enabled','purchase_runtime_enabled','bot_polling_enabled') ORDER BY key",
  );
  assert.deepEqual(rows.rows, [
    { key: 'bot_polling_enabled', enabled: 'false' },
    { key: 'payment_runtime_enabled', enabled: 'false' },
    { key: 'purchase_runtime_enabled', enabled: 'false' },
  ]);
});

test('malformed boolean overrides fall back to env defaults', async () => {
  await db.pool.query(
    "DELETE FROM settings WHERE key IN ('payment_runtime_enabled','bot_polling_enabled')",
  );
  await db.pool.query(
    "INSERT INTO settings(key,value) VALUES ('payment_runtime_enabled', '{\"enabled\":\"false\"}'::jsonb), ('bot_polling_enabled', '{\"enabled\":null}'::jsonb)",
  );
  const env = parseEnv({
    APP_ENV: 'test',
    PAYMENT_RUNTIME_MODE: 'live',
    BOT_POLLING_ENABLED: 'true',
    TELEGRAM_UPDATE_MODE: 'polling',
    TELEGRAM_BOT_TOKEN: 'test-token',
    BOT_CALLBACK_SECRET: 'a'.repeat(32),
  });
  const store = createAdminSettingsStore(db.pool, env);
  const settings = await store.read();
  assert.equal(settings.values?.paymentRuntimeMode, 'live');
  assert.equal(settings.values?.botPollingEnabled, true);
});

test('settings store rejects non-owner writes', async () => {
  const store = createAdminSettingsStore(db.pool, parseEnv({ APP_ENV: 'test' }));
  await assert.rejects(
    store.update({ salesMaintenance: true, catalogSyncIntervalSeconds: 300 }, 'not-owner'),
    /ADMIN_OWNER_REQUIRED/,
  );
});

test('settings store persists per-supplier sync intervals (1-30m / off) and exposes supplier schedulers', async () => {
  const subject = 'settings-supplier-intervals-owner';
  await db.pool.query("INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER')", [subject]);
  await db.pool.query(
    `INSERT INTO supplier_read_state(supplier_id, endpoint, fetched_at, last_attempt_at, error_code)
     VALUES ('nghienai', 'products', clock_timestamp(), clock_timestamp(), NULL)
     ON CONFLICT(supplier_id, endpoint) DO UPDATE SET fetched_at=excluded.fetched_at, last_attempt_at=excluded.last_attempt_at, error_code=NULL`,
  );
  const store = createAdminSettingsStore(db.pool, parseEnv({ APP_ENV: 'test' }));
  const updated = await store.update(
    {
      salesMaintenance: false,
      supplierSyncIntervals: { sumistore: 60, canboso: 300, vuavia: 1800, nghienai: 0 },
    },
    subject,
  );
  assert.equal(updated.values?.catalogSyncIntervalSeconds, 60);
  assert.deepEqual(updated.values?.supplierSyncIntervals, {
    sumistore: 60,
    canboso: 300,
    vuavia: 1800,
    nghienai: 0,
  });
  assert.equal(updated.values?.supplierSchedulers?.nghienai?.status, 'DISABLED');
  assert.equal(updated.values?.supplierSchedulers?.nghienai?.lastRunStatus, 'SUCCEEDED');
  assert.equal(updated.values?.supplierSchedulers?.canboso?.intervalSeconds, 300);
});

test('settings store persists website_maintenance config and invalidates public maintenance cache immediately', async () => {
  const subject = 'settings-website-maint-owner';
  await db.pool.query("INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER')", [subject]);
  const store = createAdminSettingsStore(db.pool, parseEnv({ APP_ENV: 'test' }));

  const beforePublic = await store.readPublicWebsiteMaintenance();
  assert.equal(beforePublic.enabled, false);

  const enabled = await store.update(
    {
      salesMaintenance: false,
      websiteMaintenance: {
        enabled: true,
        title: 'Nâng cấp định kỳ',
        message: 'Hệ thống đang cập nhật phiên bản mới.',
        expectedEndAt: '2026-12-08T18:00:00.000Z',
      },
    },
    subject,
  );
  assert.equal(enabled.values?.websiteMaintenance?.enabled, true);
  assert.equal(enabled.values?.websiteMaintenance?.title, 'Nâng cấp định kỳ');
  assert.equal(
    enabled.values?.websiteMaintenance?.expectedEndAt,
    '2026-12-08T18:00:00.000Z',
  );

  // Public reader must reflect update immediately (cache invalidated on write)
  const afterEnable = await store.readPublicWebsiteMaintenance();
  assert.equal(afterEnable.enabled, true);
  assert.equal(afterEnable.title, 'Nâng cấp định kỳ');

  await store.update(
    {
      salesMaintenance: false,
      websiteMaintenance: {
        enabled: false,
        title: 'Nâng cấp định kỳ',
        message: 'Hệ thống đang cập nhật phiên bản mới.',
        expectedEndAt: null,
      },
    },
    subject,
  );
  const afterDisable = await store.readPublicWebsiteMaintenance();
  assert.equal(afterDisable.enabled, false);
  assert.equal(afterDisable.expectedEndAt, null);
});
