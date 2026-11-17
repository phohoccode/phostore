import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useDetailRequest } from './use-detail-request';

test('detail requests fence selection changes, close/reopen, and unmount', () => {
  let requests!: ReturnType<typeof useDetailRequest>;
  let renderer!: ReactTestRenderer;
  function Harness() {
    requests = useDetailRequest();
    return null;
  }
  act(() => {
    renderer = create(React.createElement(Harness));
  });
  try {
    const navigation = new AbortController();
    const linked = requests.begin(navigation.signal);
    navigation.abort();
    assert.equal(linked.signal.aborted, true);
    assert.equal(linked.isCurrent(), false);
    const a = requests.begin();
    const b = requests.begin();
    assert.equal(a.signal.aborted, true);
    assert.equal(a.isCurrent(), false);
    a.finish();
    assert.equal(b.isCurrent(), true);
    requests.cancel();
    assert.equal(b.signal.aborted, true);
    assert.equal(b.isCurrent(), false);
    const reopenedA = requests.begin();
    b.finish();
    assert.equal(reopenedA.isCurrent(), true);
    assert.equal(a.isCurrent(), false);
    act(() => renderer.unmount());
    assert.equal(reopenedA.signal.aborted, true);
    assert.equal(reopenedA.isCurrent(), false);
  } finally {
    act(() => renderer.unmount());
  }
});
