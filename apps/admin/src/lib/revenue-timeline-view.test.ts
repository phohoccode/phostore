import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeRevenueTimeline } from './revenue-timeline-view';

test('summarizes selected timeline totals', () => {
  const summary = summarizeRevenueTimeline([
    { time: '01/11', revenue: 10000, cost: 4000, profit: 6000, orders: 1 },
    { time: '02/11', revenue: 5000, cost: 2000, profit: 3000, orders: 1 },
    { time: '03/11', revenue: 0, cost: 0, profit: 0, orders: 0 },
  ]);

  assert.deepEqual(summary, { revenue: 15000, cost: 6000, profit: 9000 });
});

test('keeps cost and profit unknown when one paid bucket lacks cost', () => {
  const summary = summarizeRevenueTimeline([
    { time: '01/11', revenue: 10000, cost: null, profit: null, orders: 1 },
    { time: '02/11', revenue: 5000, cost: 2000, profit: 3000, orders: 1 },
  ]);

  assert.deepEqual(summary, { revenue: 15000, cost: null, profit: null });
});
