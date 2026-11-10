import { expect, it } from 'vitest';
import { setTimeout as delay } from 'node:timers/promises';
import {
  createPerformanceTrace,
  currentPerformanceTrace,
  runWithPerformanceTrace,
  beginPerformancePhase,
  measurePerformancePhase,
  performanceSummary,
} from './performance.js';

it('keeps overlapping request metrics separate and preserves original failures/results', async () => {
  const first = createPerformanceTrace('request-first');
  const second = createPerformanceTrace('request-second');
  const privateError = new Error('PRIVATE_PROVIDER_URL_TOKEN');
  await Promise.all([
    runWithPerformanceTrace(first, async () => {
      await expect(
        measurePerformancePhase('dbQuery', async () => {
          await delay(20);
          expect(currentPerformanceTrace()).toBe(first);
          throw privateError;
        }),
      ).rejects.toBe(privateError);
    }),
    runWithPerformanceTrace(second, async () => {
      const value = await measurePerformancePhase('supplierHttp', async () => {
        await delay(5);
        expect(currentPerformanceTrace()).toBe(second);
        return { private: 'PRIVATE_PAYLOAD' };
      });
      expect(value.private).toBe('PRIVATE_PAYLOAD');
    }),
  ]);
  expect(currentPerformanceTrace()).toBeUndefined();
  expect(performanceSummary(first)).toMatchObject({ dbQueryCount: 1, dbQueryFailed: 1 });
  expect(performanceSummary(second)).toMatchObject({ supplierHttpCount: 1, supplierHttpFailed: 0 });
  expect(performanceSummary(first)).not.toHaveProperty('supplierHttpCount');
  expect(JSON.stringify([performanceSummary(first), performanceSummary(second)])).not.toMatch(
    /PRIVATE|TOKEN|PAYLOAD/,
  );
});

it('bounds phases, records one completion and clears inherited context explicitly', () => {
  const trace = createPerformanceTrace('request-bounded');
  runWithPerformanceTrace(trace, () => {
    const finish = beginPerformancePhase('dbAcquire');
    finish(true);
    finish(false);
    expect(performanceSummary(trace)).toMatchObject({ dbAcquireCount: 1, dbAcquireFailed: 0 });
    runWithPerformanceTrace(undefined, () => {
      expect(currentPerformanceTrace()).toBeUndefined();
      beginPerformancePhase('payosHttp')(false);
    });
  });
  expect(trace.phases.size).toBe(1);
  expect(() => createPerformanceTrace('https://private/token')).toThrow('INVALID_TRACE_ID');
});
