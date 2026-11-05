import test from 'node:test';
import assert from 'node:assert/strict';
import { safeAdminRedirect } from '../src/lib/auth-navigation';

test('login redirects accept local paths and reject executable, external and looping destinations', () => {
  for (const target of [null, '', 'https://example.org', '//example.org', '/\\example.org', 'javascript:alert(1)', '/login', '/login?redirect=/products', '/%6cogin', '/x/../login', '/\n/example.org', '/%invalid']) {
    assert.equal(safeAdminRedirect(target), '/', String(target));
  }
  assert.equal(safeAdminRedirect('/products?search=office#prices'), '/products?search=office#prices');
  assert.equal(safeAdminRedirect('/orders'), '/orders');
});
