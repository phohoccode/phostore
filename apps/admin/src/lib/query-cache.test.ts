import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryQueryCache, createQueryKey } from './query-cache';

test('createQueryKey produces deterministic normalized keys regardless of key order', () => {
  const key1 = createQueryKey('orders', { page: 1, limit: 25, status: 'PAID', channel: 'WEBSITE' });
  const key2 = createQueryKey('orders', { channel: 'WEBSITE', status: 'PAID', limit: 25, page: 1 });
  assert.equal(key1, key2);
  assert.equal(key1, 'orders:channel=WEBSITE&limit=25&page=1&status=PAID');

  // Skips empty / undefined / null / 'ALL' values
  const key3 = createQueryKey('orders', { page: 1, status: 'ALL', search: '', channel: undefined });
  assert.equal(key3, 'orders:page=1');
});

test('MemoryQueryCache stores, retrieves, and evicts with TTL and max capacity', () => {
  const cache = new MemoryQueryCache<string[]>(50, 2); // 50ms TTL, 2 entries max

  cache.set('key-1', ['order-1', 'order-2'], 2);
  assert.equal(cache.has('key-1'), true);
  assert.deepEqual(cache.get('key-1'), { data: ['order-1', 'order-2'], total: 2 });

  // Add 2 more keys to trigger capacity eviction (maxEntries = 2)
  cache.set('key-2', ['order-3'], 1);
  cache.set('key-3', ['order-4'], 1);

  // key-1 should have been evicted due to LRU/oldest entry
  assert.equal(cache.has('key-1'), false);
  assert.equal(cache.has('key-2'), true);
  assert.equal(cache.has('key-3'), true);
});

