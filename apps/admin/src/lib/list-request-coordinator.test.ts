import assert from 'node:assert/strict';
import test from 'node:test';
import { createListRequestCoordinator } from './list-request-coordinator';

test('new list request aborts and fences the previous request', () => {
  const coordinator = createListRequestCoordinator();
  const first = coordinator.begin();
  const second = coordinator.begin();
  assert.equal(first.controller.signal.aborted, true);
  assert.equal(coordinator.isCurrent(first.id, first.controller), false);
  assert.equal(coordinator.isCurrent(second.id, second.controller), true);
  coordinator.finish(second.id, second.controller);
  assert.equal(coordinator.isCurrent(second.id, second.controller), false);
});

test('abort invalidates a request even when its promise resolves later', () => {
  const coordinator = createListRequestCoordinator();
  const request = coordinator.begin();
  coordinator.abort();
  assert.equal(request.controller.signal.aborted, true);
  assert.equal(coordinator.isCurrent(request.id, request.controller), false);
});
