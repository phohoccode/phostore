import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest, NextResponse } from 'next/server';
import { dispatchSettingsMutation } from './admin-bff-settings-mutation';

function ctx(body: unknown, captured: unknown[] = []) {
  const request = new NextRequest('http://localhost:3000/api/admin/settings', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return {
    request,
    path: ['settings'],
    key: 'PATCH:/settings',
    requestId: 'req-settings-test',
    client: {
      updateSettings: async (patch: unknown) => {
        captured.push(patch);
        return { available: true, values: null, updatedAt: null };
      },
    },
    session: { token: 't', subject: 'owner', role: 'OWNER' },
    errorResponse: (status: number, code: string, requestId: string) =>
      NextResponse.json({ error: { code }, requestId }, { status }),
    successResponse: (data: unknown, requestId: string) =>
      NextResponse.json({ data, requestId }, { status: 200 }),
    invalidatePublicCatalogCache: () => {},
  };
}

test('dispatchSettingsMutation forwards 1-30m and off intervals per supplier and rejects invalid values', async () => {
  const captured: unknown[] = [];
  const res1 = await dispatchSettingsMutation(
    ctx(
      {
        salesMaintenance: false,
        catalogSyncIntervalSeconds: 60,
        supplierSyncIntervals: { sumistore: 60 },
      },
      captured,
    ) as never,
  );
  assert.equal(res1?.status, 200);
  assert.equal(captured.length, 1);

  const res2 = await dispatchSettingsMutation(
    ctx({ salesMaintenance: false, supplierSyncIntervals: { canboso: 180, nghienai: 0 } }, captured) as never,
  );
  assert.equal(res2?.status, 200);
  assert.equal(captured.length, 2);

  const invalid = await dispatchSettingsMutation(
    ctx({ salesMaintenance: false, supplierSyncIntervals: { canboso: 999 } }, captured) as never,
  );
  assert.equal(invalid?.status, 400);
  assert.deepEqual(await invalid?.json(), {
    error: { code: 'INVALID_SETTINGS_PATCH' },
    requestId: 'req-settings-test',
  });
});

test('dispatchSettingsMutation validates websiteMaintenance payload', async () => {
  const captured: unknown[] = [];
  const valid = await dispatchSettingsMutation(
    ctx(
      {
        salesMaintenance: false,
        websiteMaintenance: {
          enabled: true,
          title: 'Bảo trì nâng cấp',
          message: 'Hệ thống sẽ mở lại sau ít phút.',
          expectedEndAt: '2026-12-08T18:00:00.000Z',
        },
      },
      captured,
    ) as never,
  );
  assert.equal(valid?.status, 200);
  assert.equal(captured.length, 1);

  const badTitle = await dispatchSettingsMutation(
    ctx(
      {
        salesMaintenance: false,
        websiteMaintenance: { enabled: true, title: 'x'.repeat(121) },
      },
      captured,
    ) as never,
  );
  assert.equal(badTitle?.status, 400);

  const badDate = await dispatchSettingsMutation(
    ctx(
      {
        salesMaintenance: false,
        websiteMaintenance: { enabled: true, expectedEndAt: 'not-a-date' },
      },
      captured,
    ) as never,
  );
  assert.equal(badDate?.status, 400);
});
