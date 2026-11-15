import test from 'node:test';
import assert from 'node:assert/strict';
import { customerRedirectUrl } from './customer-web-url';

test('customer redirects use the configured public origin behind a proxy', () => {
  const previous = process.env.CUSTOMER_WEB_BASE_URL;
  process.env.CUSTOMER_WEB_BASE_URL = 'https://phostore.shop';
  try {
    assert.equal(
      customerRedirectUrl('/account', 'https://0.0.0.0:3000/auth/callback').toString(),
      'https://phostore.shop/account',
    );
    assert.equal(
      customerRedirectUrl('/login?error=AUTH_STATE_INVALID', 'https://0.0.0.0:3000/auth/callback').toString(),
      'https://phostore.shop/login?error=AUTH_STATE_INVALID',
    );
  } finally {
    if (previous === undefined) delete process.env.CUSTOMER_WEB_BASE_URL;
    else process.env.CUSTOMER_WEB_BASE_URL = previous;
  }
});

test('customer redirects retain the request origin when no public origin is configured', () => {
  const previous = process.env.CUSTOMER_WEB_BASE_URL;
  delete process.env.CUSTOMER_WEB_BASE_URL;
  try {
    assert.equal(
      customerRedirectUrl('/account', 'http://localhost:3000/auth/callback').toString(),
      'http://localhost:3000/account',
    );
  } finally {
    if (previous !== undefined) process.env.CUSTOMER_WEB_BASE_URL = previous;
  }
});
