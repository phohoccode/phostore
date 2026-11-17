import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useListQuery, useListUrlSync } from './use-list-query';

test('search commits with page 1; navigation restores search and page without a debounce reset', async () => {
  let query!: ReturnType<typeof useListQuery<{ status: string }>>;
  let renderer!: ReactTestRenderer;
  function Harness() {
    query = useListQuery('original', 4, { status: 'ALL' });
    return null;
  }
  await act(async () => { renderer = create(React.createElement(Harness)); });
  try {
    act(() => query.setSearch('edited'));
    assert.equal(query.debouncedSearch, 'original');
    assert.equal(query.page, 4);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
    assert.equal(query.debouncedSearch, 'edited');
    assert.equal(query.page, 1);
    act(() => query.setSearch('pending'));
    act(() => query.restore('back', 7, { status: 'PAID' }));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
    assert.equal(query.search, 'back');
    assert.equal(query.debouncedSearch, 'back');
    assert.equal(query.page, 7);
    assert.equal(query.filters.status, 'PAID');
  } finally {
    act(() => renderer.unmount());
  }
});

test('URL sync serializes local writes and restores external navigation without writing old state', () => {
  const writes: string[] = [];
  let restores = 0;
  const replace = (url: string) => { writes.push(url); };
  const restore = () => { restores++; };
  function Harness(props: { current: string; next: string }) {
    useListUrlSync({ pathname: '/admin/orders', currentQuery: props.current,
      nextQuery: props.next, replace, restore });
    return null;
  }
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(React.createElement(Harness, { current: '', next: '' })); });
  const update = (current: string, next: string) => act(() => {
    renderer.update(React.createElement(Harness, { current, next }));
  });
  try {
    update('', 'page=2');
    update('', 'page=3');
    assert.deepEqual(writes, ['/admin/orders?page=2']);
    update('page=2', 'page=3');
    assert.deepEqual(writes, ['/admin/orders?page=2', '/admin/orders?page=3']);
    update('page=3', 'page=3');
    assert.equal(restores, 0);
    update('page=8', 'page=3');
    assert.equal(restores, 1);
    assert.equal(writes.length, 2);
    update('page=8', 'page=8');
    assert.equal(writes.length, 2);
  } finally {
    act(() => renderer.unmount());
  }
});
