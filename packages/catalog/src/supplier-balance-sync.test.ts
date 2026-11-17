import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { SupplierBalanceSync } from './supplier-balance-sync.js';

const db = await isolatedTestDatabase();
after(async () => db.close());
beforeEach(async () => {
  await db.pool.query('DELETE FROM supplier_balance_snapshots; DELETE FROM catalog_sync_runs');
});

test('refreshes every registered supplier balance in one cycle and keeps source identity', async () => {
  const sync = new SupplierBalanceSync(
    db.pool,
    [
      { supplierId: 'sumistore', refresh: async () => 125000 },
      { supplierId: 'canboso', refresh: async () => 250000 },
    ],
    100000,
  );
  const result = await sync.refreshAll();
  assert.deepEqual(result, [
    { supplierId: 'sumistore', status: 'SUCCEEDED', errorCode: null },
    { supplierId: 'canboso', status: 'SUCCEEDED', errorCode: null },
  ]);
  assert.deepEqual(
    (
      await db.pool.query(
        'SELECT source,amount_vnd,supplier_id FROM supplier_balance_snapshots s JOIN catalog_sync_runs r ON r.id=s.sync_run_id ORDER BY source',
      )
    ).rows,
    [
      { source: 'CANBOSO', amount_vnd: '250000', supplier_id: 'canboso' },
      { source: 'SUMISTORE', amount_vnd: '125000', supplier_id: 'sumistore' },
    ],
  );
});

test('a failed source does not prevent another source from refreshing', async () => {
  const sync = new SupplierBalanceSync(
    db.pool,
    [
      { supplierId: 'sumistore', refresh: async () => 0 },
      {
        supplierId: 'canboso',
        refresh: async () => {
          throw new Error('SUPPLIER_HTTP_503');
        },
      },
    ],
    100000,
  );
  const result = await sync.refreshAll();
  assert.deepEqual(result, [
    { supplierId: 'sumistore', status: 'SUCCEEDED', errorCode: null },
    { supplierId: 'canboso', status: 'FAILED', errorCode: 'SUPPLIER_HTTP_503' },
  ]);
  assert.equal(
    (
      await db.pool.query(
        "SELECT count(*)::int AS n FROM supplier_balance_snapshots WHERE source='SUMISTORE'",
      )
    ).rows[0].n,
    1,
  );
  assert.deepEqual(
    (
      await db.pool.query(
        "SELECT supplier_id,status,error_code FROM catalog_sync_runs WHERE kind='BALANCE' ORDER BY supplier_id",
      )
    ).rows,
    [
      { supplier_id: 'canboso', status: 'FAILED', error_code: 'SUPPLIER_HTTP_503' },
      { supplier_id: 'sumistore', status: 'SUCCEEDED', error_code: null },
    ],
  );
});
