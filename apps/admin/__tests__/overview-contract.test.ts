import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveAdminDataProvider } from '../src/lib/admin-data-provider';

function overview(cost: number | null, revenue = 0) {
  return {
    orders: { total: 0, paid: 0, delivered: 0, attention: 0 },
    paidAmountVnd: { live: revenue, test: 9000, unknown: null },
    estimatedSupplierCostVnd: cost,
    estimatedGrossProfitVnd: cost === null ? null : revenue - cost,
    supplierBalance: { supplierBalanceVnd: null, supplierBalanceCheckedAt: null, isLowBalance: null },
    workerState: 'DEGRADED',
    dataUpdatedAt: new Date().toISOString(),
  };
}

test('overview preserves unknown costs, losses, health and configured balance policy', async () => {
  const original = globalThis.fetch;
  try {
    for (const cost of [null, 0, 3000]) {
      const data = overview(cost, 2000);
      globalThis.fetch = async () => new Response(JSON.stringify({ data }));
      const result = await new LiveAdminDataProvider().getOverview();
      assert.equal(result.revenueVnd, 2000);
      assert.equal(result.supplierCostVnd, cost);
      assert.equal(result.grossProfitVnd, cost === null ? null : 2000 - cost);
      assert.equal(result.botHealth, 'DEGRADED');
      assert.equal(result.isLowBalance, null);
      assert.equal(result.dataUpdatedAt, data.dataUpdatedAt);
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('missing overview fields fail instead of displaying successful zero totals', async () => {
  const original = globalThis.fetch;
  try {
    for (const key of ['orders', 'paidAmountVnd', 'estimatedSupplierCostVnd', 'dataUpdatedAt']) {
      const data: Record<string, unknown> = overview(0);
      delete data[key];
      globalThis.fetch = async () => new Response(JSON.stringify({ data }));
      await assert.rejects(new LiveAdminDataProvider().getOverview());
    }
  } finally {
    globalThis.fetch = original;
  }
});
