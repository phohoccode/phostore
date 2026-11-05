import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { isolatedTestDatabase } from '@sumistore/database';
import { createSupabaseAdminVerifier } from './admin-auth.js';
import { createApi } from './server.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => {
  db = await isolatedTestDatabase();
});
after(async () => {
  await db?.close();
});

test('auth provider outages remain fail-closed 503 instead of logging valid users out as 401', async () => {
  for (const status of [429, 500, 503]) {
    const verifyAdmin = createSupabaseAdminVerifier({
      pool: db.pool,
      supabaseUrl: 'https://qa.supabase.co',
      serviceKey: randomUUID(),
      fetchImpl: async () => new Response('', { status }),
    });
    const app = createApi({ verifyAdmin });
    try {
      const response = await app.inject({
        url: '/admin/settings',
        headers: { authorization: `Bearer ${randomUUID()}` },
      });
      assert.equal(response.statusCode, 503);
      assert.equal(response.json().error.code, 'ADMIN_AUTH_UNAVAILABLE');
      assert.ok(response.json().requestId);
      assert.equal(response.json().data, undefined);
    } finally {
      await app.close();
    }
  }
});

test('timeout, malformed provider data and denied credentials have distinct outcomes', async () => {
  const request = { headers: { authorization: `Bearer ${randomUUID()}` } } as FastifyRequest;
  for (const fetchImpl of [
    async () => {
      throw new DOMException('timed out', 'TimeoutError');
    },
    async () => new Response('invalid json'),
    async () => Response.json({}),
  ]) {
    const verify = createSupabaseAdminVerifier({
      pool: db.pool,
      supabaseUrl: 'https://qa.supabase.co',
      serviceKey: randomUUID(),
      fetchImpl,
    });
    assert.deepEqual(await verify(request), { denied: 'UNAVAILABLE' });
  }
  for (const status of [401, 403]) {
    const verify = createSupabaseAdminVerifier({
      pool: db.pool,
      supabaseUrl: 'https://qa.supabase.co',
      serviceKey: randomUUID(),
      fetchImpl: async () => new Response('', { status }),
    });
    assert.equal(await verify(request), null);
  }
});
