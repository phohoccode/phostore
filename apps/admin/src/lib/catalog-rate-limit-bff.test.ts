import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogRateSourceHeader, verifyCatalogRateSource } from '@sumistore/config';
import { NextRequest } from 'next/server';
import { proxyPublicCatalog } from './server/catalog-api';

test('catalog BFF signs a verified ingress source and preserves the upstream retry delay', async (t) => {
  const secret = 'catalog-bff-fixture-at-least-32-characters';
  const keys = [
    'RATE_LIMIT_CATALOG_TRUST_INGRESS',
    'CUSTOMER_AUTH_TRUSTED_PROXY_HOPS',
    'RATE_LIMIT_KEY_SECRET',
  ];
  const previous = keys.map((key) => process.env[key]);
  t.after(() =>
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    }),
  );
  process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS = '1';
  process.env.RATE_LIMIT_KEY_SECRET = secret;
  const sources: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    const headers = new Headers(init.headers);
    assert.equal(headers.has('x-forwarded-for'), false);
    sources.push(verifyCatalogRateSource(headers.get(catalogRateSourceHeader), secret));
    return Response.json(
      { error: { code: 'RATE_LIMIT_EXCEEDED', retryAfterSeconds: 9 } },
      {
        status: 429,
        headers: { 'Retry-After': '9' },
      },
    );
  });

  const request = new NextRequest('https://shop.example/api/catalog/products?q=phone', {
    headers: {
      'x-forwarded-for': '192.0.2.1, 198.51.100.10',
      [catalogRateSourceHeader]: 'untrusted',
    },
  });
  for (const trusted of ['false', 'true']) {
    process.env.RATE_LIMIT_CATALOG_TRUST_INGRESS = trusted;
    const response = await proxyPublicCatalog(request, 'products');
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('retry-after'), '9');
    assert.equal((await response.json()).error.code, 'RATE_LIMIT_EXCEEDED');
  }
  assert.deepEqual(sources, [undefined, '198.51.100.10']);
});
