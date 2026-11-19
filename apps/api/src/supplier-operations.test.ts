import test from 'node:test';
import assert from 'node:assert/strict';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository, SupplierOperationsRegistry } from '@sumistore/catalog';
import type { CatalogSupplierSyncResult, SupplierSalesControlDto } from '@sumistore/contracts';
import { createApi } from './server.js';

test('fourth supplier dispatches health/sync/sales by capability, with no legacy fallback', async () => {
  const db = await isolatedTestDatabase();
  await db.pool.query(
    "INSERT INTO suppliers(id,display_name,status) VALUES('fourth','Fourth','DISABLED'),('readonly','Read only','DISABLED'),('unwired','Unwired','DISABLED')",
  );
  const repository = new CatalogRepository(db.pool, {
    minMarginBps: 1000,
    maxAgeSeconds: 3600,
    lowBalanceVnd: 10000,
  });
  const calls: unknown[] = [];
  const status: SupplierSalesControlDto = {
    supplierId: 'fourth',
    enabled: false,
    runtimePurchaseEnabled: false,
    supplierStatus: 'DISABLED',
    purchaseControlEnabled: false,
    eligibleOfferCount: 0,
    enabledOfferCount: 0,
    publishedEligibleCount: 0,
    checkedAt: new Date().toISOString(),
    blockers: [],
  };
  let result: CatalogSupplierSyncResult = {
    supplierId: 'fourth',
    mode: 'SNAPSHOT',
    snapshot: {
      supplier_id: 'fourth',
      fetched_at: new Date().toISOString(),
      last_attempt_at: null,
      is_stale: false,
      error_code: null,
      data: { items: [] },
    },
  };
  const operations = new SupplierOperationsRegistry()
    .register('fourth', {
      health: async () => ({
        supplierId: 'fourth',
        configured: true,
        freshness: 'FRESH',
        fetchedAt: null,
        lastAttemptAt: null,
        refreshAvailableAt: null,
        errorCode: null,
      }),
      sync: async (actor) => {
        calls.push(['sync', actor]);
        return result;
      },
      sales: {
        requiresOwnerApproval: true,
        status: async () => status,
        enable: async (actor, approval) => {
          calls.push(['enable', actor, approval]);
          return { ...status, enabled: true };
        },
        disable: async (actor) => {
          calls.push(['disable', actor]);
          return status;
        },
      },
    })
    .register('readonly', {
      health: async () => ({
        supplierId: 'readonly',
        configured: true,
        freshness: 'UNKNOWN',
        fetchedAt: null,
        lastAttemptAt: null,
        refreshAvailableAt: null,
        errorCode: null,
      }),
    });
  const app = createApi({
    logger: pino({ level: 'silent' }),
    catalog: { repository, supplierOperations: operations },
    verifyAdmin: async (req) =>
      req.headers.authorization === 'Bearer owner'
        ? { subject: 'fourth-owner', role: 'owner' }
        : req.headers.authorization === 'Bearer admin'
          ? { subject: 'fourth-admin', role: 'admin' }
          : null,
  });
  const owner = { authorization: 'Bearer owner' },
    admin = { authorization: 'Bearer admin' };
  const post = (
    id: string,
    operation: string,
    payload: unknown = {},
    headers: Record<string, string> = owner,
  ) =>
    app.inject({
      method: 'POST',
      url: `/admin/catalog/suppliers/${id}/${operation}`,
      headers: { ...headers, 'content-type': 'application/json' },
      payload: JSON.stringify(payload),
    });
  try {
    assert.equal(
      (await app.inject({ url: '/admin/catalog/suppliers/fourth/health' })).statusCode,
      401,
    );
    assert.equal((await post('fourth', 'sync', {}, {})).statusCode, 401);
    const health = await app.inject({
      url: '/admin/catalog/suppliers/fourth/health',
      headers: admin,
    });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().data.supplierId, 'fourth');
    assert.equal(health.json().data.sales.supplierId, 'fourth');
    assert.equal(health.headers['cache-control'], 'no-store');
    const sync = await post('fourth', 'sync', {}, admin);
    assert.equal(sync.statusCode, 200);
    assert.equal(sync.json().data.snapshot.supplier_id, 'fourth');
    assert.deepEqual(calls.pop(), ['sync', 'fourth-admin']);
    result = { supplierId: 'fourth', mode: 'RUN', id: 'fourth-run', status: 'RUNNING' };
    assert.equal((await post('fourth', 'sync')).statusCode, 202);
    calls.length = 0;
    assert.equal((await post('fourth', 'sales', { action: 'enable' }, admin)).statusCode, 403);
    assert.equal(
      (await post('fourth', 'sales', { action: 'disable', approval: {} })).statusCode,
      400,
    );
    assert.equal(
      (await post('fourth', 'sales', { action: 'disable', unexpected: true })).statusCode,
      400,
    );
    const approval = { ticket: 'fourth-source-approval' };
    assert.equal((await post('fourth', 'sales', { action: 'enable', approval })).statusCode, 200);
    assert.deepEqual(calls.pop(), ['enable', 'fourth-owner', approval]);
    assert.equal((await post('fourth', 'sales', { action: 'disable' }, admin)).statusCode, 200);
    assert.deepEqual(calls.pop(), ['disable', 'fourth-admin']);
    for (const [id, operation, code] of [
      ['readonly', 'sync', 'SUPPLIER_SYNC_UNAVAILABLE'],
      ['readonly', 'sales', 'SUPPLIER_SALES_CONTROL_UNAVAILABLE'],
      ['unwired', 'sync', 'SUPPLIER_SYNC_UNAVAILABLE'],
      ['unwired', 'sales', 'SUPPLIER_SALES_CONTROL_UNAVAILABLE'],
    ]) {
      const response = await post(
        id!,
        operation!,
        operation === 'sales' ? { action: 'disable' } : {},
      );
      assert.equal(response.statusCode, 503);
      assert.equal(response.json().error.code, code);
    }
    const noHealth = await app.inject({
      url: '/admin/catalog/suppliers/unwired/health',
      headers: owner,
    });
    assert.equal(noHealth.statusCode, 503);
    assert.equal(noHealth.json().error.code, 'SUPPLIER_HEALTH_UNAVAILABLE');
    assert.equal((await post('unknown', 'sync')).statusCode, 400);
    for (const payload of [[], null, { supplierId: 'sumistore' }])
      assert.equal((await post('fourth', 'sync', payload)).statusCode, 400);
    assert.equal(
      (await post('fourth', 'sync', {}, { ...owner, origin: 'https://evil.test' })).statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          url: '/admin/catalog/suppliers/fourth/health?extra=true',
          headers: owner,
        })
      ).statusCode,
      400,
    );
    result = { supplierId: 'sumistore', mode: 'RUN', id: 'wrong', status: 'RUNNING' };
    const mismatch = await post('fourth', 'sync');
    assert.equal(mismatch.statusCode, 503);
    assert.equal(mismatch.json().error.code, 'SUPPLIER_OPERATION_IDENTITY_MISMATCH');
    assert.equal(
      (await db.pool.query('SELECT count(*)::int n FROM catalog_sync_runs')).rows[0].n,
      0,
    );
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM payment_intents')).rows[0].n, 0);
  } finally {
    await app.close();
    await db.close();
  }
});
