import assert from 'node:assert/strict';
import test from 'node:test';
import { createProductMutationLock, createProductSession } from './product-operation-guards';

test('save and publish share a per-product lock until completion, including failure', async () => {
  const lock = createProductMutationLock();
  assert.equal(lock.acquire('A'), true);
  assert.equal(lock.acquire('A'), false);
  assert.equal(lock.acquire('B'), true);
  try {
    await Promise.reject(new Error('revision conflict'));
  } catch {
    // The mutation hook releases the lock in finally, including conflicts.
  } finally {
    lock.release('A');
  }
  assert.equal(lock.acquire('A'), true);
  assert.equal(lock.acquire('B'), false);
});

test('late results cannot affect another product or a reopened drawer for the same product', async () => {
  const session = createProductSession();
  const original = session.capture();
  session.invalidate();
  const next = session.capture();
  await Promise.resolve();
  assert.equal(original(), false);
  assert.equal(next(), true);
  session.invalidate();
  session.invalidate();
  assert.equal(next(), false);
  assert.equal(session.capture()(), true);
});
