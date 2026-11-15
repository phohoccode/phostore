import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchCustomerSession,
  getCachedCustomerSession,
  invalidateCustomerSessionCache,
  logoutCustomer,
  setCustomerSessionCache,
} from './customer-auth-client';
import { customerOrdersQueryCache, customerPurchasesQueryCache } from './query-cache';

test('late session response after logout cannot restore auth or customer caches', async (t) => {
  invalidateCustomerSessionCache();
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    invalidateCustomerSessionCache();
  });
  let release!: (value: Response) => void;
  globalThis.fetch = async (url) =>
    String(url).endsWith('/logout')
      ? Response.json({ data: { success: true } })
      : new Promise<Response>((resolve) => {
          release = resolve;
        });
  customerOrdersQueryCache.set('owner-a', [{ publicCode: 'PRIVATE_A' }]);
  customerPurchasesQueryCache.set('owner-a', ['PRIVATE_A']);
  const pending = fetchCustomerSession();
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await Promise.resolve();
  await logoutCustomer('csrf-a');
  release(Response.json({ data: { authenticated: true, customerId: 'a', csrfToken: 'csrf-a' } }));
  await rejected;
  assert.equal(getCachedCustomerSession(), null);
  assert.equal(customerOrdersQueryCache.size(), 0);
  assert.equal(customerPurchasesQueryCache.size(), 0);
});

test('forced concurrent validation is deduplicated and transient errors preserve cached identity', async (t) => {
  invalidateCustomerSessionCache();
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
    invalidateCustomerSessionCache();
  });
  let calls = 0;
  globalThis.fetch = async () => {
    ++calls;
    return Response.json({ data: { authenticated: true, customerId: 'a', csrfToken: 'csrf-a' } });
  };
  await Promise.all([fetchCustomerSession({ force: true }), fetchCustomerSession({ force: true })]);
  assert.equal(calls, 1);
  globalThis.fetch = async () => {
    throw new TypeError('offline');
  };
  await assert.rejects(fetchCustomerSession({ force: true }), /offline/);
  assert.equal(getCachedCustomerSession()?.customerId, 'a');
  customerOrdersQueryCache.set('owner-a', ['PRIVATE_A']);
  setCustomerSessionCache({ authenticated: true, customerId: 'b', csrfToken: 'csrf-b' });
  assert.equal(customerOrdersQueryCache.size(), 0);
});
