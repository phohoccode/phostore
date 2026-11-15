import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  SupabaseProductImageStorage,
  productImagePublicUrl,
  productImageOrigin,
  validProductImagePath,
  PRODUCT_IMAGE_MAX_BYTES,
} from './website-image-storage.js';

const env = {
  SUPABASE_URL: 'https://storage-test.supabase.co',
  SUPABASE_SECRET_KEY: 'synthetic-server-secret',
};
const id = randomUUID();
const path = `${id}/${randomUUID()}.webp`;

test('Storage adapter sends server auth, immutable upload and an exact deletion key', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const storage = new SupabaseProductImageStorage(env, async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return Response.json(init.method === 'GET' ? { id: 'product-images', public: true } : {});
  });
  const bytes = Buffer.from('synthetic normalized webp bytes');
  await storage.upload(path, bytes);
  await storage.remove(path);
  assert.deepEqual(
    calls.map((c) => [c.init.method, c.url]),
    [
      ['GET', `${env.SUPABASE_URL}/storage/v1/bucket/product-images`],
      ['POST', `${env.SUPABASE_URL}/storage/v1/object/product-images/${path}`],
      ['DELETE', `${env.SUPABASE_URL}/storage/v1/object/product-images`],
    ],
  );
  for (const call of calls) {
    const headers = new Headers(call.init.headers);
    assert.equal(headers.get('apikey'), env.SUPABASE_SECRET_KEY);
    assert.equal(headers.get('authorization'), `Bearer ${env.SUPABASE_SECRET_KEY}`);
    assert.equal(call.init.redirect, 'error');
    assert.ok(call.init.signal instanceof AbortSignal);
  }
  const upload = calls[1]!;
  assert.equal(new Headers(upload.init.headers).get('x-upsert'), 'false');
  assert.equal(new Headers(upload.init.headers).get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(upload.init.body as Uint8Array), bytes);
  assert.deepEqual(JSON.parse(String(calls[2]!.init.body)), { prefixes: [path] });
});

test('Storage failures, private buckets and invalid configuration fail closed without leaking upstream errors', async () => {
  for (const publicValue of [false, undefined, 'true']) {
    let calls = 0;
    const storage = new SupabaseProductImageStorage(env, async () => {
      calls++;
      return Response.json({ public: publicValue });
    });
    await assert.rejects(storage.upload(path, Buffer.from('x')), /PRODUCT_IMAGE_BUCKET_NOT_PUBLIC/);
    assert.equal(calls, 1);
  }
  for (const fail of [
    async () => Response.json({ secret: 'never echo' }, { status: 403 }),
    async () => {
      throw new Error('private transport detail');
    },
    async () => {
      throw new DOMException('private timeout detail', 'TimeoutError');
    },
  ]) {
    const storage = new SupabaseProductImageStorage(env, fail);
    await assert.rejects(
      storage.upload(path, Buffer.from('x')),
      /PRODUCT_IMAGE_STORAGE_UNAVAILABLE/,
    );
    await assert.rejects(storage.remove(path), /PRODUCT_IMAGE_STORAGE_UNAVAILABLE/);
  }
  let calls = 0;
  const failingUpload = new SupabaseProductImageStorage(env, async () => {
    calls++;
    return calls === 1 ? Response.json({ public: true }) : new Response('', { status: 500 });
  });
  await assert.rejects(
    failingUpload.upload(path, Buffer.from('x')),
    /PRODUCT_IMAGE_STORAGE_UNAVAILABLE/,
  );
  assert.equal(calls, 2);
  for (const config of [
    { ...env, SUPABASE_URL: 'https://untrusted.example' },
    { ...env, SUPABASE_SECRET_KEY: '' },
    { ...env, SUPABASE_SECRET_KEY: 'bad\nkey' },
  ]) {
    const storage = new SupabaseProductImageStorage(config, async () => {
      throw new Error('must not fetch');
    });
    await assert.rejects(
      storage.upload(path, Buffer.from('x')),
      /PRODUCT_IMAGE_STORAGE_UNCONFIGURED/,
    );
  }
});

test('Public URLs and Storage keys reject traversal, other product prefixes and arbitrary origins', async () => {
  assert.equal(productImagePublicUrl(null, id, env), null);
  assert.equal(productImagePublicUrl(path, randomUUID(), env), null);
  assert.equal(
    productImagePublicUrl(path, id, env),
    `${env.SUPABASE_URL}/storage/v1/object/public/product-images/${path}`,
  );
  for (const origin of [
    'https://storage-test.supabase.co/evil',
    'https://user:pass@storage-test.supabase.co',
    'https://storage-test.supabase.co?x=1',
    'https://storage-test.supabase.co#x',
    'https://example.supabase.co',
    'http://storage-test.supabase.co',
    'https://storage-test.supabase.co:8443',
  ]) {
    assert.equal(productImageOrigin({ ...env, SUPABASE_URL: origin }), null);
  }
  assert.equal(
    productImageOrigin({ SUPABASE_URL: 'http://127.0.0.1:54321', NODE_ENV: 'production' }),
    null,
  );
  const storage = new SupabaseProductImageStorage(env, async () => {
    throw new Error('must not fetch');
  });
  for (const key of [
    '../x.webp',
    path + '/..',
    path + '?x=1',
    path.replace('/', '/%2e%2e/'),
    id,
    'https://a/b.webp',
  ]) {
    assert.equal(validProductImagePath(key), false);
    await assert.rejects(storage.upload(key, Buffer.from('x')), /PRODUCT_IMAGE_INVALID/);
    await assert.rejects(storage.remove(key), /PRODUCT_IMAGE_INVALID/);
  }
  await assert.rejects(
    storage.upload(path, Buffer.alloc(PRODUCT_IMAGE_MAX_BYTES + 1)),
    /PRODUCT_IMAGE_INVALID/,
  );
});
