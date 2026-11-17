import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';
import { executeResolutionMutation } from './order-resolution-actions';

const resolution = {
  orderId: 'order-1',
  revision: 7,
} as AdminOrderResolutionDto;

test('resolution mutation sends the current revision and reports success', async () => {
  let received: unknown;
  let updated = false;
  const result = await executeResolutionMutation({
    provider: {
      updateOrderResolution: async (_id, _action, input) => {
        received = input;
        return resolution;
      },
    },
    resolution,
    action: 'REVIEW',
    onSuccess: async () => {
      updated = true;
    },
    onError: async () => assert.fail('unexpected mutation error'),
  });

  assert.equal(result, true);
  assert.deepEqual(received, { revision: 7 });
  assert.equal(updated, true);
});

test('resolution mutation does not call the provider without a revision', async () => {
  let called = false;
  const result = await executeResolutionMutation({
    provider: {
      updateOrderResolution: async () => {
        called = true;
        return resolution;
      },
    },
    resolution: { ...resolution, revision: null },
    action: 'REVIEW',
    onSuccess: async () => undefined,
    onError: async () => undefined,
  });

  assert.equal(result, false);
  assert.equal(called, false);
});

test('resolution mutation preserves form state path by forwarding errors', async () => {
  const expected = new Error('conflict');
  let received: unknown;
  const result = await executeResolutionMutation({
    provider: {
      updateOrderResolution: async () => {
        throw expected;
      },
    },
    resolution,
    action: 'REJECTED',
    input: { reason: 'reason' },
    onSuccess: async () => undefined,
    onError: async (error) => {
      received = error;
    },
  });

  assert.equal(result, false);
  assert.equal(received, expected);
});
