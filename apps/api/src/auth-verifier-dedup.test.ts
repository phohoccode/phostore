import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import { createCustomerVerifier } from './customer-auth.js';

const token = `Bearer ${'a'.repeat(32)}`;
const userId = '11111111-1111-4111-8111-111111111111';

test('admin verifier shares one in-flight Supabase user lookup per token', async () => {
  let calls = 0;
  const verifier = createSupabaseAdminVerifier({
    supabaseUrl: 'https://qa.supabase.co',
    serviceKey: 'service-key',
    pool: { query: async () => ({ rows: [{ role: 'OWNER' }] }) } as never,
    fetchImpl: async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return Response.json({ id: userId });
    },
  });
  const request = { headers: { authorization: token } } as never;
  const results = await Promise.all([verifier(request), verifier(request), verifier(request)]);
  assert.equal(calls, 1);
  assert.deepEqual(results, [
    { subject: userId, role: 'owner' },
    { subject: userId, role: 'owner' },
    { subject: userId, role: 'owner' },
  ]);
  await verifier(request);
  assert.equal(calls, 2, 'completed lookups are not cached');
});

test('customer verifier shares one in-flight Supabase user lookup per token', async () => {
  let calls = 0;
  const verifier = createCustomerVerifier({
    supabaseUrl: 'https://qa.supabase.co',
    anonKey: 'anon-key',
    pool: {
      query: async () => ({ rows: [{ customer_id: 'customer-1', email: 'owner@example.com' }] }),
      connect: async () => undefined,
    } as never,
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return Response.json({ id: userId, email: 'owner@example.com' });
  };
  try {
    const request = { headers: { authorization: token } } as never;
    const results = await Promise.all([verifier(request), verifier(request), verifier(request)]);
    assert.equal(calls, 1);
    assert.deepEqual(results, [
      { customerId: 'customer-1', subject: userId, email: 'owner@example.com' },
      { customerId: 'customer-1', subject: userId, email: 'owner@example.com' },
      { customerId: 'customer-1', subject: userId, email: 'owner@example.com' },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
