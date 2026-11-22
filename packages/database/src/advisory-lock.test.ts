import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { withAdvisoryLock } from './advisory-lock.js';

class FakeClient extends EventEmitter {
  releasedWith: unknown;
  unlockFails = false;
  acquired: boolean | 'error' = true;
  async query(sql: string) {
    if (sql.includes('pg_try_advisory_lock')) {
      if (this.acquired === 'error') throw new Error('ACQUIRE_FAILED');
      return { rows: [{ acquired: this.acquired }] };
    }
    if (this.unlockFails) throw new Error('UNLOCK_FAILED');
    return { rows: [] };
  }
  release(error?: unknown) {
    this.releasedWith = error;
  }
}

function poolFor(client: FakeClient) {
  return { connect: async () => client } as never;
}

test('does not run work when the advisory lock is unavailable', async () => {
  const client = new FakeClient();
  client.acquired = false;
  let workCalled = false;
  const result = await withAdvisoryLock(poolFor(client), 'qa', async () => {
    workCalled = true;
  });
  assert.equal(result.acquired, false);
  assert.equal(workCalled, false);
  assert.equal(client.releasedWith, undefined);
});

test('releases the connection with the acquire error', async () => {
  const client = new FakeClient();
  client.acquired = 'error';
  await assert.rejects(
    withAdvisoryLock(poolFor(client), 'qa', async () => {}),
    /ACQUIRE_FAILED/,
  );
  assert.equal((client.releasedWith as Error).message, 'ACQUIRE_FAILED');
});

test('unlocks after a critical-section exception and preserves the original error', async () => {
  const client = new FakeClient();
  await assert.rejects(
    withAdvisoryLock(poolFor(client), 'qa', async () => {
      throw new Error('WORK_FAILED');
    }),
    /WORK_FAILED/,
  );
  assert.equal(client.releasedWith, undefined);
});

test('surfaces an unlock failure instead of reporting success', async () => {
  const client = new FakeClient();
  client.unlockFails = true;
  await assert.rejects(
    withAdvisoryLock(poolFor(client), 'qa', async () => {}),
    /UNLOCK_FAILED/,
  );
  assert.equal((client.releasedWith as Error).message, 'UNLOCK_FAILED');
});

test('stops later work after the lock connection reports an error', async () => {
  const client = new FakeClient();
  let reachedAfterLoss = false;
  await assert.rejects(
    withAdvisoryLock(poolFor(client), 'qa', async ({ assertHeld }) => {
      client.emit('error', new Error('CONNECTION_LOST'));
      assertHeld();
      reachedAfterLoss = true;
    }),
    /ADVISORY_LOCK_LOST/,
  );
  assert.equal(reachedAfterLoss, false);
});
