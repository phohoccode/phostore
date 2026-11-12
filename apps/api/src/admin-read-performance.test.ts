import test from 'node:test';
import assert from 'node:assert/strict';
import { AdminReadRepository } from './admin-read-model.js';

test('overview starts KPI and supplier wallet reads concurrently', async () => {
  let started = 0;
  let release!: () => void;
  const bothReadsStarted = new Promise<void>((resolve) => {
    release = resolve;
  });
  const waitForBothReads = () =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('overview reads were started sequentially')),
        250,
      );
      void bothReadsStarted.then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  const pool = {
    query: async ({ text }: { text: string }) => {
      started += 1;
      if (started === 2) release();
      await waitForBothReads();
      if (text.includes('supplier_balance_snapshots')) {
        return {
          rows: [
            {
              amount_vnd: '100000',
              checked_at: '2026-11-12T00:00:00.000Z',
              threshold_vnd: '10000',
              is_low: false,
              status: 'SUCCESS',
              error_code: null,
            },
          ],
        };
      }
      return {
        rows: [
          {
            total: '2',
            paid: '1',
            delivered: '1',
            attention: '0',
            test_amount: '0',
            live_amount: '25000',
            estimated_live_cost: '10000',
            unknown_amount: null,
          },
        ],
      };
    },
  };

  const repository = new AdminReadRepository(
    pool as unknown as ConstructorParameters<typeof AdminReadRepository>[0],
    3600,
  );
  const result = await repository.overview({
    from: '2026-11-12T00:00:00.000Z',
    to: '2026-11-13T00:00:00.000Z',
  });

  assert.equal(started, 2);
  assert.equal(result.orders.total, 2);
  assert.equal(result.supplierBalance.supplierBalanceVnd, 100000);
});
