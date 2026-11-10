import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AdminApiError } from './admin-errors';
import { pollCatalogSyncRun } from './catalog-sync-poll';

test('polls serially and returns only a terminal durable status', async () => {
  const statuses = ['RUNNING', 'RUNNING', 'SUCCEEDED'];
  let inFlight = 0;
  let maxInFlight = 0;
  const progress: string[] = [];
  const result = await pollCatalogSyncRun({
    timeoutMs: 1000,
    intervalMs: 1,
    read: async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight--;
      return { status: statuses.shift()!, pages: progress.length + 1 };
    },
    onProgress: (run) => progress.push(run.status),
    signal: new AbortController().signal,
  });
  assert.equal(result.status, 'SUCCEEDED');
  assert.deepEqual(progress, ['RUNNING', 'RUNNING']);
  assert.equal(maxInFlight, 1);
});

test('backs off transient read errors and still reaches terminal state', async () => {
  let attempts = 0;
  const result = await pollCatalogSyncRun({
    timeoutMs: 1000,
    intervalMs: 1,
    read: async () => {
      if (++attempts < 3) throw new AdminApiError('', 503, 'BACKEND_UNAVAILABLE');
      return { status: 'FAILED' };
    },
    onProgress: () => undefined,
    signal: new AbortController().signal,
  });
  assert.equal(result.status, 'FAILED');
  assert.equal(attempts, 3);
});

test('reports tracking timeout separately from a failed sync result', async () => {
  await assert.rejects(
    pollCatalogSyncRun({
      timeoutMs: 12,
      intervalMs: 1,
      requestTimeoutMs: 3,
      read: async (signal) => {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 50);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(signal.reason);
            },
            { once: true },
          );
        });
        return { status: 'RUNNING' };
      },
      onProgress: () => undefined,
      signal: new AbortController().signal,
    }),
    (error: unknown) => error instanceof AdminApiError && error.code === 'SYNC_TRACKING_STOPPED',
  );
});

test('keeps tracking a healthy job beyond the former 40-read limit', async () => {
  let reads = 0;
  const result = await pollCatalogSyncRun({
    timeoutMs: 2000,
    intervalMs: 1,
    read: async () => ({ status: ++reads > 45 ? 'SUCCEEDED' : 'RUNNING' }),
    onProgress: () => undefined,
    signal: new AbortController().signal,
  });
  assert.equal(reads, 46);
  assert.equal(result.status, 'SUCCEEDED');
});

test('unmount abort cancels the pending read and prevents another request', async () => {
  const controller = new AbortController();
  let reads = 0;
  const pending = pollCatalogSyncRun({
    read: (signal) => {
      reads++;
      return new Promise<{ status: string }>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        controller.abort(new Error('unmounted'));
      });
    },
    onProgress: () => assert.fail('no progress after abort'),
    signal: controller.signal,
  });
  await assert.rejects(pending, /unmounted/);
  assert.equal(reads, 1);
});

test('permission failures stop immediately without retrying', async () => {
  let reads = 0;
  await assert.rejects(
    pollCatalogSyncRun({
      read: async () => {
        reads++;
        throw new AdminApiError('', 401, 'ADMIN_AUTH_REQUIRED');
      },
      onProgress: () => undefined,
      signal: new AbortController().signal,
    }),
    (error: unknown) => error instanceof AdminApiError && error.statusCode === 401,
  );
  assert.equal(reads, 1);
});
