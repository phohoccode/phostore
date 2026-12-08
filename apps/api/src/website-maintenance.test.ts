import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
  DEFAULT_WEBSITE_MAINTENANCE_TITLE,
} from '@sumistore/contracts';
import { createApi } from './server.js';
import { normalizeWebsiteMaintenanceRow } from './admin-settings.js';

test('normalizeWebsiteMaintenanceRow applies safe defaults and truncates/validates fields', () => {
  assert.deepEqual(normalizeWebsiteMaintenanceRow(null), {
    enabled: false,
    title: DEFAULT_WEBSITE_MAINTENANCE_TITLE,
    message: DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
    expectedEndAt: null,
  });

  assert.deepEqual(
    normalizeWebsiteMaintenanceRow({
      enabled: true,
      title: '  Bảo trì nhanh  ',
      message: '  Sẽ mở lại sớm  ',
      expectedEndAt: '2026-12-08T18:00:00.000Z',
    }),
    {
      enabled: true,
      title: 'Bảo trì nhanh',
      message: 'Sẽ mở lại sớm',
      expectedEndAt: '2026-12-08T18:00:00.000Z',
    },
  );

  assert.equal(
    normalizeWebsiteMaintenanceRow({ enabled: true, expectedEndAt: 'not-a-date' }).expectedEndAt,
    null,
  );
});

test('API website maintenance routes: public read, owner-only PATCH, fail-open fallback, and 503 checkout gate', async () => {
  let state = {
    enabled: false,
    title: DEFAULT_WEBSITE_MAINTENANCE_TITLE,
    message: DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
    expectedEndAt: null as string | null,
    updatedAt: '2026-12-08T00:00:00.000Z',
  };
  let simulateReadFailure = false;

  const app = createApi({
    readWebsiteMaintenance: async () => {
      if (simulateReadFailure) throw new Error('DB_TEMP_DOWN');
      return state;
    },
    updateAdminSettings: async (patch) => {
      if (patch.websiteMaintenance) {
        state = {
          enabled: patch.websiteMaintenance.enabled,
          title: patch.websiteMaintenance.title ?? state.title,
          message: patch.websiteMaintenance.message ?? state.message,
          expectedEndAt:
            patch.websiteMaintenance.expectedEndAt !== undefined
              ? patch.websiteMaintenance.expectedEndAt
              : state.expectedEndAt,
          updatedAt: '2026-12-08T01:00:00.000Z',
        };
      }
      return {
        available: true,
        values: {
          integrationMode: 'offline',
          salesMaintenance: patch.salesMaintenance,
          websiteMaintenance: {
            enabled: state.enabled,
            title: state.title,
            message: state.message,
            expectedEndAt: state.expectedEndAt,
          },
          paymentRuntimeMode: 'disabled',
          purchaseRuntimeMode: 'disabled',
          botPollingEnabled: false,
          catalogSyncIntervalSeconds: 600,
          supplierDataMaxAgeSeconds: 300,
        },
        updatedAt: state.updatedAt,
      };
    },
    verifyAdmin: async (request) =>
      request.headers.authorization === 'Bearer owner'
        ? { subject: 'owner', role: 'owner' }
        : request.headers.authorization === 'Bearer admin'
          ? { subject: 'admin', role: 'admin' }
          : null,
  });

  try {
    // 1. Default OFF
    const res1 = await app.inject({ method: 'GET', url: '/api/public/site-maintenance' });
    assert.equal(res1.statusCode, 200);
    assert.equal(res1.json().data.enabled, false);

    // 2. Non-owner rejected with 403
    const forbidden = await app.inject({
      method: 'PATCH',
      url: '/admin/settings',
      headers: { authorization: 'Bearer admin', origin: 'http://localhost:3000' },
      payload: {
        salesMaintenance: false,
        websiteMaintenance: { enabled: true },
      },
    });
    assert.equal(forbidden.statusCode, 403);

    // 3. Invalid payload rejected with 400
    const bad = await app.inject({
      method: 'PATCH',
      url: '/admin/settings',
      headers: { authorization: 'Bearer owner', origin: 'http://localhost:3000' },
      payload: {
        salesMaintenance: false,
        websiteMaintenance: { enabled: true, expectedEndAt: 'bad-iso-date' },
      },
    });
    assert.equal(bad.statusCode, 400);

    // 4. Owner enables website maintenance
    const ok = await app.inject({
      method: 'PATCH',
      url: '/admin/settings',
      headers: { authorization: 'Bearer owner', origin: 'http://localhost:3000' },
      payload: {
        salesMaintenance: false,
        websiteMaintenance: {
          enabled: true,
          title: 'Bảo trì nâng cấp',
          message: 'Quay lại sau 15 phút.',
          expectedEndAt: '2026-12-08T18:00:00.000Z',
        },
      },
    });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().data.values.websiteMaintenance.enabled, true);

    // 5. Public endpoint reflects ON state immediately
    const res2 = await app.inject({ method: 'GET', url: '/api/public/site-maintenance' });
    assert.equal(res2.statusCode, 200);
    assert.equal(res2.json().data.enabled, true);
    assert.equal(res2.json().data.title, 'Bảo trì nâng cấp');

    // 6. Web checkout routes reject immediately with 503 WEBSITE_MAINTENANCE
    const blockedQuote = await app.inject({
      method: 'POST',
      url: '/checkout/quote',
      payload: { items: [] },
    });
    assert.equal(blockedQuote.statusCode, 503);
    assert.equal(blockedQuote.json().error.code, 'WEBSITE_MAINTENANCE');

    const blockedCheckout = await app.inject({
      method: 'POST',
      url: '/checkout',
      payload: {},
    });
    assert.equal(blockedCheckout.statusCode, 503);
    assert.equal(blockedCheckout.json().error.code, 'WEBSITE_MAINTENANCE');

    // 7. Fail-open when DB read fails transiently
    simulateReadFailure = true;
    const failOpen = await app.inject({ method: 'GET', url: '/api/public/site-maintenance' });
    assert.equal(failOpen.statusCode, 200);
    assert.equal(failOpen.json().data.enabled, false);
  } finally {
    await app.close();
  }
});
