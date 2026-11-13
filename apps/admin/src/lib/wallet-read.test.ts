import test from 'node:test';
import assert from 'node:assert/strict';
import { createWalletReadGate } from './wallet-read';

test('wallet read gate skips overlapping polls and fences stale responses', () => {
  const gate = createWalletReadGate();
  const first = gate.start(false);
  assert.equal(first, 1);
  assert.equal(gate.start(true), null);
  assert.equal(gate.isCurrent(first!), true);

  const retry = gate.start(false);
  assert.equal(retry, 2);
  assert.equal(gate.isCurrent(first!), false);
  gate.finish(first!);
  const poll = gate.start(true);
  assert.equal(poll, null);
  gate.finish(retry!);
  assert.equal(gate.start(true), 3);
});
