import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequestFence, isAbortError } from './admin-request';

test('request fence accepts only the newest request', () => {
  const fence = createRequestFence();
  const first = fence.next();
  const second = fence.next();
  assert.equal(fence.isCurrent(first), false);
  assert.equal(fence.isCurrent(second), true);
});

test('abort errors are recognized without hiding ordinary errors', () => {
  assert.equal(isAbortError(Object.assign(new Error('cancelled'), { name: 'AbortError' })), true);
  assert.equal(isAbortError(new Error('failed')), false);
});
