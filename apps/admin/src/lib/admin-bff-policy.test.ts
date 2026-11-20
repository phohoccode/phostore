import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextRequest } from 'next/server';
import {
  bodyTooLarge,
  hasBrowserAuthorization,
  invalidAdminPath,
  routeKey,
  validateExactOrigin,
} from './server/admin-bff-policy';

test('Admin BFF policy rejects traversal, browser bearer headers and oversized bodies', () => {
  assert.equal(routeKey(['catalog', 'products']), 'catalog/products');
  assert.equal(invalidAdminPath(['catalog', '..', 'products']), true);
  assert.equal(invalidAdminPath(['catalog', 'products']), false);

  const request = new NextRequest('https://admin.test/api/admin/catalog/products', {
    headers: {
      authorization: 'Bearer browser-token',
      'content-length': '65537',
    },
  });
  assert.equal(hasBrowserAuthorization(request), true);
  assert.equal(bodyTooLarge(request), true);
});

test('Admin BFF policy enforces exact same-origin mutations', (t) => {
  const previous = process.env.ADMIN_ALLOWED_ORIGINS;
  process.env.ADMIN_ALLOWED_ORIGINS = 'https://admin.test';
  t.after(() => {
    if (previous === undefined) delete process.env.ADMIN_ALLOWED_ORIGINS;
    else process.env.ADMIN_ALLOWED_ORIGINS = previous;
  });
  const sameOrigin = new NextRequest('https://admin.test/api/admin/settings', {
    headers: { origin: 'https://admin.test' },
  });
  const foreignOrigin = new NextRequest('https://admin.test/api/admin/settings', {
    headers: { origin: 'https://evil.test' },
  });
  assert.equal(validateExactOrigin(sameOrigin), true);
  assert.equal(validateExactOrigin(foreignOrigin), false);
  assert.equal(
    validateExactOrigin(new NextRequest('https://admin.test/api/admin/settings')),
    false,
  );
  assert.equal(
    validateExactOrigin(
      new NextRequest('https://admin.test/api/admin/settings', {
        headers: { origin: 'https://admin.test/forged-path' },
      }),
    ),
    false,
  );
});
